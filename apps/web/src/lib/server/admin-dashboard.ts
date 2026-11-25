import type {
  DomainAbout,
  DomainArticle,
  DomainGallery,
  DomainHome,
  DomainProject,
} from "@blog/core";
import { stripMarkdown } from "@blog/core/markdown";

export type AdminDashboardKind = "article" | "project" | "gallery";
export type AdminDashboardScope = "all" | "last90Days" | "last30Days";

export type AdminDashboardActivityItem = {
  id: string;
  kind: AdminDashboardKind;
  title: string;
  date: string;
  updatedAt: string;
  shortUpdatedDate: string;
  adminHref: "/admin/articles" | "/admin/projects" | "/admin/gallery";
  tags: string[];
  hasCover: boolean;
};

export type AdminDashboardMonthlyPoint = {
  id: string;
  label: string;
  fullLabel: string;
  articles: number;
  projects: number;
  gallery: number;
  total: number;
};

export type AdminDashboardTagStat = {
  tag: string;
  count: number;
  articles: number;
  projects: number;
};

export type AdminDashboardCounts = {
  articles: number;
  projects: number;
  gallery: number;
  totalItems: number;
  totalWords: number;
  uniqueTags: number;
};

export type AdminDashboardHealth = {
  homeGeneratedToday: boolean;
  homeGeneratedDate: string;
  llmConfigured: boolean;
  llmModel: string;
  llmHost: string;
  agentBridgeConfigured: boolean;
  aboutComplete: boolean;
  aboutName: string;
  skillsCount: number;
  articlesMissingCover: number;
  articlesMissingTags: number;
  projectsMissingUrl: number;
  uploadsFileCount: number;
  uploadsTotalBytes: number;
};

export type AdminDashboardSummary = {
  generatedAt: string;
  syncedTimeLabel: string;
  counts: AdminDashboardCounts;
  ranges: Record<AdminDashboardScope, AdminDashboardCounts>;
  monthlySeries: AdminDashboardMonthlyPoint[];
  health: AdminDashboardHealth;
  topTags: AdminDashboardTagStat[];
  recentActivity: AdminDashboardActivityItem[];
};

export type BuildAdminDashboardInput = {
  articles: readonly DomainArticle[];
  projects: readonly DomainProject[];
  gallery: readonly DomainGallery[];
  home: DomainHome;
  about: DomainAbout;
  llmBaseUrl: string;
  llmModel: string;
  llmApiKeyPresent: boolean;
  agentBridgeConfigured: boolean;
  uploads: { fileCount: number; totalBytes: number };
  now?: Date;
};

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function formatLocalDateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate(),
  ).padStart(2, "0")}`;
}

function formatLocalTimeKey(date: Date): string {
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(
    2,
    "0",
  )}:${String(date.getSeconds()).padStart(2, "0")}`;
}

function formatMonthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function countReadableChars(text: string): number {
  return stripMarkdown(text).replace(/\s+/g, "").length;
}

function parseHostname(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";
  try {
    return new URL(trimmed).hostname;
  } catch {
    return "";
  }
}

function summarizeRange(
  articles: readonly DomainArticle[],
  projects: readonly DomainProject[],
  gallery: readonly DomainGallery[],
): AdminDashboardCounts {
  const tagSet = new Set<string>();
  let totalWords = 0;

  for (const article of articles) {
    totalWords += countReadableChars(article.content || article.description);
    for (const tag of article.tags) tagSet.add(tag);
  }
  for (const project of projects) {
    totalWords += countReadableChars(project.description);
    for (const tag of project.tags) tagSet.add(tag);
  }
  for (const image of gallery) {
    for (const tag of image.tags) tagSet.add(tag);
  }

  return {
    articles: articles.length,
    projects: projects.length,
    gallery: gallery.length,
    totalItems: articles.length + projects.length + gallery.length,
    totalWords,
    uniqueTags: tagSet.size,
  };
}

function buildTrailingMonthlySeries(
  articles: readonly DomainArticle[],
  projects: readonly DomainProject[],
  gallery: readonly DomainGallery[],
  now: Date,
  months = 12,
): AdminDashboardMonthlyPoint[] {
  const buckets = new Map<string, AdminDashboardMonthlyPoint>();
  const orderedKeys: string[] = [];

  for (let offset = months - 1; offset >= 0; offset -= 1) {
    const cursor = new Date(now.getFullYear(), now.getMonth() - offset, 1);
    const id = formatMonthKey(cursor);
    const monthNumber = cursor.getMonth() + 1;
    orderedKeys.push(id);
    buckets.set(id, {
      id,
      label: `${monthNumber}月`,
      fullLabel: `${cursor.getFullYear()}年${monthNumber}月`,
      articles: 0,
      projects: 0,
      gallery: 0,
      total: 0,
    });
  }

  for (const article of articles) {
    const bucket = buckets.get(formatMonthKey(article.date));
    if (bucket) {
      bucket.articles += 1;
      bucket.total += 1;
    }
  }
  for (const project of projects) {
    const bucket = buckets.get(formatMonthKey(project.date));
    if (bucket) {
      bucket.projects += 1;
      bucket.total += 1;
    }
  }
  for (const image of gallery) {
    const bucket = buckets.get(formatMonthKey(image.date));
    if (bucket) {
      bucket.gallery += 1;
      bucket.total += 1;
    }
  }

  return orderedKeys.map((key) => buckets.get(key)!);
}

/**
 * Pure server-side aggregation for the admin dashboard.
 * Every count, trend point, health check, and activity entry is derived strictly
 * from real SQLite content and masked runtime settings.
 */
export function buildAdminDashboardSummary(input: BuildAdminDashboardInput): AdminDashboardSummary {
  const now = input.now ?? new Date();
  const nowMs = now.getTime();
  const cutoff30Ms = nowMs - 30 * MS_PER_DAY;
  const cutoff90Ms = nowMs - 90 * MS_PER_DAY;

  const articles30 = input.articles.filter((a) => a.date.getTime() >= cutoff30Ms);
  const projects30 = input.projects.filter((p) => p.date.getTime() >= cutoff30Ms);
  const gallery30 = input.gallery.filter((g) => g.date.getTime() >= cutoff30Ms);

  const articles90 = input.articles.filter((a) => a.date.getTime() >= cutoff90Ms);
  const projects90 = input.projects.filter((p) => p.date.getTime() >= cutoff90Ms);
  const gallery90 = input.gallery.filter((g) => g.date.getTime() >= cutoff90Ms);

  const allCounts = summarizeRange(input.articles, input.projects, input.gallery);
  const ranges: Record<AdminDashboardScope, AdminDashboardCounts> = {
    all: allCounts,
    last90Days: summarizeRange(articles90, projects90, gallery90),
    last30Days: summarizeRange(articles30, projects30, gallery30),
  };

  const tagMap = new Map<string, AdminDashboardTagStat>();
  for (const article of input.articles) {
    for (const tag of article.tags) {
      const current = tagMap.get(tag) ?? { tag, count: 0, articles: 0, projects: 0 };
      current.count += 1;
      current.articles += 1;
      tagMap.set(tag, current);
    }
  }
  for (const project of input.projects) {
    for (const tag of project.tags) {
      const current = tagMap.get(tag) ?? { tag, count: 0, articles: 0, projects: 0 };
      current.count += 1;
      current.projects += 1;
      tagMap.set(tag, current);
    }
  }
  const topTags = Array.from(tagMap.values())
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, "zh-CN"))
    .slice(0, 8);

  const recentActivity: AdminDashboardActivityItem[] = [
    ...input.articles.map((article) => {
      const updated = article.updatedAt ?? article.date;
      return {
        id: `article:${article.id}`,
        kind: "article" as const,
        title: article.title,
        date: article.date.toISOString(),
        updatedAt: updated.toISOString(),
        shortUpdatedDate: formatLocalDateKey(updated),
        adminHref: "/admin/articles" as const,
        tags: article.tags.slice(0, 3),
        hasCover: Boolean(article.coverImage),
      };
    }),
    ...input.projects.map((project) => {
      const updated = project.updatedAt ?? project.date;
      return {
        id: `project:${project.id}`,
        kind: "project" as const,
        title: project.title,
        date: project.date.toISOString(),
        updatedAt: updated.toISOString(),
        shortUpdatedDate: formatLocalDateKey(updated),
        adminHref: "/admin/projects" as const,
        tags: project.tags.slice(0, 3),
        hasCover: Boolean(project.coverImage),
      };
    }),
    ...input.gallery.map((image) => {
      const updated = image.updatedAt ?? image.date;
      return {
        id: `gallery:${image.id}`,
        kind: "gallery" as const,
        title: image.title,
        date: image.date.toISOString(),
        updatedAt: updated.toISOString(),
        shortUpdatedDate: formatLocalDateKey(updated),
        adminHref: "/admin/gallery" as const,
        tags: image.tags.slice(0, 3),
        hasCover: Boolean(image.imageData),
      };
    }),
  ]
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .slice(0, 12);

  const today = formatLocalDateKey(now);
  const llmBaseUrl = input.llmBaseUrl.trim();
  const llmModel = input.llmModel.trim();
  const llmConfigured = Boolean(input.llmApiKeyPresent && llmBaseUrl && llmModel);
  const aboutComplete = Boolean(
    input.about.name.trim() &&
    input.about.bio.trim() &&
    (input.about.skills.length > 0 || input.about.philosophy.length > 0),
  );

  return {
    generatedAt: now.toISOString(),
    syncedTimeLabel: formatLocalTimeKey(now),
    counts: allCounts,
    ranges,
    monthlySeries: buildTrailingMonthlySeries(input.articles, input.projects, input.gallery, now),
    health: {
      homeGeneratedToday: input.home.generatedDate === today,
      homeGeneratedDate: input.home.generatedDate,
      llmConfigured,
      llmModel,
      llmHost: parseHostname(llmBaseUrl),
      agentBridgeConfigured: input.agentBridgeConfigured,
      aboutComplete,
      aboutName: input.about.name,
      skillsCount: input.about.skills.length,
      articlesMissingCover: input.articles.filter((a) => !a.coverImage).length,
      articlesMissingTags: input.articles.filter((a) => a.tags.length === 0).length,
      projectsMissingUrl: input.projects.filter((p) => !p.url).length,
      uploadsFileCount: input.uploads.fileCount,
      uploadsTotalBytes: input.uploads.totalBytes,
    },
    topTags,
    recentActivity,
  };
}
