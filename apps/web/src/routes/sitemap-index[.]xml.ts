import { createFileRoute } from "@tanstack/react-router";

/** Sitemap index pointing at the on-demand URL set. */
export async function GET(): Promise<Response> {
  const body = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    `<sitemap><loc>https://blog.zijin.online/sitemap-0.xml</loc></sitemap>`,
    "</sitemapindex>",
  ].join("");

  return new Response(body, {
    headers: { "content-type": "application/xml; charset=utf-8" },
  });
}

export const Route = createFileRoute("/sitemap-index.xml")({
  server: {
    handlers: {
      GET: () => GET(),
    },
  },
});
