import { createFileRoute } from "@tanstack/react-router";
import { useRef, useState, type CSSProperties } from "react";
import { stripMarkdown } from "@blog/core/markdown";
import { COVER_IMAGE_PLACEHOLDER } from "@blog/core/placeholder-images";
import { getArticlesPayload } from "../../lib/server/data";
import { buildHead } from "../../lib/seo";
import "../../styles/pages/articles.css";

export const Route = createFileRoute("/articles/")({
  head: () =>
    buildHead({ title: "子衿的个人博客网站", description: "技术、设计与生活的思考记录。" }),
  validateSearch: (search: Record<string, unknown>): { tag?: string } => ({
    tag: typeof search.tag === "string" && search.tag ? search.tag : undefined,
  }),
  loader: () => getArticlesPayload(),
  component: ArticlesPage,
});

function formatDate(dateIso: string) {
  return new Date(dateIso).toLocaleDateString("zh-CN", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function ArticlesPage() {
  const { articles, allTags } = Route.useLoaderData();
  const navigate = Route.useNavigate();
  const currentTag = Route.useSearch().tag ?? "all";
  // 上一次过滤时可见的行集合（仅在 selectTag 事件回调中读写）。
  const [entering, setEntering] = useState<Map<number, number>>(new Map());
  const previouslyVisibleRef = useRef<Set<number> | null>(null);

  function selectTag(nextTag: string) {
    const visible = new Set<number>();
    articles.forEach((article, idx) => {
      if (nextTag === "all" || article.tags.includes(nextTag)) visible.add(idx);
    });

    const previous = previouslyVisibleRef.current;
    if (previous !== null) {
      const nextEntering = new Map<number, number>();
      let visibleIdx = 0;
      articles.forEach((_article, idx) => {
        if (visible.has(idx) && !previous.has(idx)) {
          nextEntering.set(idx, Math.min(visibleIdx, 5) * 30);
        }
        if (visible.has(idx)) visibleIdx += 1;
      });
      setEntering(nextEntering);
      previouslyVisibleRef.current = visible;
    }

    // 与原 astro 行为一致：replaceState，不产生历史条目。
    void navigate({
      search: { tag: nextTag === "all" ? undefined : nextTag },
      replace: true,
    });
  }

  const visibleArticles = articles.filter(
    (article) => currentTag === "all" || article.tags.includes(currentTag),
  );
  const rowNumber = new Map(visibleArticles.map((article, idx) => [article.href, idx + 1]));
  const hasEmptyTagState = currentTag !== "all" && visibleArticles.length === 0;
  const coverPlaceholder = COVER_IMAGE_PLACEHOLDER;

  return (
    <div className="pg-articles" style={{ display: "contents" }}>
      <section className="articles-hero" data-animate="hero">
        <div className="editorial-container">
          <h1 className="articles-title" data-animate="hero-item">
            文章
          </h1>
          <p className="articles-subtitle" data-animate="hero-item">
            技术、设计与生活的思考记录
          </p>

          {/* Stats */}
          <div className="articles-stats" data-animate="hero-item">
            <span className="articles-stat">{articles.length} 篇文章</span>
            <span className="articles-stat-sep">·</span>
            <span className="articles-stat">{allTags.length} 个标签</span>
          </div>
        </div>
      </section>

      <section className="articles-content">
        <div className="editorial-container">
          {/* Tag Filters */}
          <div className="filter-bar" data-animate="fade-up" id="tag-filters">
            <button
              className={`filter-chip ${currentTag === "all" ? "active" : ""}`}
              data-tag="all"
              onClick={() => selectTag("all")}
            >
              全部
            </button>
            {allTags.map((tag) => (
              <button
                key={tag}
                className={`filter-chip ${currentTag === tag ? "active" : ""}`}
                data-tag={tag}
                onClick={() => selectTag(tag)}
              >
                {tag}
              </button>
            ))}
          </div>

          {/* Dense Article List */}
          {articles.length > 0 ? (
            <div className="articles-dense-list" data-animate="stagger" id="articles-list">
              {articles.map((article, idx) => {
                const visible = currentTag === "all" || article.tags.includes(currentTag);
                const delay = entering.get(idx);
                const style = (
                  delay !== undefined ? { "--enter-delay": `${delay}ms` } : undefined
                ) as CSSProperties | undefined;
                return (
                  <a
                    key={article.href}
                    href={article.href}
                    className={`article-row ${visible ? "" : "hidden"} ${delay !== undefined ? "is-entering" : ""}`}
                    style={style}
                    data-tags={JSON.stringify(article.tags)}
                  >
                    <div className="article-row-num">
                      {String(rowNumber.get(article.href) ?? 1).padStart(2, "0")}
                    </div>
                    <div className="front-cover front-cover--row">
                      <img
                        src={article.coverImage || coverPlaceholder}
                        alt={article.coverImage ? `${article.title} 封面` : ""}
                        loading="lazy"
                      />
                    </div>
                    <div className="article-row-main">
                      <div className="article-row-top">
                        <h3 className="article-row-title">{article.title}</h3>
                        <span className="article-row-date">{formatDate(article.date)}</span>
                      </div>
                      <p className="article-row-desc">{stripMarkdown(article.description)}</p>
                      <div className="article-row-bottom">
                        <div className="article-row-tags">
                          {article.tags.map((tag) => (
                            <span key={tag} className="article-row-tag">
                              {tag}
                            </span>
                          ))}
                        </div>
                        <span className="article-row-arrow">
                          <svg
                            width="14"
                            height="14"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <path d="M5 12h14" />
                            <path d="m12 5 7 7-7 7" />
                          </svg>
                        </span>
                      </div>
                    </div>
                  </a>
                );
              })}
            </div>
          ) : (
            <div className="empty-placeholder">
              <svg
                width="48"
                height="48"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="empty-icon"
              >
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
                <path d="M14 2v6h6" />
                <path d="M16 13H8" />
                <path d="M16 17H8" />
                <path d="M10 9H8" />
              </svg>
              <p className="empty-title">暂无文章</p>
              <p className="empty-desc">还没有发布任何文章，请在后台添加内容。</p>
            </div>
          )}

          {/* Empty State */}
          <div id="empty-state" className={`empty-state ${hasEmptyTagState ? "" : "hidden"}`}>
            <p>该标签下暂无文章。</p>
          </div>
        </div>
      </section>
    </div>
  );
}
