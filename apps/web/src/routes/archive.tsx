import { createFileRoute } from "@tanstack/react-router";
import { getArchivePayload } from "../lib/server/data";
import { buildHead } from "../lib/seo";
import "../styles/pages/archive.css";

export const Route = createFileRoute("/archive")({
  head: () =>
    buildHead({ title: "子衿的个人博客网站", description: "所有内容的归档记录，按时间顺序排列。" }),
  loader: () => getArchivePayload(),
  component: ArchivePage,
});

function formatDate(dateIso: string): string {
  const date = new Date(dateIso);
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
}

function ArchivePage() {
  const { articleGroups, projectGroups, articleCount, projectCount, archiveYearCount } =
    Route.useLoaderData();
  const totalCount = articleCount + projectCount;

  return (
    <div className="pg-archive" style={{ display: "contents" }}>
      <section className="archive-hero" data-animate="hero">
        <div className="editorial-container">
          <h1 className="editorial-display" data-animate="hero-item">
            归档
          </h1>
          <p className="editorial-lead" data-animate="hero-item" data-archive-summary>
            所有内容的完整记录。截至目前，共收录 {totalCount} 条内容，包括 {articleCount} 篇文章和{" "}
            {projectCount} 个项目。
          </p>
        </div>
      </section>

      <section className="archive-content">
        <div className="editorial-container">
          {/* Stats Cards */}
          <div className="stats-grid" data-animate="stagger">
            <div className="stat-card glass">
              <span className="stat-number" data-animate="counter" data-archive-stat="articles">
                {articleCount}
              </span>
              <span className="stat-label">文章</span>
            </div>
            <div className="stat-card glass">
              <span className="stat-number" data-animate="counter" data-archive-stat="projects">
                {projectCount}
              </span>
              <span className="stat-label">项目</span>
            </div>
            <div className="stat-card glass">
              <span className="stat-number" data-animate="counter" data-archive-stat="years">
                {archiveYearCount}
              </span>
              <span className="stat-label">年份跨度</span>
            </div>
          </div>

          {/* Articles Archive */}
          <div className="archive-section" data-archive-section="articles" data-animate="fade-up">
            <h2 className="archive-section-title">文章</h2>
            {articleGroups.length === 0 && <p className="empty-text">暂无文章</p>}
            {articleGroups.length > 0 && (
              <div className="archive-list" data-animate="stagger" data-archive-list="articles">
                {articleGroups.map((group) => (
                  <div
                    key={group.year}
                    className="archive-year-group"
                    data-archive-year={group.year}
                  >
                    <div className="year-marker">
                      <span className="year-number">{group.year}</span>
                      <span className="year-count" data-archive-year-count>
                        {group.items.length} 篇
                      </span>
                    </div>
                    <div className="year-items">
                      {group.items.map((article) => (
                        <a key={article.href} href={article.href} className="archive-item glass">
                          <span className="archive-date">{formatDate(article.date)}</span>
                          <span className="archive-title">{article.title}</span>
                          <span className="archive-arrow">→</span>
                        </a>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Projects Archive */}
          <div className="archive-section" data-archive-section="projects" data-animate="fade-up">
            <h2 className="archive-section-title">项目</h2>
            {projectGroups.length === 0 && <p className="empty-text">暂无项目</p>}
            {projectGroups.length > 0 && (
              <div className="archive-list" data-animate="stagger" data-archive-list="projects">
                {projectGroups.map((group) => (
                  <div
                    key={group.year}
                    className="archive-year-group"
                    data-archive-year={group.year}
                  >
                    <div className="year-marker">
                      <span className="year-number">{group.year}</span>
                      <span className="year-count" data-archive-year-count>
                        {group.items.length} 个
                      </span>
                    </div>
                    <div className="year-items">
                      {group.items.map((project) => (
                        <a key={project.href} href={project.href} className="archive-item glass">
                          <span className="archive-date">{formatDate(project.date)}</span>
                          <span className="archive-title">{project.title}</span>
                          <span className="archive-arrow">→</span>
                        </a>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
