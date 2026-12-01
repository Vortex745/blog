export type AdminArticle = {
  id?: string;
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

function buildLocalSlugToken(item: { id?: string; title?: string }, index: number): string {
  return String(item.id ?? "").trim() || String(item.title ?? "").trim() || String(index);
}

export function buildPublicArticleHref(
  article: Pick<AdminArticle, "id" | "title">,
  index: number,
): string {
  const token = buildLocalSlugToken(article, index);
  return `/articles/local-${encodeURIComponent(token)}`;
}

export function buildPublicProjectHref(
  project: Pick<AdminProject, "id" | "title">,
  index: number,
): string {
  const token = buildLocalSlugToken(project, index);
  return `/projects/local-${encodeURIComponent(token)}`;
}
