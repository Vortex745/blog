import { buildPublicItemHref } from "@blog/core/domain-types";
import { createIsomorphicFn } from "@tanstack/react-start";
import { getRequestHost } from "@tanstack/react-start/server";

const PUBLIC_BLOG_ORIGIN = "https://blog.zijin.online";
const getCurrentHostname = createIsomorphicFn()
  .server(() => getRequestHost().split(":", 1)[0]?.toLowerCase())
  .client(() => window.location.hostname);

export type AdminArticle = {
  id?: string;
  publicId?: string;
  title?: string;
  content?: string;
  description?: string;
  coverImage?: string;
  tags?: unknown;
  date?: string;
  updatedAt?: string;
};

export type AdminProject = {
  id?: string;
  publicId?: string;
  title?: string;
  category?: string;
  tech?: string;
  url?: string;
  githubUrl?: string;
  description?: string;
  coverImage?: string;
  imageData?: string;
  date?: string;
  updatedAt?: string;
};

export function escapeHtml(value: unknown): string {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (char) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[char] ?? char,
  );
}

export function formatDate(value: unknown, style: "short" | "long" | "iso" = "short"): string {
  const date = value ? new Date(String(value)) : new Date();
  const validDate = Number.isNaN(date.getTime()) ? new Date() : date;
  if (style === "iso") {
    return `${validDate.getFullYear()}-${String(validDate.getMonth() + 1).padStart(2, "0")}-${String(
      validDate.getDate(),
    ).padStart(2, "0")}`;
  }
  return validDate.toLocaleDateString("zh-CN", {
    year: "numeric",
    month: style === "long" ? "long" : "short",
    day: "numeric",
  });
}

function buildPublicDetailHref(
  collection: "articles" | "projects",
  item: { publicId?: string; id?: string; title?: string },
  index: number,
): string {
  const origin = getCurrentHostname() === "admin.zijin.online" ? PUBLIC_BLOG_ORIGIN : "";
  return `${origin}${buildPublicItemHref(collection, item, index)}`;
}

export function buildPublicArticleHref(
  article: Pick<AdminArticle, "publicId" | "id" | "title">,
  index: number,
): string {
  return buildPublicDetailHref("articles", article, index);
}

export function buildPublicProjectHref(
  project: Pick<AdminProject, "publicId" | "id" | "title">,
  index: number,
): string {
  return buildPublicDetailHref("projects", project, index);
}
