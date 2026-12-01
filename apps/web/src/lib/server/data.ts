import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import {
  ABOUT_AVATAR_PLACEHOLDER,
  getAssistantAiConfig,
  getAuth,
  hasAnyContent,
  normalizeAbout,
  readContentAbout,
  readContentArticles,
  readContentGallery,
  readContentProjects,
  readEnvFile,
  renderMarkdown,
  renderMarkdownDocument,
  resolvePiChatEndpoint,
} from "@blog/core";
import { stripMarkdown } from "@blog/core/markdown";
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
  wordCount: number;
  readingMinutes: number;
};

export type PublicShellTag = {
  name: string;
  count: number;
};

export type PublicShellPayload = {
  profile: {
    name: string;
    role: string;
    avatar: string;
    bio: string;
  };
  tags: PublicShellTag[];
  stats: {
    articleCount: number;
    projectCount: number;
  };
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

/** 计算文章去 Markdown 后的字数与预计阅读分钟数。 */
function computeArticleReadingStats(
  content: string,
  description: string,
): { wordCount: number; readingMinutes: number } {
  const plain = stripMarkdown(content || description || "").trim();
  const wordCount = plain.replace(/\s+/g, "").length;
  const readingMinutes = Math.max(1, Math.ceil(plain.split(/\s+/).filter(Boolean).length / 240));
  return { wordCount, readingMinutes };
}

/** 公共双栏外壳侧栏 payload：作者名片、标签计数与全站统计。 */
export const getPublicShellPayload = createServerFn({ method: "GET" }).handler(
  async (): Promise<PublicShellPayload> => {
    const hasSqlite = hasAnyContent();
    const [about, articles, projects] = hasSqlite
      ? await Promise.all([
          readContentAbout().catch(() => null),
          readContentArticles().catch(() => []),
          readContentProjects().catch(() => []),
        ])
      : [null, [], []];
    const profile = about ?? normalizeAbout({});
    const rawAvatar = profile.avatar ?? "";
    const avatar =
      !rawAvatar.trim() ||
      rawAvatar === ABOUT_AVATAR_PLACEHOLDER ||
      rawAvatar.includes("placeholder")
        ? "/logo.jpg"
        : rawAvatar;

    const tagCounts = new Map<string, number>();
    const collectTags = (items: ReadonlyArray<{ tags: string[] }>) => {
      for (const item of items) {
        for (const rawTag of item.tags) {
          const name = rawTag.trim();
          if (!name) continue;
          tagCounts.set(name, (tagCounts.get(name) ?? 0) + 1);
        }
      }
    };
    collectTags(articles);
    collectTags(projects);
    const tags: PublicShellTag[] = Array.from(tagCounts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "zh-CN"));

    return {
      profile: {
        name: profile.name,
        role: profile.role,
        avatar,
        bio: profile.bio,
      },
      tags,
      stats: {
        articleCount: articles.length,
        projectCount: projects.length,
      },
    };
  },
);

/** 首页 payload：文章与项目流。 */
export const getHomePayload = createServerFn({ method: "GET" }).handler(async () => {
  const hasSqlite = hasAnyContent();
  const [projects, articles] = hasSqlite
    ? await Promise.all([
        readContentProjects().catch(() => []),
        readContentArticles().catch(() => []),
      ])
    : [[], []];

  const sortedArticles = articles
    .map((article) => {
      const { wordCount, readingMinutes } = computeArticleReadingStats(
        article.content,
        article.description,
      );
      return {
        title: article.title,
        description: article.description,
        date: article.date.getTime(),
        tags: article.tags,
        coverImage: article.coverImage || "",
        href: article.href,
        wordCount,
        readingMinutes,
      };
    })
    .sort((a, b) => b.date - a.date);

  const sortedProjects = projects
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

  return {
    articles: sortedArticles.map((item) => ({ ...item, date: new Date(item.date).toISOString() })),
    projects: sortedProjects.map((item) => ({ ...item, date: new Date(item.date).toISOString() })),
  };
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
  githubUrl: string;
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
      githubUrl: project.githubUrl || "",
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

    const [articles, projects, gallery, about, uploads] = await Promise.all([
      readContentArticles().catch(() => []),
      readContentProjects().catch(() => []),
      readContentGallery().catch(() => []),
      readContentAbout().catch(() => normalizeAbout({})),
      readUploadsSummary(),
    ]);

    const envMap = readEnvFile();
    const llmBaseUrl = envMap.get("LLM_BASE_URL") ?? process.env.LLM_BASE_URL ?? "";
    const llmModel = envMap.get("LLM_MODEL") ?? process.env.LLM_MODEL ?? "";
    const llmApiKeyPresent = Boolean(
      (envMap.get("LLM_API_KEY") ?? process.env.LLM_API_KEY ?? "").trim(),
    );
    const visitorChatConfigured = Boolean(resolvePiChatEndpoint(getAssistantAiConfig()));

    return buildAdminDashboardSummary({
      articles,
      projects,
      gallery,
      about,
      llmBaseUrl,
      llmModel,
      llmApiKeyPresent,
      visitorChatConfigured,
      uploads,
    });
  },
);
