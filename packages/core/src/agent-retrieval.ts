import { stripMarkdown } from "./markdown";

export type RetrievalItem = {
  id: string;
  title: string;
  description: string;
  tags: string[];
  date: string;
  url: string;
  content?: string;
  tech?: string;
  category?: string;
};

export type RetrievalAboutInput = {
  name: string;
  role?: string;
  bio?: string;
  description?: string;
  skills?: readonly string[];
  philosophy?: readonly string[];
};

export type RetrievalKind = "article" | "project" | "about";

export type AgentSourceRef = {
  id: string;
  title: string;
  url: string;
  kind: RetrievalKind;
};

export type SiteRetrievalResult = {
  items: AgentSourceRef[];
  promptBlock: string;
};

type RetrievalContent = {
  articles: RetrievalItem[];
  projects: RetrievalItem[];
  about?: RetrievalAboutInput;
};
type RetrievalOptions = { currentPath?: string };

const BLOCK_LABEL = "[站内检索结果]";
const BLOCK_LIMIT = 3600;
const TITLE_LIMIT = 160;
const EXCERPT_LIMIT = 500;
const CURRENT_EXCERPT_LIMIT = 1200;
const CURRENT_MARKER = "\n  （当前正在浏览）";
const KIND_LABELS = { article: "文章", project: "项目", about: "关于" } satisfies Record<
  RetrievalKind,
  string
>;

const QUERY_WORD = /[a-z0-9][a-z0-9._+-]*|\p{Script=Han}+/gu;
const QUESTION_FILLER =
  /怎么回事|什么情况|为什么|告诉我|什么|怎么|如何|哪些|一下|请问|可以|帮我|告诉|这个|这篇|文章|项目|博客|网站|内容|介绍|总结|你好|您好|擅长/gu;
const FILLER_CHARACTERS = /^[的了是有在和与吗呢啊谁你]+$/u;
const ABOUT_TOPICS = /联系方式|技术栈|技能|理念|联系|关于/gu;
const ENGLISH_FILLER = new Set([
  "about",
  "and",
  "are",
  "article",
  "can",
  "do",
  "does",
  "explain",
  "how",
  "in",
  "is",
  "me",
  "of",
  "please",
  "project",
  "summarize",
  "tell",
  "the",
  "this",
  "to",
  "what",
  "which",
  "you",
]);

function normalizeQuery(text: string): string {
  return Array.from(text.toLowerCase().matchAll(QUERY_WORD), ([word]) =>
    word.replace(/[._-]+$/, ""),
  ).join(" ");
}

function findText(term: string): (text: string) => number {
  const left = /^[a-z0-9]/.test(term) ? "(?<![a-z0-9+])" : "";
  const right = /[a-z0-9+]$/.test(term) ? "(?![a-z0-9+])" : "";
  if (!left && !right) return (text) => text.indexOf(term);
  const pattern = new RegExp(`${left}${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}${right}`);
  return (text) => text.search(pattern);
}

function decodePath(path: string): string {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

function clip(text: string, length: number): string {
  return text
    .slice(0, length)
    .replace(/[\uD800-\uDBFF]$/u, "")
    .trimEnd();
}

function singleLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

export function retrieveSiteMatches(
  content: RetrievalContent,
  query: string,
  limit = 6,
  options?: RetrievalOptions,
): SiteRetrievalResult {
  const normalized = normalizeQuery(query);
  const withoutFiller = normalized.replace(QUESTION_FILLER, " ");
  const aboutIntent =
    /博主|作者|站长|你是谁|自我介绍|关于你|联系你|你(?:的|擅长|会)?(?:技能|技术栈|理念)/u.test(
      normalized,
    ) ||
    /你的联系方式|你都?会(?:哪些|什么)技能/u.test(normalized) ||
    (!/文章|项目|这[个篇]|哪[个篇]/u.test(normalized) &&
      /^(?:联系方式|技术栈|技能|理念|联系|关于)$/u.test(
        withoutFiller.replace(/[的了是有在和与吗呢啊谁你\s]/gu, ""),
      ));
  const terms = new Set<string>();
  for (const [word] of withoutFiller.replace(ABOUT_TOPICS, " ").matchAll(QUERY_WORD)) {
    if (/^[a-z0-9]/.test(word)) {
      if (word.length >= 2 && !ENGLISH_FILLER.has(word)) terms.add(word);
    } else {
      const chars = Array.from(word);
      if ((chars.length >= 2 || word === normalized) && !FILLER_CHARACTERS.test(word))
        terms.add(word);
      for (let index = 1; index < chars.length; index++) {
        const gram = chars[index - 1] + chars[index];
        if (!FILLER_CHARACTERS.test(gram)) terms.add(gram);
      }
    }
  }
  const finders = Array.from(terms, findText);
  const findExact = findText(normalized);
  const candidates: Array<RetrievalItem & { kind: RetrievalKind }> = [
    ...content.articles.map((item) => ({ ...item, kind: "article" as const })),
    ...content.projects.map((item) => ({ ...item, kind: "project" as const })),
  ];
  const about = content.about;
  if (about) {
    const details = [
      about.bio,
      about.description,
      ...(about.skills ?? []),
      ...(about.philosophy ?? []),
    ];
    if ([about.name, ...details].some((text) => text?.trim())) {
      candidates.push({
        id: "site-about",
        title: "关于博主",
        url: "/about",
        kind: "about",
        description: "",
        tags: [],
        date: "",
        content: [about.name, about.role, ...details].filter((text) => text?.trim()).join(" · "),
      });
    }
  }

  const path = options?.currentPath;
  const decodedPath = path && decodePath(path);
  const current = decodedPath
    ? (candidates.find((item) => item.url === path) ??
      candidates.find((item) => decodePath(item.url) === decodedPath))
    : undefined;
  const ranked = candidates.flatMap((item) => {
    const isCurrent = item === current;
    const isAboutIntent = item.kind === "about" && aboutIntent;
    if (!isCurrent && !isAboutIntent && !finders.length) return [];

    const title = normalizeQuery(item.title);
    const keywords = [...item.tags, item.tech, item.category].map(
      (text) => text?.toLowerCase() ?? "",
    );
    const description = item.description === "无简介" ? "" : item.description.toLowerCase();
    const body = item.content ? stripMarkdown(item.content, { preserveWordPunctuation: true }) : "";
    const bodyLower = body.toLowerCase();
    let firstMatch = Infinity;
    let bodyScore = 0;
    let score = (isAboutIntent ? 30 : 0) + (finders.length && findExact(title) >= 0 ? 20 : 0);
    for (const find of finders) {
      if (find(title) >= 0) score += 6;
      if (keywords.some((value) => find(value) >= 0)) score += 4;
      if (find(description) >= 0) score += 3;
      const position = find(bodyLower);
      if (position < 0) continue;
      bodyScore += 1.5;
      firstMatch = Math.min(firstMatch, position);
    }
    score += Math.min(bodyScore, 9);
    const start = firstMatch === Infinity ? 0 : Math.max(0, firstMatch - 120);
    return score > 0 || isCurrent ? [{ item, score, isCurrent, body, start }] : [];
  });
  ranked.sort(
    (a, b) =>
      Number(b.isCurrent) - Number(a.isCurrent) ||
      b.score - a.score ||
      b.item.date.localeCompare(a.item.date),
  );

  // Reserve every numbered header before optional text; never truncate a source URL.
  let remaining = BLOCK_LIMIT - BLOCK_LABEL.length;
  const items: AgentSourceRef[] = [];
  const selected = [];
  for (const match of ranked) {
    if (items.length >= limit) break;
    const { id, title, url, kind } = match.item;
    const prefix = `\n- [${items.length + 1}] `;
    const suffix = ` — ${url}${match.isCurrent ? CURRENT_MARKER : ""}`;
    const titleBudget = Math.min(TITLE_LIMIT, remaining - prefix.length - suffix.length);
    if (titleBudget < 1) continue;
    const displayTitle = clip(singleLine(title) || "无标题", titleBudget);
    const header = `${prefix}${displayTitle}${suffix}`;
    remaining -= header.length;
    items.push({ id, title: displayTitle, url, kind });
    selected.push({ ...match, header });
  }
  if (!items.length) return { items, promptBlock: `${BLOCK_LABEL}\n（未检索到站内内容）` };

  const blocks = selected.map(({ header, item, isCurrent, body, start }) => {
    const addDetail = (label: string, text: string, max: number) => {
      const prefix = `\n  ${label}：`;
      const available = Math.min(max, remaining - prefix.length);
      if (available <= 0) return "";
      const value = clip(text.trimStart(), available);
      if (!value) return "";
      remaining -= prefix.length + value.length;
      return prefix + value;
    };
    const excerpt = addDetail(
      "摘录",
      body.slice(start).replace(/^[\uDC00-\uDFFF]/u, ""),
      isCurrent ? CURRENT_EXCERPT_LIMIT : EXCERPT_LIMIT,
    );
    const metadata = [KIND_LABELS[item.kind], item.category, item.tech, ...item.tags]
      .filter(Boolean)
      .join(" · ");
    const description = singleLine(item.description);
    return (
      header +
      addDetail("类型", singleLine(metadata), 200) +
      (description === "无简介" ? "" : addDetail("简介", description, 200)) +
      excerpt
    );
  });
  return { items, promptBlock: BLOCK_LABEL + blocks.join("") };
}

export function retrieveSiteContext(
  content: RetrievalContent,
  query: string,
  limit = 6,
  options?: RetrievalOptions,
): string {
  return retrieveSiteMatches(content, query, limit, options).promptBlock;
}
