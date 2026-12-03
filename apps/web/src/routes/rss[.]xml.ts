import { createFileRoute } from "@tanstack/react-router";
import { readContentArticles, readContentProjects } from "@blog/core";

/**
 * RSS 2.0 feed sourced directly from the SQLite content store.
 * Deviation from the Astro version: the feed is generated from SQLite content
 * (the admin-managed source of truth) instead of the always-empty content
 * collections — the collections source no longer exists after the framework
 * migration. Fields and URL shapes match the previous output.
 */
const SITE = "https://blog.zijin.online";

function escapeXml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[char] as string,
  );
}

type FeedItem = {
  title: string;
  description: string;
  pubDate: Date;
  link: string;
};

export async function GET(): Promise<Response> {
  const [sqliteArticles, sqliteProjects] = await Promise.all([
    readContentArticles().catch(() => []),
    readContentProjects().catch(() => []),
  ]);

  const items: FeedItem[] = [
    ...sqliteArticles.map((article) => ({
      title: article.title,
      description: article.description || article.summary || "",
      pubDate: article.date,
      link: `/articles/local-${encodeURIComponent(article.id || article.title || "")}`,
    })),
    ...sqliteProjects.map((project) => ({
      title: project.title,
      description: project.description || "",
      pubDate: project.date,
      link: `/projects/local-${encodeURIComponent(project.id || project.title || "")}`,
    })),
  ];

  items.sort((a, b) => b.pubDate.getTime() - a.pubDate.getTime());

  const body = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0">',
    "<channel>",
    `<title>子衿的个人博客网站</title>`,
    `<link>${SITE}/</link>`,
    `<description>子衿的个人博客 — 技术、设计、生活的思考</description>`,
    "<language>zh-CN</language>",
    ...items.map((item) => {
      const fullUrl = escapeXml(`${SITE}${item.link}`);
      return (
        `<item>` +
        `<title>${escapeXml(item.title)}</title>` +
        `<link>${fullUrl}</link>` +
        `<description>${escapeXml(item.description)}</description>` +
        `<pubDate>${item.pubDate.toUTCString()}</pubDate>` +
        `<guid>${fullUrl}</guid>` +
        `</item>`
      );
    }),
    "</channel>",
    "</rss>",
  ].join("");

  return new Response(body, {
    headers: { "content-type": "application/xml; charset=utf-8" },
  });
}

export const Route = createFileRoute("/rss.xml")({
  server: {
    handlers: {
      GET: () => GET(),
    },
  },
});
