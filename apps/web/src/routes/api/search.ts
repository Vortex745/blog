import { createFileRoute } from "@tanstack/react-router";
import {
  getContentRevision,
  jsonResponse,
  readContentArticles,
  readContentProjects,
  searchQuerySchema,
} from "@blog/core";

type IndexedSearchItem = {
  item: {
    id: string;
    title: string;
    description: string;
    date: string;
    tags: string[];
    type: "article" | "project";
    url: string;
  };
  titleLower: string;
  descLower: string;
  tagsLower: string[];
  year: string;
};

let searchIndexCache: { rev: string; entries: IndexedSearchItem[] } | null = null;

async function getSearchIndex(): Promise<IndexedSearchItem[]> {
  const rev = getContentRevision();
  if (searchIndexCache && searchIndexCache.rev === rev) {
    return searchIndexCache.entries;
  }

  const [sqliteArticles, sqliteProjects] = await Promise.all([
    readContentArticles().catch(() => []),
    readContentProjects().catch(() => []),
  ]);

  const entries: IndexedSearchItem[] = [
    ...sqliteArticles.map((a) => {
      const title = a.title || "";
      const description = a.description || "无简介";
      return {
        item: {
          id: `local-${a.id || a.title || ""}`,
          title,
          description,
          date: a.date.toISOString(),
          tags: a.tags,
          type: "article" as const,
          url: `/articles/local-${encodeURIComponent(a.id || a.title || "")}`,
        },
        titleLower: title.toLowerCase(),
        descLower: description.toLowerCase(),
        tagsLower: a.tags.map((tag) => tag.toLowerCase()),
        year: a.date.getFullYear().toString(),
      };
    }),
    ...sqliteProjects.map((p) => {
      const title = p.title || "";
      const description = p.description || "";
      return {
        item: {
          id: `local-${p.id || p.title || ""}`,
          title,
          description,
          date: p.date.toISOString(),
          tags: p.tags,
          type: "project" as const,
          url: `/projects/local-${encodeURIComponent(p.id || p.title || "")}`,
        },
        titleLower: title.toLowerCase(),
        descLower: description.toLowerCase(),
        tagsLower: p.tags.map((tag) => tag.toLowerCase()),
        year: p.date.getFullYear().toString(),
      };
    }),
  ];

  searchIndexCache = { rev, entries };
  return entries;
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const { q, type, year } = searchQuerySchema.parse(Object.fromEntries(url.searchParams));
  const entries = await getSearchIndex();

  const items = [];
  for (const entry of entries) {
    if (type !== "all" && entry.item.type !== type) continue;
    if (year !== "all" && entry.year !== year) continue;
    if (
      q &&
      !entry.titleLower.includes(q) &&
      !entry.descLower.includes(q) &&
      !entry.tagsLower.some((tag) => tag.includes(q))
    ) {
      continue;
    }
    items.push(entry.item);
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
