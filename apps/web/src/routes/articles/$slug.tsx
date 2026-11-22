import { createFileRoute, notFound } from "@tanstack/react-router";
import { getArticleDetail, type ArticleDetailPayload } from "../../lib/server/data";
import { buildHead } from "../../lib/seo";

export const Route = createFileRoute("/articles/$slug")({
  head: ({ match }) => {
    const detail = (match.loaderData ?? null) as ArticleDetailPayload | null | undefined;
    return buildHead({
      title: "子衿的个人博客网站",
      description: detail?.description ?? "后台本地文章详情",
      image: detail?.cover || undefined,
      url: `/articles/${match.params.slug}/`,
      type: "article",
      publishedTime: detail?.date,
      tags: detail?.tags,
    });
  },
  loader: async ({ params }) => {
    const detail = await getArticleDetail({ data: params.slug });
    if (!detail) throw notFound();
    return detail;
  },
  component: ArticleDetailPage,
});

function formatDateZh(dateIso: string) {
  return new Date(dateIso).toLocaleDateString("zh-CN");
}

function ArticleDetailPage() {
  // loader 在未命中时抛 notFound()，渲染时 detail 必然存在。
  const detail = Route.useLoaderData() as ArticleDetailPayload;

  return (
    <section className="article-detail-section section-light min-h-[100dvh]">
      <div className="article-detail-shell">
        <a
          href="/articles"
          className="article-detail-back link-text text-[var(--color-link-blue)] no-underline hover:underline"
        >
          ← 返回文章列表
        </a>

        {detail.cover && (
          <figure className="front-cover front-cover--article-detail" data-animate="fade-up">
            <img src={detail.cover} alt={`${detail.title} 封面`} />
          </figure>
        )}

        <header className="article-detail-header" data-animate="hero">
          <h1
            className="article-detail-title text-[var(--color-near-black)]"
            data-animate="hero-item"
          >
            {detail.title}
          </h1>
          <div className="article-detail-tags" data-animate="hero-item">
            {detail.tags.map((tag) => (
              <a
                key={tag}
                href={`/articles?tag=${encodeURIComponent(tag)}`}
                className="apple-badge no-underline"
              >
                {tag}
              </a>
            ))}
          </div>
          <div
            className="article-detail-meta caption-text text-[var(--color-text-secondary)]"
            data-animate="hero-item"
          >
            <time>{formatDateZh(detail.date)}</time>
            {detail.updatedAt && <span>更新于 {formatDateZh(detail.updatedAt)}</span>}
            <span>{detail.readingMinutes} 分钟阅读</span>
          </div>
        </header>

        <div className="article-detail-layout">
          <main className="article-detail-main">
            <article
              id="article-content"
              className="article-detail-prose prose prose-apple max-w-none"
              data-animate="fade-up"
              dangerouslySetInnerHTML={{ __html: detail.html }}
            />
          </main>

          <aside className="article-detail-aside" data-animate="fade-up">
            <div className="article-toc-panel">
              <p className="article-toc-label">目录</p>
              {detail.toc.length > 0 ? (
                <nav className="article-toc-nav">
                  {detail.toc.map((heading) => (
                    <a
                      key={heading.id}
                      href={`#${heading.id}`}
                      className={`article-toc-link ${heading.depth === 3 ? "is-depth-3" : ""}`}
                    >
                      {heading.text}
                    </a>
                  ))}
                </nav>
              ) : (
                <nav className="article-toc-nav">
                  <a href="#article-content" className="article-toc-link">
                    正文
                  </a>
                </nav>
              )}
            </div>
          </aside>
        </div>

        <nav
          className="article-pagination grid gap-4 md:grid-cols-2"
          data-animate="stagger"
          aria-label="上一篇和下一篇文章"
        >
          {detail.prev ? (
            <a href={detail.prev.href} className="apple-card no-underline">
              <p className="micro-text mb-2 text-[var(--color-text-secondary)]">上一篇</p>
              <h2 className="card-title text-[var(--color-near-black)]">{detail.prev.title}</h2>
            </a>
          ) : (
            <div className="apple-card opacity-60">
              <p className="caption-text text-[var(--color-text-secondary)]">已经是最新文章</p>
            </div>
          )}
          {detail.next ? (
            <a href={detail.next.href} className="apple-card text-right no-underline">
              <p className="micro-text mb-2 text-[var(--color-text-secondary)]">下一篇</p>
              <h2 className="card-title text-[var(--color-near-black)]">{detail.next.title}</h2>
            </a>
          ) : (
            <div className="apple-card text-right opacity-60">
              <p className="caption-text text-[var(--color-text-secondary)]">已经是最后一篇</p>
            </div>
          )}
        </nav>
      </div>
    </section>
  );
}
