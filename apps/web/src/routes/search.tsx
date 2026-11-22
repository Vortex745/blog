import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { getSearchStats } from "../lib/server/data";
import { buildHead } from "../lib/seo";
import "../styles/pages/search.css";

export const Route = createFileRoute("/search")({
  head: () => buildHead({ title: "子衿的个人博客网站", description: "搜索文章和项目内容。" }),
  validateSearch: (search: Record<string, unknown>): { q?: string } => ({
    q: typeof search.q === "string" && search.q ? search.q : undefined,
  }),
  loader: () => getSearchStats(),
  component: SearchPage,
});

type SearchItem = {
  url: string;
  type: "article" | "project";
  date: string;
  title: string;
  description: string;
  tags: string[];
};

type SearchResponse = { ok: boolean; items: SearchItem[] };

function formatDate(dateStr: string) {
  const d = new Date(dateStr);
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
}

async function fetchResults(params: {
  query: string;
  type: string;
  year: string;
}): Promise<SearchItem[]> {
  const search = new URLSearchParams();
  if (params.query.trim()) search.set("q", params.query.trim());
  if (params.type !== "all") search.set("type", params.type);
  if (params.year !== "all") search.set("year", params.year);

  try {
    const response = await fetch(`/api/search?${search.toString()}`);
    const data = (await response.json()) as SearchResponse;
    if (data.ok) return data.items;
    return [];
  } catch {
    return [];
  }
}

function SearchPage() {
  const { totalCount, allYears } = Route.useLoaderData();
  const initialQuery = Route.useSearch().q ?? "";

  const [query, setQuery] = useState(initialQuery);
  const [type, setType] = useState("all");
  const [year, setYear] = useState("all");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [debounced, setDebounced] = useState(initialQuery);

  // Debounce the search input (200ms), same cadence as the vanilla version.
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebounced(query);
    }, 200);
    return () => clearTimeout(timer);
  }, [query]);

  const resultsQuery = useQuery({
    queryKey: ["search", debounced, type, year],
    queryFn: () => fetchResults({ query: debounced, type, year }),
  });

  const items = resultsQuery.data ?? [];
  const resultsCount = items.length === 0 ? "找到 0 条结果" : `找到 ${items.length} 条结果`;
  const showEmpty = items.length === 0;

  return (
    <div className="pg-search" style={{ display: "contents" }}>
      <div className="editorial-container">
        <div className="search-layout-grid">
          <aside className="search-sidebar">
            <div className="search-hero" data-animate="hero">
              <h1 className="editorial-display" data-animate="hero-item">
                搜索
              </h1>
              <p className="editorial-lead" data-animate="hero-item">
                在 {totalCount} 条内容中查找你感兴趣的文章和项目。
              </p>
            </div>

            {/* Search Input */}
            <div className="search-box" data-animate="fade-up">
              <div className="search-input-wrap">
                <svg
                  className="search-icon"
                  xmlns="http://www.w3.org/2000/svg"
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="11" cy="11" r="8" />
                  <path d="m21 21-4.3-4.3" />
                </svg>
                <input
                  type="text"
                  id="search-input"
                  className="search-input glass"
                  placeholder="输入关键词搜索…"
                  autoComplete="off"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
                <button
                  id="search-clear"
                  className={`search-clear ${query ? "" : "hidden"}`}
                  aria-label="清除搜索"
                  onClick={() => {
                    setQuery("");
                  }}
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M18 6 6 18" />
                    <path d="m6 6 12 12" />
                  </svg>
                </button>
              </div>
            </div>

            {/* Filters */}
            <div className="search-filters glass" data-animate="fade-up">
              <button
                id="filter-toggle"
                className="filter-toggle"
                aria-expanded={filtersOpen}
                aria-controls="filter-content"
                onClick={() => setFiltersOpen(!filtersOpen)}
              >
                <svg
                  className="filter-toggle-icon"
                  xmlns="http://www.w3.org/2000/svg"
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M22 3H2l8 9.46V19l4 2v-8.54L22 3z" />
                </svg>
                <span>筛选</span>
                <svg
                  className="filter-chevron"
                  xmlns="http://www.w3.org/2000/svg"
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </button>
              <div
                id="filter-content"
                className={`filter-content ${filtersOpen ? "is-open" : ""}`}
                aria-hidden={!filtersOpen}
              >
                {/* Type Filter */}
                <div className="filter-group">
                  <span className="filter-label">类型</span>
                  <div className="filter-options" id="type-filters">
                    {[
                      ["all", "全部"],
                      ["article", "文章"],
                      ["project", "项目"],
                    ].map(([value, label]) => (
                      <button
                        key={value}
                        className={`filter-chip ${type === value ? "active" : ""}`}
                        data-type={value}
                        onClick={() => setType(value)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Year Filter */}
                <div className="filter-group">
                  <span className="filter-label">年份</span>
                  <div className="filter-options" id="year-filters">
                    <button
                      className={`filter-chip ${year === "all" ? "active" : ""}`}
                      data-year="all"
                      onClick={() => setYear("all")}
                    >
                      全部
                    </button>
                    {allYears.map((y) => (
                      <button
                        key={y}
                        className={`filter-chip ${year === y ? "active" : ""}`}
                        data-year={y}
                        onClick={() => setYear(y)}
                      >
                        {y}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </aside>

          <main className="search-main">
            {/* Results */}
            <div className="search-results">
              <div className="results-header" data-animate="fade-up">
                <span id="results-count" className="results-count">
                  {items.length === 0 && !debounced && type === "all" && year === "all"
                    ? `显示全部 ${totalCount} 条结果`
                    : resultsCount}
                </span>
              </div>
              <div id="results-list" className="results-list" data-animate="stagger">
                {items.map((item) => (
                  <a key={item.url} href={item.url} className="result-item glass">
                    <div className="result-meta">
                      <span className={`result-type ${item.type}`}>
                        {item.type === "article" ? "文章" : "项目"}
                      </span>
                      <span className="result-date">{formatDate(item.date)}</span>
                    </div>
                    <h3 className="result-title">{item.title}</h3>
                    <p className="result-desc">{item.description}</p>
                    <div className="result-tags">
                      {item.tags.map((tag) => (
                        <span key={tag} className="result-tag">
                          {tag}
                        </span>
                      ))}
                    </div>
                  </a>
                ))}
              </div>
              <div id="results-empty" className={`results-empty ${showEmpty ? "" : "hidden"}`}>
                <svg
                  xmlns="http://www.w3.org/2000/svg"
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
                  <circle cx="11" cy="11" r="8" />
                  <path d="m21 21-4.3-4.3" />
                  <path d="M8 8l6 6" />
                  <path d="M14 8l-6 6" />
                </svg>
                <p className="empty-title">未找到匹配结果</p>
                <p className="empty-desc">尝试更换关键词或调整筛选条件</p>
              </div>
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}
