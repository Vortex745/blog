import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import {
  ABOUT_AVATAR_PLACEHOLDER,
  getAdminSession,
  getAssistantAiConfig,
  getContentRevision,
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

type PayloadCache = {
  rev: string;
  shell?: PublicShellPayload;
  home?: { articles: ArticleListItem[]; projects: ProjectListItem[] };
  archive?: {
    articleGroups: Array<{
      year: string;
      items: Array<{ title: string; date: string; href: string }>;
    }>;
    projectGroups: Array<{
      year: string;
      items: Array<{ title: string; date: string; href: string }>;
    }>;
    articleCount: number;
    projectCount: number;
    archiveYearCount: number;
  };
  about?: {
    name: string;
    role: string;
    avatar: string;
    bio: string;
    description: string;
    skills: string[];
    philosophyHtml: string;
  };
  gallery?: {
    images: Array<{
      id: string;
      url: string;
      title: string;
      filename: string;
      name: string;
      date: string;
      downloadCount: number;
    }>;
  };
  searchStats?: { totalCount: number; allYears: string[] };
  articleDetails: Map<string, ArticleDetailPayload | null>;
  projectDetails: Map<string, ProjectDetailPayload | null>;
};

let payloadCache: PayloadCache | null = null;

function getCache(): PayloadCache {
  const rev = getContentRevision();
  if (!payloadCache || payloadCache.rev !== rev) {
    payloadCache = {
      rev,
      articleDetails: new Map(),
      projectDetails: new Map(),
    };
  }
  return payloadCache;
}

function computeArticleReadingStats(
  content: string,
  description: string,
): { wordCount: number; readingMinutes: number } {
  const plain = stripMarkdown(content || description || "").trim();
  const wordCount = plain.replace(/\s+/g, "").length;
  const readingMinutes = Math.max(1, Math.ceil(plain.split(/\s+/).filter(Boolean).length / 240));
  return { wordCount, readingMinutes };
}

export const getPublicShellPayload = createServerFn({ method: "GET" }).handler(
  async (): Promise<PublicShellPayload> => {
    const cache = getCache();
    if (cache.shell) return cache.shell;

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

    cache.shell = {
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
    return cache.shell;
  },
);

export const getHomePayload = createServerFn({ method: "GET" }).handler(async () => {
  const cache = getCache();
  if (cache.home) return cache.home;

  const hasSqlite = hasAnyContent();
  const [projects, articles] = hasSqlite
    ? await Promise.all([
        readContentProjects().catch(() => []),
        readContentArticles().catch(() => []),
      ])
    : [[], []];

  const sortedArticles = [...articles]
    .sort((a, b) => b.date.getTime() - a.date.getTime())
    .map((article) => {
      const { wordCount, readingMinutes } = computeArticleReadingStats(
        article.content,
        article.description,
      );
      return {
        title: article.title,
        description: article.description,
        date: article.date.toISOString(),
        tags: article.tags,
        coverImage: article.coverImage || "",
        href: article.href,
        wordCount,
        readingMinutes,
      };
    });

  const sortedProjects = [...projects]
    .sort((a, b) => b.date.getTime() - a.date.getTime())
    .map((project) => ({
      title: project.title,
      description: project.description,
      date: project.date.toISOString(),
      tags: project.tags,
      coverImage: project.coverImage || "",
      href: project.href,
      githubUrl: project.githubUrl || "",
      demoUrl: project.demoUrl || "",
    }));

  cache.home = { articles: sortedArticles, projects: sortedProjects };
  return cache.home;
});

export const getArchivePayload = createServerFn({ method: "GET" }).handler(async () => {
  const cache = getCache();
  if (cache.archive) return cache.archive;

  const [sqliteArticles, sqliteProjects] = await Promise.all([
    readContentArticles().catch(() => []),
    readContentProjects().catch(() => []),
  ]);

  const articleItems = sqliteArticles.map((article) => ({
    title: article.title || "未命名文章",
    date: article.date,
    href: article.href,
  }));
  const projectItems = sqliteProjects.map((project) => ({
    title: project.title || "未命名项目",
    date: project.date,
    href: project.href,
  }));

  function groupPlainItemsByYear<T extends { date: Date }>(items: T[]) {
    const groups: Record<string, T[]> = {};
    for (const item of items) {
      const year = item.date.getFullYear().toString();
      if (!groups[year]) groups[year] = [];
      groups[year].push(item);
    }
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

  cache.archive = {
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
  return cache.archive;
});

export const getAboutPayload = createServerFn({ method: "GET" }).handler(async () => {
  const cache = getCache();
  if (cache.about) return cache.about;

  const about = (await readContentAbout().catch(() => null)) ?? normalizeAbout({});
  const initialPhilosophyHtml = renderMarkdown(
    about.philosophy?.filter(Boolean).join("\n\n") ?? "",
    { emptyHtml: "" },
  );
  cache.about = {
    name: about.name,
    role: about.role,
    avatar: about.avatar,
    bio: about.bio,
    description: about.description,
    skills: about.skills ?? [],
    philosophyHtml: initialPhilosophyHtml,
  };
  return cache.about;
});

export const getGalleryPayload = createServerFn({ method: "GET" }).handler(async () => {
  const cache = getCache();
  if (cache.gallery) return cache.gallery;

  const gallery = await readContentGallery().catch(() => []);
  cache.gallery = {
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
  return cache.gallery;
});

function localSlugToken(value: string): { decoded: string; encoded: string } {
  const encoded = value.slice("local-".length);
  try {
    return { decoded: decodeURIComponent(encoded), encoded };
  } catch {
    return { decoded: encoded, encoded };
  }
}

function findItemBySlug<T extends { id: string; publicId: string; title: string }>(
  items: T[],
  slug: string,
): { item: T; index: number } | null {
  const byPublicId = items.findIndex((item) => item.publicId && item.publicId === slug);
  if (byPublicId >= 0) return { item: items[byPublicId], index: byPublicId };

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

export const getArticleDetail = createServerFn({ method: "GET" })
  .validator((slug: string) => slug)
  .handler(async ({ data: slug }): Promise<ArticleDetailPayload | null> => {
    const cache = getCache();
    if (cache.articleDetails.has(slug)) return cache.articleDetails.get(slug) ?? null;

    const articles = await readContentArticles().catch(() => []);
    const found = findItemBySlug(articles, slug);
    if (!found) {
      if (cache.articleDetails.size < 256) cache.articleDetails.set(slug, null);
      return null;
    }
    const article = found.item;

    const content = article.content || article.description || "";
    const rendered = renderMarkdownDocument(content, {
      emptyHtml: "<p>暂无正文内容。</p>",
      includeToc: true,
      headingIdPrefix: "sqlite-heading",
    });
    const readingMinutes = Math.max(
      1,
      Math.ceil(stripMarkdown(content).split(/\s+/).filter(Boolean).length / 240),
    );

    const sorted = [...articles].sort((a, b) => b.date.getTime() - a.date.getTime());
    const currentIndex = sorted.findIndex((item) => item.id === article.id);
    const prev = currentIndex > 0 ? sorted[currentIndex - 1] : null;
    const next =
      currentIndex >= 0 && currentIndex < sorted.length - 1 ? sorted[currentIndex + 1] : null;

    const result: ArticleDetailPayload = {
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
    if (cache.articleDetails.size < 256) cache.articleDetails.set(slug, result);
    return result;
  });

export const getProjectDetail = createServerFn({ method: "GET" })
  .validator((slug: string) => slug)
  .handler(async ({ data: slug }): Promise<ProjectDetailPayload | null> => {
    const cache = getCache();
    if (cache.projectDetails.has(slug)) return cache.projectDetails.get(slug) ?? null;

    const projects = await readContentProjects().catch(() => []);
    const found = findItemBySlug(projects, slug);
    if (!found) {
      if (cache.projectDetails.size < 256) cache.projectDetails.set(slug, null);
      return null;
    }
    const project = found.item;

    const html = renderMarkdown(project.description || "", { emptyHtml: "<p>暂无项目说明。</p>" });
    const projectTagSet = new Set(project.tags);
    const related = projects
      .filter((item) => item.id !== project.id && item.tags.some((tag) => projectTagSet.has(tag)))
      .slice(0, 2)
      .map((item) => ({
        title: item.title,
        description: item.description,
        href: item.href,
      }));

    const result: ProjectDetailPayload = {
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
    if (cache.projectDetails.size < 256) cache.projectDetails.set(slug, result);
    return result;
  });

export const getSearchStats = createServerFn({ method: "GET" }).handler(async () => {
  const cache = getCache();
  if (cache.searchStats) return cache.searchStats;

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
  cache.searchStats = {
    totalCount: sqliteArticles.length + sqliteProjects.length,
    allYears,
  };
  return cache.searchStats;
});

export const getAdminDashboardPayload = createServerFn({ method: "GET" }).handler(
  async (): Promise<AdminDashboardSummary | null> => {
    const cookieHeader = getRequestHeader("cookie") ?? "";
    const session = await getAdminSession(new Headers({ cookie: cookieHeader }));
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
