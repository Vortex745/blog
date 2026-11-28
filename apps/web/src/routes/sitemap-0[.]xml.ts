import { createFileRoute } from "@tanstack/react-router";
import { readContentArticles, readContentProjects } from "@blog/core";

/**
 * On-demand sitemap: static pages plus every published article and project
 * from the admin-managed SQLite store. Deviation from the Astro version: the
 * content-collections source is gone, so entries come from SQLite only.
 * Admin routes stay out — they are behind authentication and not indexable.
 */
const SITE = "https://blog.zijin.online";

const PUBLIC_PATHS = [
  "/",
  "/about/",
  "/archive/",
  "/articles/",
  "/articles/new/",
  "/gallery/",
  "/gallery/new/",
  "/projects/",
  "/projects/new/",
  "/search/",
];

function escapeXml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[char] as string,
  );
}

function siteUrl(path: string): string {
  return `${SITE}${encodeURI(path)}`;
}

export async function GET(): Promise<Response> {
  const [sqliteArticles, sqliteProjects] = await Promise.all([
    readContentArticles().catch(() => []),
    readContentProjects().catch(() => []),
  ]);

  const entries: Array<{ loc: string; lastmod?: string }> = PUBLIC_PATHS.map((path) => ({
    loc: siteUrl(path),
  }));

  for (const article of sqliteArticles) {
    entries.push({
      loc: siteUrl(
        `/articles/local-${encodeURIComponent(String(article.id || article.title || ""))}`,
      ),
      lastmod: (article.updatedAt ?? article.date).toISOString(),
    });
  }

  for (const project of sqliteProjects) {
    entries.push({
      loc: siteUrl(
        `/projects/local-${encodeURIComponent(String(project.id || project.title || ""))}`,
      ),
      lastmod: (project.updatedAt ?? project.date).toISOString(),
    });
  }

  entries.sort((a, b) => a.loc.localeCompare(b.loc));

  const body = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...entries.map(
      (entry) =>
        `<url><loc>${escapeXml(entry.loc)}</loc>${entry.lastmod ? `<lastmod>${entry.lastmod}</lastmod>` : ""}</url>`,
    ),
    "</urlset>",
  ].join("");

  return new Response(body, {
    headers: { "content-type": "application/xml; charset=utf-8" },
  });
}

export const Route = createFileRoute("/sitemap-0.xml")({
  server: {
    handlers: {
      GET: () => GET(),
    },
  },
});
