export type SeoInput = {
  title: string;
  description: string;
  image?: string;
  url?: string;
  type?: "website" | "article";
  publishedTime?: string;
  tags?: string[];
  canonical?: string;
};

/**
 * Head tags ported from components/astro/SEO.astro, one function per page route.
 * Defaults point at the primary blog domain.
 */
export function buildHead({
  title,
  description,
  image,
  url,
  type = "website",
  publishedTime,
  tags,
  canonical,
}: SeoInput) {
  const siteName = "子衿";
  const pageUrl = url ?? "https://blog.zijin.online";
  const pageImage = image ?? "https://blog.zijin.online/og-image.png";

  const meta = [
    { title },
    { name: "description", content: description },
    { name: "author", content: "子衿" },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:image", content: pageImage },
    { property: "og:url", content: pageUrl },
    { property: "og:type", content: type },
    { property: "og:site_name", content: siteName },
    { property: "og:locale", content: "zh_CN" },
    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:title", content: title },
    { name: "twitter:description", content: description },
    { name: "twitter:image", content: pageImage },
  ];

  if (tags && tags.length > 0) {
    meta.push({ name: "keywords", content: tags.join(", ") });
  }
  if (type === "article" && publishedTime) {
    meta.push({ property: "article:published_time", content: publishedTime });
  }

  const links: Array<{ rel: string; href: string }> = [];
  if (canonical) {
    links.push({ rel: "canonical", href: canonical });
  }

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": type === "article" ? "Article" : "WebSite",
    name: siteName,
    url: "https://blog.zijin.online",
    author: { "@type": "Person", name: "子衿" },
    description,
    ...(type === "article" && publishedTime
      ? { headline: title, datePublished: publishedTime }
      : {}),
  };

  return {
    meta,
    links,
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify(jsonLd).replaceAll("<", "\\u003c"),
      },
    ],
  };
}
