import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import {
  getAuth,
  hasAnyContent,
  normalizeAbout,
  normalizeHome,
  readContentAbout,
  readContentArticles,
  readContentGallery,
  readContentHome,
  readContentProjects,
  readEnvFile,
  readServerEnv,
  renderMarkdown,
  renderMarkdownDocument,
  stripMarkdown,
} from "@blog/core";
import { buildAdminDashboardSummary, type AdminDashboardSummary } from "./admin-dashboard";
import { readUploadsSummary } from "./uploads";

// All loaders return JSON-safe values (dates as ISO strings) so the SSR data
// transfer never depends on Date serialization.

export type ArticleListItem = {
  title: string;
  description: string;
  date: string;
  tags: string[];
  coverImage: string;
  href: string;
};

export type ProjectListItem = {
  title: string;
  description: string;
  date: string;
  tags: string[];
  coverImage: string;
  href: string;
  githubUrl: string;
  demoUrl: string;
};

/** 首页 payload：profile + home + 最新文章/项目 + 引言。 */
export const getHomePayload = createServerFn({ method: "GET" }).handler(async () => {
  const hasSqlite = hasAnyContent();
  const [about, homeData, projects, articles] = hasSqlite
    ? await Promise.all([
        readContentAbout().catch(() => null),
        readContentHome().catch(() => null),
        readContentProjects().catch(() => []),
        readContentArticles().catch(() => []),
      ])
    : [null, null, [], []];
  const profile = about ?? normalizeAbout({});
  const home = homeData ?? normalizeHome({});

  const articleItems = articles
    .map((article) => ({
      title: article.title,
      description: article.description,
      date: article.date.getTime(),
      tags: article.tags,
      coverImage: article.coverImage || "",
      href: article.href,
    }))
    .sort((a, b) => b.date - a.date);
  const sortedArticles = articleItems.slice(0, 4);

  const projectItems = projects
    .map((project) => ({
      title: project.title,
      description: project.description,
      date: project.date.getTime(),
      tags: project.tags,
      coverImage: project.coverImage || "",
      href: project.href,
      githubUrl: project.githubUrl || "",
      demoUrl: project.demoUrl || "",
    }))
    .sort((a, b) => b.date - a.date);
  const sortedProjects = projectItems.slice(0, 3);

  const quotes = [
    { text: "完成比完美更重要。", author: "" },
    { text: "我是坚定的长期主义者。", author: "" },
    { text: "Bug 是故事，不是事故。", author: "" },
    { text: "每一次提交都是向前一步。", author: "" },
    { text: "保持好奇，保持建造。", author: "" },
    { text: "代码是思想的外壳，产品是价值观的投射。", author: "" },
    { text: "今天比昨天多懂一点点，就够了。", author: "" },
    { text: "简单是终极的复杂。", author: "Leonardo da Vinci" },
    { text: "Stay hungry, stay foolish.", author: "Steve Jobs" },
    { text: "好的设计让使用者感觉不到设计的存在。", author: "" },
  ];
  const quote = home.quoteText
    ? { text: home.quoteText, author: home.quoteAuthor || "AI" }
    : quotes[Math.floor(Math.random() * quotes.length)];

  return {
    profile: { name: profile.name, role: profile.role, avatar: profile.avatar, bio: profile.bio },
    home: { heroTitle: home.heroTitle, heroLead: home.heroLead },
    articles: sortedArticles.map((item) => ({ ...item, date: new Date(item.date).toISOString() })),
    projects: sortedProjects.map((item) => ({ ...item, date: new Date(item.date).toISOString() })),
    quote,
  };
});

/** 文章列表 payload（含全部标签，供过滤条使用）。 */
export const getArticlesPayload = createServerFn({ method: "GET" }).handler(async () => {
  const articles = await readContentArticles().catch(() => []);
  const items = articles
    .map((article) => ({
      title: article.title,
      description: article.description,
      date: article.date.toISOString(),
      tags: article.tags,
      coverImage: article.coverImage || "",
      href: article.href,
    }))
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  const allTags = [...new Set(items.flatMap((a) => a.tags))];
  return { articles: items, allTags };
});

/** 归档 payload：按年分组的文章与项目。 */
export const getArchivePayload = createServerFn({ method: "GET" }).handler(async () => {
  const [sqliteArticles, sqliteProjects] = await Promise.all([
    readContentArticles().catch(() => []),
    readContentProjects().catch(() => []),
  ]);

  const articleItems = sqliteArticles.map((article, index) => ({
    title: article.title || "未命名文章",
    date: article.date,
    href: `/articles/local-${encodeURIComponent(article.id || article.title || String(index))}`,
  }));
  const projectItems = sqliteProjects.map((project, index) => ({
    title: project.title || "未命名项目",
    date: project.date,
    href: `/projects/local-${encodeURIComponent(project.id || project.title || String(index))}`,
  }));

  function groupPlainItemsByYear<T extends { date: Date }>(items: T[]) {
    const groups: Record<string, T[]> = {};
    items.forEach((item) => {
      const year = item.date.getFullYear().toString();
      if (!groups[year]) groups[year] = [];
      groups[year].push(item);
    });
    return Object.entries(groups).sort(
      (a, b) => Number.parseInt(b[0], 10) - Number.parseInt(a[0], 10),
    );
  }

  const sortedArticles = [...articleItems].sort((a, b) => b.date.getTime() - a.date.getTime());
  const sortedProjects = [...projectItems].sort((a, b) => b.date.getTime() - a.date.getTime());
  const articleGroups = groupPlainItemsByYear(sortedArticles);
  const projectGroups = groupPlainItemsByYear(sortedProjects);
  const archiveYearCount = new Set(
    [...articleItems, ...projectItems].map((item) => item.date.getFullYear().toString()),
  ).size;

  return {
    articleGroups: articleGroups.map(([year, items]) => ({
      year,
      items: items.map((item) => ({
        title: item.title,
        date: item.date.toISOString(),
        href: item.href,
      })),
    })),
    projectGroups: projectGroups.map(([year, items]) => ({
      year,
      items: items.map((item) => ({
        title: item.title,
        date: item.date.toISOString(),
        href: item.href,
      })),
    })),
    articleCount: articleItems.length,
    projectCount: projectItems.length,
    archiveYearCount,
  };
});

/** 关于页 payload：about 数据 + 服务端渲染好的理念 Markdown。 */
export const getAboutPayload = createServerFn({ method: "GET" }).handler(async () => {
  const about = (await readContentAbout().catch(() => null)) ?? normalizeAbout({});
  const initialPhilosophyHtml = renderMarkdown(
    about.philosophy?.filter(Boolean).join("\n\n") ?? "",
    {
      emptyHtml: "",
    },
  );
  return {
    name: about.name,
    role: about.role,
    avatar: about.avatar,
    bio: about.bio,
    description: about.description,
    skills: about.skills ?? [],
    philosophyHtml: initialPhilosophyHtml,
  };
});

/** 图库 payload：SQLite 图库条目。 */
export const getGalleryPayload = createServerFn({ method: "GET" }).handler(async () => {
  const gallery = await readContentGallery().catch(() => []);
  return {
    images: gallery.map((img) => ({
      id: img.id,
      url: img.imageData || "",
      title: img.title || "",
      filename: img.title || "",
      name: img.title || "",
      date: img.date.toISOString(),
      downloadCount: 0,
    })),
  };
});

/** 项目列表 payload。 */
export const getProjectsPayload = createServerFn({ method: "GET" }).handler(async () => {
  const projects = await readContentProjects().catch(() => []);
  const items = projects
    .map((project) => ({
      title: project.title,
      description: project.description,
      date: project.date.toISOString(),
      tags: project.tags,
      coverImage: project.coverImage,
      href: project.href,
      githubUrl: project.githubUrl || "",
      demoUrl: project.demoUrl || "",
    }))
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  const allTags = [...new Set(items.flatMap((p) => p.tags))];
  return { projects: items, allTags };
});

function localSlugToken(value: string): { decoded: string; encoded: string } {
  const encoded = value.slice("local-".length);
  try {
    return { decoded: decodeURIComponent(encoded), encoded };
  } catch {
    return { decoded: encoded, encoded };
  }
}

function findItemBySlug<T extends { id: string; title: string }>(
  items: T[],
  slug: string,
): { item: T; index: number } | null {
  // 直接 id 命中（非 local- 前缀的裸 slug）或 local- 令牌命中（id/title/序号三种键）。
  const direct = items.findIndex((item) => String(item.id) === slug);
  if (direct >= 0) return { item: items[direct], index: direct };

  if (!slug.startsWith("local-")) return null;
  const token = localSlugToken(slug);
  const index = items.findIndex((item, i) => {
    const keys = [item.id, item.title, String(i)].map((key) => String(key || "").trim());
    return keys.some((key) => key === token.decoded || encodeURIComponent(key) === token.encoded);
  });
  return index >= 0 ? { item: items[index], index } : null;
}

export type ArticleDetailPayload = {
  title: string;
  description: string;
  cover: string;
  tags: string[];
  date: string;
  updatedAt?: string;
  readingMinutes: number;
  html: string;
  toc: Array<{ depth: number; id: string; text: string }>;
  prev: { title: string; href: string } | null;
  next: { title: string; href: string } | null;
};

/** 文章详情 payload：正文 Markdown 服务端渲染，未命中返回 null（路由层转 404）。 */
export const getArticleDetail = createServerFn({ method: "GET" })
  .validator((slug: string) => slug)
  .handler(async ({ data: slug }): Promise<ArticleDetailPayload | null> => {
    const articles = await readContentArticles().catch(() => []);
    const found = findItemBySlug(articles, slug);
    if (!found) return null;
    const article = found.item;

    const content = article.content || article.description || "";
    const rendered = renderMarkdownDocument(content, {
      emptyHtml: "<p>暂无正文内容。</p>",
      includeToc: true,
      headingIdPrefix: "sqlite-heading",
    });
    const readingMinutes = Math.max(1, Math.ceil(stripMarkdown(content).split(/\s+/).length / 240));

    const sorted = [...articles].sort((a, b) => b.date.getTime() - a.date.getTime());
    const currentIndex = sorted.findIndex((item) => item.id === article.id);
    const prev = currentIndex > 0 ? sorted[currentIndex - 1] : null;
    const next =
      currentIndex >= 0 && currentIndex < sorted.length - 1 ? sorted[currentIndex + 1] : null;

    return {
      title: article.title || "未命名文章",
      description: article.description,
      cover: article.coverImage || "",
      tags: article.tags,
      date: article.date.toISOString(),
      updatedAt: article.updatedAt?.toISOString(),
      readingMinutes,
      html: rendered.html,
      toc: rendered.toc.filter((heading) => heading.depth > 1 && heading.depth < 4),
      prev: prev ? { title: prev.title, href: prev.href } : null,
      next: next ? { title: next.title, href: next.href } : null,
    };
  });

export type ProjectDetailPayload = {
  title: string;
  description: string;
  cover: string;
  tags: string[];
  date: string;
  updatedAt?: string;
  url: string;
  html: string;
  related: Array<{ title: string; description: string; href: string }>;
};

/** 项目详情 payload：说明 Markdown 服务端渲染，未命中返回 null（路由层转 404）。 */
export const getProjectDetail = createServerFn({ method: "GET" })
  .validator((slug: string) => slug)
  .handler(async ({ data: slug }): Promise<ProjectDetailPayload | null> => {
    const projects = await readContentProjects().catch(() => []);
    const found = findItemBySlug(projects, slug);
    if (!found) return null;
    const project = found.item;

    const html = renderMarkdown(project.description || "", { emptyHtml: "<p>暂无项目说明。</p>" });
    const related = projects
      .filter(
        (item) => item.id !== project.id && item.tags.some((tag) => project.tags.includes(tag)),
      )
      .slice(0, 2)
      .map((item) => ({
        title: item.title,
        description: item.description,
        href: item.href,
      }));

    return {
      title: project.title || "未命名项目",
      description: project.description,
      cover: project.coverImage || "",
      tags: project.tags,
      date: project.date.toISOString(),
      updatedAt: project.updatedAt?.toISOString(),
      url: project.url || "",
      html,
      related,
    };
  });

/** 搜索页侧栏统计（全部内容条数），结果本身走 /api/search。 */
export const getSearchStats = createServerFn({ method: "GET" }).handler(async () => {
  const [sqliteArticles, sqliteProjects] = await Promise.all([
    readContentArticles().catch(() => []),
    readContentProjects().catch(() => []),
  ]);
  const allYears = Array.from(
    new Set([
      ...sqliteArticles.map((a) => a.date.getFullYear().toString()),
      ...sqliteProjects.map((p) => p.date.getFullYear().toString()),
    ]),
  ).sort((a, b) => Number.parseInt(b, 10) - Number.parseInt(a, 10));
  return {
    totalCount: sqliteArticles.length + sqliteProjects.length,
    allYears,
  };
});

/** 管理后台仪表盘 payload（需有效管理员会话，聚合真实 SQLite 内容、上传目录与脱敏运行状态）。 */
export const getAdminDashboardPayload = createServerFn({ method: "GET" }).handler(
  async (): Promise<AdminDashboardSummary | null> => {
    const cookieHeader = getRequestHeader("cookie") ?? "";
    const session = await getAuth().api.getSession({
      headers: new Headers({ cookie: cookieHeader }),
    });
    if (!session) return null;

    const [articles, projects, gallery, home, about, uploads] = await Promise.all([
      readContentArticles().catch(() => []),
      readContentProjects().catch(() => []),
      readContentGallery().catch(() => []),
      readContentHome().catch(() => normalizeHome({})),
      readContentAbout().catch(() => normalizeAbout({})),
      readUploadsSummary(),
    ]);

    const envMap = readEnvFile();
    const llmBaseUrl = envMap.get("LLM_BASE_URL") ?? process.env.LLM_BASE_URL ?? "";
    const llmModel = envMap.get("LLM_MODEL") ?? process.env.LLM_MODEL ?? "";
    const llmApiKeyPresent = Boolean(
      (envMap.get("LLM_API_KEY") ?? process.env.LLM_API_KEY ?? "").trim(),
    );
    const agentBridgeConfigured = Boolean(readServerEnv("AGENT_BRIDGE_URL"));

    return buildAdminDashboardSummary({
      articles,
      projects,
      gallery,
      home,
      about,
      llmBaseUrl,
      llmModel,
      llmApiKeyPresent,
      agentBridgeConfigured,
      uploads,
    });
  },
);
