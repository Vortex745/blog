import { stripMarkdown } from "./markdown-text";

export type DomainArticle = {
  id: string;
  publicId: string;
  title: string;
  content: string;
  description: string;
  summary: string;
  coverImage: string;
  tags: string[];
  date: Date;
  updatedAt?: Date;
  href: string;
};

export type ProjectLinkKind = "github" | "web";

export type ResolvedProjectLink = {
  label: string;
  href: string | null;
};

export type ProjectLinkItem = ResolvedProjectLink & {
  kind: ProjectLinkKind;
};

export type DomainProject = {
  id: string;
  publicId: string;
  title: string;
  category: string;
  tech: string;
  url: string;
  description: string;
  coverImage: string;
  imageData: string;
  tags: string[];
  date: Date;
  updatedAt?: Date;
  href: string;
  githubUrl: string;
  demoUrl: string;
};

export type DomainAbout = {
  name: string;
  role: string;
  avatar: string;
  bio: string;
  description: string;
  philosophy: string[];
  skills: string[];
  updatedAt?: Date;
};

export type DomainGallery = {
  id: string;
  title: string;
  imageData: string;
  description: string;
  category: string;
  tags: string[];
  date: Date;
  updatedAt?: Date;
};

function parseJsonArray(value: unknown): unknown[] | null {
  if (Array.isArray(value)) return value;
  if (typeof value !== "string") return null;

  const trimmed = value.trim();
  if (!trimmed.startsWith("[") && !trimmed.startsWith("{")) return null;

  try {
    const parsed = JSON.parse(trimmed);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function splitTags(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter(Boolean);
  }

  const parsed = parseJsonArray(value);
  if (parsed !== null) return splitTags(parsed);

  return String(value ?? "")
    .split(/[,，]/)
    .map((item) => item.trim().replace(/^#+/, "").trim())
    .filter(Boolean);
}

function splitMarkdownBlocks(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter(Boolean);
  }

  const parsed = parseJsonArray(value);
  if (parsed !== null) return splitMarkdownBlocks(parsed);

  return String(value ?? "")
    .split(/\n\n+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function unique(values: string[]): string[] {
  return [...new Set(values.filter(Boolean))];
}

function imageUrl(value: unknown, allowDataImage = false): string {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  if (raw.startsWith("/") && !raw.startsWith("//") && !raw.startsWith("/\\")) return raw;
  if (/^https?:\/\//i.test(raw)) return raw;
  if (allowDataImage && /^data:image\/(?!svg\+xml)/i.test(raw)) return raw;
  return "";
}

export function articleSummary(description: string, content: string): string {
  const source = description.trim() || stripMarkdown(content.trim());
  return source.length > 140 ? `${source.slice(0, 140)}...` : source;
}

export function normalizePublicId(value: unknown): string {
  const raw = String(value ?? "").trim();
  return /^\d{10,}$/.test(raw) ? raw : "";
}

export function buildPublicItemHref(
  collection: "articles" | "projects",
  item: { publicId?: string | null; id?: string | null; title?: string | null },
  index = 0,
): string {
  const publicId = normalizePublicId(item.publicId);
  if (publicId) return `/${collection}/${publicId}`;
  const token = String(item.id ?? "").trim() || String(item.title ?? "").trim() || String(index);
  return `/${collection}/local-${encodeURIComponent(token)}`;
}

export function normalizeDomainArticle(article: any, index: number): DomainArticle | null {
  const title = String(article.title || "").trim();
  const content = String(article.content || "").trim();
  if (!title && !content) return null;

  const id = String(article.id || title || index).trim() || String(index);
  const publicId = normalizePublicId(article.publicId ?? article.public_id);
  const description = String(article.description || "").trim();

  const parsedDate = article.date ? new Date(String(article.date)) : new Date();
  const date = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;

  const parsedUpdated = article.updatedAt ? new Date(String(article.updatedAt)) : undefined;
  const updatedAt =
    parsedUpdated && !Number.isNaN(parsedUpdated.getTime()) ? parsedUpdated : undefined;

  return {
    id,
    publicId,
    title: title || "未命名文章",
    content,
    description,
    summary: articleSummary(description, content),
    coverImage: imageUrl(article.coverImage),
    tags: splitTags(article.tags),
    date,
    updatedAt,
    href: buildPublicItemHref("articles", { publicId, id, title }, index),
  };
}

const DANGEROUS_SCHEME_RE = /^(?:javascript|vbscript|data):/i;
const HTTP_URL_RE = /^https?:\/\//i;
const BARE_HOST_URL_RE =
  /^(?:localhost|(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,})(?::\d{1,5})?(?:[/?#][^\s]*)?$/i;
const LOCALHOST_HOST_RE = /^localhost(?:$|[:/?#])/i;

export function resolveProjectLink(raw: string | null | undefined): ResolvedProjectLink | null {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed || DANGEROUS_SCHEME_RE.test(trimmed)) return null;

  let candidate: string | null = null;
  if (HTTP_URL_RE.test(trimmed)) {
    candidate = trimmed;
  } else if (BARE_HOST_URL_RE.test(trimmed)) {
    candidate = `${LOCALHOST_HOST_RE.test(trimmed) ? "http://" : "https://"}${trimmed}`;
  }

  if (candidate) {
    try {
      const parsed = new URL(candidate);
      if ((parsed.protocol === "http:" || parsed.protocol === "https:") && parsed.hostname) {
        return { label: trimmed, href: candidate };
      }
    } catch {}
  }

  return { label: trimmed, href: null };
}

export function buildProjectLinks(input: {
  githubUrl?: string | null;
  url?: string | null;
}): ProjectLinkItem[] {
  const links: ProjectLinkItem[] = [];
  const github = resolveProjectLink(input.githubUrl);
  if (github) links.push({ kind: "github", ...github });
  const web = resolveProjectLink(input.url);
  if (web) links.push({ kind: "web", ...web });
  return links;
}

export function normalizeDomainProject(project: any, index: number): DomainProject | null {
  const title = String(project.title ?? "").trim();
  const description = String(project.description ?? "").trim();
  if (!title && !description) return null;

  const category = String(project.category ?? "").trim();
  const rawTech = String(project.tech ?? "").trim();
  const rawTags = project.tags;
  const tags = unique([category, ...splitTags(rawTech), ...splitTags(rawTags)]);

  const id = String(project.id || title || index).trim() || String(index);
  const publicId = normalizePublicId(project.publicId ?? project.public_id);
  const image = imageUrl(project.imageData || project.image_data || project.coverImage);
  const url = String(project.url ?? project.demoUrl ?? "").trim();
  const githubUrl = String(project.githubUrl ?? project.github_url ?? "").trim();

  const parsedDate = project.date ? new Date(String(project.date)) : new Date();
  const date = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;

  const parsedUpdated = project.updatedAt ? new Date(String(project.updatedAt)) : undefined;
  const updatedAt =
    parsedUpdated && !Number.isNaN(parsedUpdated.getTime()) ? parsedUpdated : undefined;

  return {
    id,
    publicId,
    title: title || "未命名项目",
    category,
    tech: tags.filter((tag) => tag !== category).join(","),
    url,
    description,
    coverImage: image,
    imageData: image,
    tags,
    date,
    updatedAt,
    href: buildPublicItemHref("projects", { publicId, id, title }, index),
    githubUrl,
    demoUrl: url,
  };
}

export function normalizeDomainAbout(about: any, profileFallback: any): DomainAbout {
  const parsedUpdated = about.updatedAt ? new Date(String(about.updatedAt)) : undefined;
  const updatedAt =
    parsedUpdated && !Number.isNaN(parsedUpdated.getTime()) ? parsedUpdated : undefined;

  return {
    name: String(about.name ?? profileFallback.name ?? "").trim(),
    role: String(about.role ?? profileFallback.role ?? "").trim(),
    avatar: imageUrl(about.avatar) || profileFallback.avatar,
    bio: String(about.bio ?? profileFallback.bio ?? "").trim(),
    description: String(about.description ?? profileFallback.description ?? "").trim(),
    philosophy: splitMarkdownBlocks(about.philosophy ?? profileFallback.philosophy),
    skills: splitTags(about.skills ?? profileFallback.skills),
    updatedAt,
  };
}

export function normalizeDomainGallery(
  input: unknown,
  index: number,
  matchesPersistedImage?: (id: string, imageData: string) => boolean,
): DomainGallery | null {
  if (!input || typeof input !== "object") return null;
  const gallery = input as Record<string, unknown>;
  const title = String(gallery.title ?? "").trim();
  const rawId = gallery.id;
  const rawImageData = gallery.imageData ?? gallery.image_data ?? gallery.url;
  let persistedId: string | undefined;
  let imageData = imageUrl(rawImageData, true);
  if (
    !imageData &&
    matchesPersistedImage &&
    typeof rawId === "string" &&
    typeof rawImageData === "string" &&
    rawImageData.trim()
  ) {
    const protocol = URL.parse(rawImageData, "https://example.invalid/")?.protocol;
    if (
      (protocol === "http:" || protocol === "https:") &&
      matchesPersistedImage(rawId, rawImageData)
    ) {
      persistedId = rawId;
      imageData = rawImageData;
    }
  }
  if (!title && !imageData) return null;

  const parsedDate = gallery.date ? new Date(String(gallery.date)) : new Date();
  const date = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;

  const parsedUpdated = gallery.updatedAt ? new Date(String(gallery.updatedAt)) : undefined;
  const updatedAt =
    parsedUpdated && !Number.isNaN(parsedUpdated.getTime()) ? parsedUpdated : undefined;

  return {
    id: persistedId ?? (String(rawId || title || index).trim() || String(index)),
    title: title || "未命名图片",
    imageData,
    description: String(gallery.description ?? "").trim(),
    category: String(gallery.category ?? "").trim(),
    tags: splitTags(gallery.tags),
    date,
    updatedAt,
  };
}
