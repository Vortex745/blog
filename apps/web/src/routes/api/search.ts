import { createFileRoute } from "@tanstack/react-router";
import {
  jsonResponse,
  readContentArticles,
  readContentProjects,
  searchQuerySchema,
} from "@blog/core";

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const { q, type, year } = searchQuerySchema.parse(Object.fromEntries(url.searchParams));

  const [sqliteArticles, sqliteProjects] = await Promise.all([
    readContentArticles().catch(() => []),
    readContentProjects().catch(() => []),
  ]);

  const articles = sqliteArticles.map((a) => ({
    id: `local-${a.id || a.title || ""}`,
    title: a.title || "",
    description: a.description || "无简介",
    date: a.date.toISOString(),
    tags: a.tags,
    type: "article" as const,
    url: `/articles/local-${encodeURIComponent(a.id || a.title || "")}`,
  }));

  const projects = sqliteProjects.map((p) => ({
    id: `local-${p.id || p.title || ""}`,
    title: p.title || "",
    description: p.description || "",
    date: p.date.toISOString(),
    tags: p.tags,
    type: "project" as const,
    url: `/projects/local-${encodeURIComponent(p.id || p.title || "")}`,
  }));

  let items = [...articles, ...projects];

  if (q) {
    items = items.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.tags.some((tag) => tag.toLowerCase().includes(q)),
    );
  }

  if (type !== "all") {
    items = items.filter((item) => item.type === type);
  }

  if (year !== "all") {
    items = items.filter((item) => new Date(item.date).getFullYear().toString() === year);
  }

  return jsonResponse({ ok: true, items, total: items.length });
}

export const Route = createFileRoute("/api/search")({
  server: {
    handlers: {
      GET: ({ request }) => GET(request),
    },
  },
});
