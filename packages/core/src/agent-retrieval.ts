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
const ASCII_UNIT_RE = /[a-z0-9+]+/g;
const HAN_RUN_RE = /\p{Script=Han}+/gu;
const SIMPLE_ASCII_WORD_RE = /^[a-z0-9][a-z0-9+]*$/;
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

const BIT_TITLE = 1;
const BIT_KW = 2;
const BIT_DESC = 4;
const BIT_BODY = 8;

function normalizeQuery(text: string): string {
  return Array.from(text.toLowerCase().matchAll(QUERY_WORD), ([word]) =>
    word.replace(/[._-]+$/, ""),
  ).join(" ");
}

function isAsciiWordOrPlus(code: number): boolean {
  return (code >= 97 && code <= 122) || (code >= 48 && code <= 57) || code === 43;
}

function isAsciiAlnum(code: number): boolean {
  return (code >= 97 && code <= 122) || (code >= 48 && code <= 57);
}

function findText(term: string): (text: string) => number {
  if (!term) return () => 0;
  const needLeft = isAsciiAlnum(term.charCodeAt(0));
  const needRight = isAsciiWordOrPlus(term.charCodeAt(term.length - 1));
  if (!needLeft && !needRight) return (text) => text.indexOf(term);

  const termLen = term.length;
  return (text) => {
    let from = 0;
    while (from <= text.length - termLen) {
      const idx = text.indexOf(term, from);
      if (idx < 0) return -1;
      const leftOk = !needLeft || idx === 0 || !isAsciiWordOrPlus(text.charCodeAt(idx - 1));
      const end = idx + termLen;
      const rightOk = !needRight || end === text.length || !isAsciiWordOrPlus(text.charCodeAt(end));
      if (leftOk && rightOk) return idx;
      from = idx + 1;
    }
    return -1;
  };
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

type PreparedDoc = {
  item: RetrievalItem & { kind: RetrievalKind };
  decodedUrl: string;
  titleNormalized: string;
  keywords: string[];
  descriptionLower: string;
  body: string;
  bodyLower: string;
};

type Posting = {
  docIdx: number;
  mask: number;
  firstPos: number;
};

type ContentIndex = {
  articlesRef: RetrievalItem[];
  projectsRef: RetrievalItem[];
  aboutRef: RetrievalAboutInput | undefined;
  docs: PreparedDoc[];
  urlToDocIdx: Map<string, number>;
  decodedUrlToDocIdx: Map<string, number>;
  aboutDocIdx: number;
  postings: Map<string, Posting[]>;
};

const seenContent = new WeakSet<RetrievalContent>();
const contentIndexCache = new WeakMap<RetrievalContent, ContentIndex>();

function addPosting(
  map: Map<string, Map<number, { mask: number; firstPos: number }>>,
  token: string,
  docIdx: number,
  bit: number,
  pos: number,
): void {
  let docMap = map.get(token);
  if (!docMap) {
    docMap = new Map();
    map.set(token, docMap);
  }
  const existing = docMap.get(docIdx);
  if (!existing) {
    docMap.set(docIdx, { mask: bit, firstPos: bit === BIT_BODY ? pos : Infinity });
  } else {
    existing.mask |= bit;
    if (bit === BIT_BODY && pos < existing.firstPos) {
      existing.firstPos = pos;
    }
  }
}

function indexField(
  map: Map<string, Map<number, { mask: number; firstPos: number }>>,
  text: string,
  docIdx: number,
  bit: number,
): void {
  if (!text) return;
  for (const match of text.matchAll(ASCII_UNIT_RE)) {
    const word = match[0];
    if (word.length >= 2) {
      addPosting(map, word, docIdx, bit, match.index);
    }
  }
  for (const match of text.matchAll(HAN_RUN_RE)) {
    const run = match[0];
    const baseOffset = match.index;
    const chars = Array.from(run);
    let charPos = baseOffset;
    if (chars.length === 1) {
      addPosting(map, chars[0], docIdx, bit, charPos);
    } else {
      for (let i = 0; i < chars.length; i += 1) {
        if (i + 1 < chars.length) {
          addPosting(map, chars[i] + chars[i + 1], docIdx, bit, charPos);
        }
        charPos += chars[i].length;
      }
    }
  }
}

function buildDoc(item: RetrievalItem, kind: RetrievalKind): PreparedDoc {
  const body = item.content ? stripMarkdown(item.content, { preserveWordPunctuation: true }) : "";
  return {
    item: { ...item, kind },
    decodedUrl: decodePath(item.url),
    titleNormalized: normalizeQuery(item.title),
    keywords: [...item.tags, item.tech, item.category].map((text) => text?.toLowerCase() ?? ""),
    descriptionLower: item.description === "无简介" ? "" : item.description.toLowerCase(),
    body,
    bodyLower: body.toLowerCase(),
  };
}

function getOrBuildIndex(content: RetrievalContent): ContentIndex {
  const cached = contentIndexCache.get(content);
  if (
    cached &&
    cached.articlesRef === content.articles &&
    cached.projectsRef === content.projects &&
    cached.aboutRef === content.about
  ) {
    return cached;
  }

  const docs: PreparedDoc[] = [];
  for (const item of content.articles) docs.push(buildDoc(item, "article"));
  for (const item of content.projects) docs.push(buildDoc(item, "project"));

  let aboutDocIdx = -1;
  const about = content.about;
  if (about) {
    const details = [
      about.bio,
      about.description,
      ...(about.skills ?? []),
      ...(about.philosophy ?? []),
    ];
    if ([about.name, ...details].some((text) => text?.trim())) {
      aboutDocIdx = docs.length;
      docs.push(
        buildDoc(
          {
            id: "site-about",
            title: "关于博主",
            url: "/about",
            description: "",
            tags: [],
            date: "",
            content: [about.name, about.role, ...details]
              .filter((text) => text?.trim())
              .join(" · "),
          },
          "about",
        ),
      );
    }
  }

  const urlToDocIdx = new Map<string, number>();
  const decodedUrlToDocIdx = new Map<string, number>();
  const tempPostings = new Map<string, Map<number, { mask: number; firstPos: number }>>();

  for (let i = 0; i < docs.length; i += 1) {
    const doc = docs[i];
    if (!urlToDocIdx.has(doc.item.url)) urlToDocIdx.set(doc.item.url, i);
    if (!decodedUrlToDocIdx.has(doc.decodedUrl)) decodedUrlToDocIdx.set(doc.decodedUrl, i);
    indexField(tempPostings, doc.titleNormalized, i, BIT_TITLE);
    for (const kw of doc.keywords) indexField(tempPostings, kw, i, BIT_KW);
    indexField(tempPostings, doc.descriptionLower, i, BIT_DESC);
    indexField(tempPostings, doc.bodyLower, i, BIT_BODY);
  }

  const postings = new Map<string, Posting[]>();
  for (const [token, docMap] of tempPostings) {
    const arr: Posting[] = [];
    for (const [docIdx, info] of docMap) {
      arr.push({ docIdx, mask: info.mask, firstPos: info.firstPos });
    }
    postings.set(token, arr);
  }

  const index: ContentIndex = {
    articlesRef: content.articles,
    projectsRef: content.projects,
    aboutRef: content.about,
    docs,
    urlToDocIdx,
    decodedUrlToDocIdx,
    aboutDocIdx,
    postings,
  };
  contentIndexCache.set(content, index);
  return index;
}

function parseRetrievalQuery(query: string) {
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
      for (let i = 1; i < chars.length; i += 1) {
        const gram = chars[i - 1] + chars[i];
        if (!FILLER_CHARACTERS.test(gram)) terms.add(gram);
      }
    }
  }
  return { normalized, aboutIntent, terms };
}

function retrieveLinear(
  content: RetrievalContent,
  query: string,
  limit: number,
  options?: RetrievalOptions,
): SiteRetrievalResult {
  const { normalized, aboutIntent, terms } = parseRetrievalQuery(query);

  const finders = Array.from(terms, findText);
  const findExact = finders.length ? findText(normalized) : null;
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

  const ranked: Array<{
    item: RetrievalItem & { kind: RetrievalKind };
    score: number;
    isCurrent: boolean;
    body: string;
    start: number;
  }> = [];

  for (const item of candidates) {
    const isCurrent = item === current;
    const isAboutIntent = item.kind === "about" && aboutIntent;
    if (!isCurrent && !isAboutIntent && !finders.length) continue;

    const title = normalizeQuery(item.title);
    const keywords = [...item.tags, item.tech, item.category].map(
      (text) => text?.toLowerCase() ?? "",
    );
    const description = item.description === "无简介" ? "" : item.description.toLowerCase();
    const body = item.content ? stripMarkdown(item.content, { preserveWordPunctuation: true }) : "";
    const bodyLower = body.toLowerCase();
    let firstMatch = Infinity;
    let bodyScore = 0;
    let score = (isAboutIntent ? 30 : 0) + (findExact && findExact(title) >= 0 ? 20 : 0);
    for (const find of finders) {
      if (find(title) >= 0) score += 6;
      for (const kw of keywords) {
        if (kw && find(kw) >= 0) {
          score += 4;
          break;
        }
      }
      if (description && find(description) >= 0) score += 3;
      if (bodyLower) {
        const position = find(bodyLower);
        if (position >= 0) {
          bodyScore += 1.5;
          if (position < firstMatch) firstMatch = position;
        }
      }
    }
    score += Math.min(bodyScore, 9);
    if (score > 0 || isCurrent) {
      ranked.push({
        item,
        score,
        isCurrent,
        body,
        start: firstMatch === Infinity ? 0 : Math.max(0, firstMatch - 120),
      });
    }
  }

  return formatRetrievalResult(ranked, limit);
}

function formatRetrievalResult(
  ranked: Array<{
    item: RetrievalItem & { kind: RetrievalKind };
    score: number;
    isCurrent: boolean;
    body: string;
    start: number;
  }>,
  limit: number,
): SiteRetrievalResult {
  ranked.sort(
    (a, b) =>
      Number(b.isCurrent) - Number(a.isCurrent) ||
      b.score - a.score ||
      b.item.date.localeCompare(a.item.date),
  );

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

export function retrieveSiteMatches(
  content: RetrievalContent,
  query: string,
  limit = 6,
  options?: RetrievalOptions,
): SiteRetrievalResult {
  if (!seenContent.has(content)) {
    seenContent.add(content);
    return retrieveLinear(content, query, limit, options);
  }
  const index = getOrBuildIndex(content);
  const { docs, postings } = index;
  const docCount = docs.length;

  const { normalized, aboutIntent, terms } = parseRetrievalQuery(query);

  const path = options?.currentPath;
  const decodedPath = path && decodePath(path);
  const currentIdx = decodedPath
    ? (index.urlToDocIdx.get(path) ?? index.decodedUrlToDocIdx.get(decodedPath) ?? -1)
    : -1;

  const scores = new Float64Array(docCount);
  const bodyScores = new Float64Array(docCount);
  const firstMatches = new Float64Array(docCount);
  firstMatches.fill(Infinity);
  const touched = new Uint8Array(docCount);

  if (aboutIntent && index.aboutDocIdx >= 0) {
    scores[index.aboutDocIdx] += 30;
    touched[index.aboutDocIdx] = 1;
  }
  if (currentIdx >= 0) {
    touched[currentIdx] = 1;
  }

  if (terms.size > 0) {
    const findExact = findText(normalized);
    for (let i = 0; i < docCount; i += 1) {
      if (findExact(docs[i].titleNormalized) >= 0) {
        scores[i] += 20;
        touched[i] = 1;
      }
    }

    for (const term of terms) {
      const directList =
        SIMPLE_ASCII_WORD_RE.test(term) ||
        (!isAsciiAlnum(term.charCodeAt(0)) && Array.from(term).length === 2)
          ? postings.get(term)
          : undefined;

      if (directList !== undefined) {
        for (let i = 0; i < directList.length; i += 1) {
          const p = directList[i];
          const d = p.docIdx;
          const m = p.mask;
          if (m & BIT_TITLE) scores[d] += 6;
          if (m & BIT_KW) scores[d] += 4;
          if (m & BIT_DESC) scores[d] += 3;
          if (m & BIT_BODY) {
            bodyScores[d] += 1.5;
            if (p.firstPos < firstMatches[d]) firstMatches[d] = p.firstPos;
          }
          touched[d] = 1;
        }
        continue;
      }

      if (
        SIMPLE_ASCII_WORD_RE.test(term) ||
        (!isAsciiAlnum(term.charCodeAt(0)) && Array.from(term).length === 2)
      ) {
        continue;
      }

      // Compound ASCII (e.g., react-router) or 1-char / 3+-char Han term:
      // narrow candidate docs via indexed sub-token postings when available.
      let candidateIndices: number[] | null = null;
      if (isAsciiAlnum(term.charCodeAt(0))) {
        const subTokens = term.match(ASCII_UNIT_RE)?.filter((s) => s.length >= 2) ?? [];
        if (subTokens.length > 0) {
          let shortest: Posting[] | undefined;
          for (const sub of subTokens) {
            const list = postings.get(sub);
            if (!list) {
              shortest = [];
              break;
            }
            if (!shortest || list.length < shortest.length) shortest = list;
          }
          candidateIndices = (shortest ?? []).map((p) => p.docIdx);
        }
      } else {
        const chars = Array.from(term);
        if (chars.length >= 3) {
          let shortest: Posting[] | undefined;
          for (let i = 1; i < chars.length; i += 1) {
            const list = postings.get(chars[i - 1] + chars[i]);
            if (!list) {
              shortest = [];
              break;
            }
            if (!shortest || list.length < shortest.length) shortest = list;
          }
          candidateIndices = (shortest ?? []).map((p) => p.docIdx);
        }
      }

      const find = findText(term);
      const loopLen = candidateIndices ? candidateIndices.length : docCount;
      for (let k = 0; k < loopLen; k += 1) {
        const d = candidateIndices ? candidateIndices[k] : k;
        const doc = docs[d];
        let matched = false;
        if (find(doc.titleNormalized) >= 0) {
          scores[d] += 6;
          matched = true;
        }
        for (const kw of doc.keywords) {
          if (kw && find(kw) >= 0) {
            scores[d] += 4;
            matched = true;
            break;
          }
        }
        if (doc.descriptionLower && find(doc.descriptionLower) >= 0) {
          scores[d] += 3;
          matched = true;
        }
        if (doc.bodyLower) {
          const position = find(doc.bodyLower);
          if (position >= 0) {
            bodyScores[d] += 1.5;
            if (position < firstMatches[d]) firstMatches[d] = position;
            matched = true;
          }
        }
        if (matched) touched[d] = 1;
      }
    }
  }

  const ranked: Array<{
    item: RetrievalItem & { kind: RetrievalKind };
    score: number;
    isCurrent: boolean;
    body: string;
    start: number;
  }> = [];

  for (let d = 0; d < docCount; d += 1) {
    if (!touched[d]) continue;
    const totalScore = scores[d] + Math.min(bodyScores[d], 9);
    const isCurrent = d === currentIdx;
    if (totalScore > 0 || isCurrent) {
      const fm = firstMatches[d];
      ranked.push({
        item: docs[d].item,
        score: totalScore,
        isCurrent,
        body: docs[d].body,
        start: fm === Infinity ? 0 : Math.max(0, fm - 120),
      });
    }
  }

  return formatRetrievalResult(ranked, limit);
}

export function retrieveSiteContext(
  content: RetrievalContent,
  query: string,
  limit = 6,
  options?: RetrievalOptions,
): string {
  return retrieveSiteMatches(content, query, limit, options).promptBlock;
}
