import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { stripMarkdown } from "@blog/core/markdown";
import { COVER_IMAGE_PLACEHOLDER } from "@blog/core/placeholder-images";
import { getProjectsPayload } from "../../lib/server/data";
import { buildHead } from "../../lib/seo";
import "../../styles/pages/projects.css";

export const Route = createFileRoute("/projects/")({
  head: () =>
    buildHead({ title: "子衿的个人博客网站", description: "开源作品与个人实践项目展示。" }),
  loader: () => getProjectsPayload(),
  component: ProjectsPage,
});

function formatDate(dateIso: string) {
  return new Date(dateIso).toLocaleDateString("zh-CN", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function ProjectsPage() {
  const { projects, allTags } = Route.useLoaderData();
  const [currentTag, setCurrentTag] = useState("all");

  const visibleProjects = projects.filter(
    (project) => currentTag === "all" || project.tags.includes(currentTag),
  );
  const coverPlaceholder = COVER_IMAGE_PLACEHOLDER;

  return (
    <div className="pg-projects" style={{ display: "contents" }}>
      <section className="projects-hero" data-animate="hero">
        <div className="editorial-container">
          <h1 className="projects-title" data-animate="hero-item">
            项目
          </h1>
          <p className="projects-subtitle" data-animate="hero-item">
            开源作品与个人实践
          </p>
          <div className="projects-stats" data-animate="hero-item">
            <span className="projects-stat">{projects.length} 个项目</span>
            <span className="projects-stat-sep">·</span>
            <span className="projects-stat">{allTags.length} 个技术标签</span>
          </div>
        </div>
      </section>

      <section className="projects-content">
        <div className="editorial-container">
          {/* Tag Filters */}
          <div className="filter-bar" data-animate="fade-up" id="tag-filters">
            <button
              className={`filter-chip ${currentTag === "all" ? "active" : ""}`}
              data-tag="all"
              onClick={() => setCurrentTag("all")}
            >
              全部
            </button>
            {allTags.map((tag) => (
              <button
                key={tag}
                className={`filter-chip ${currentTag === tag ? "active" : ""}`}
                data-tag={tag}
                onClick={() => setCurrentTag(tag)}
              >
                {tag}
              </button>
            ))}
          </div>

          {/* Dense Project Grid */}
          {projects.length > 0 ? (
            <div className="projects-dense-grid" data-animate="stagger" id="projects-list">
              {visibleProjects.map((project, idx) => (
                <div
                  key={project.href}
                  className="project-item glass"
                  data-tags={JSON.stringify(project.tags)}
                >
                  <a href={project.href} className="project-card">
                    <div className="front-cover front-cover--card">
                      <img
                        src={project.coverImage || coverPlaceholder}
                        alt={project.coverImage ? `${project.title} 封面` : ""}
                        loading="lazy"
                      />
                    </div>
                    <div className="project-card-header">
                      <div className="project-card-num">{String(idx + 1).padStart(2, "0")}</div>
                      <div className="project-card-meta">
                        <span className="project-card-date">{formatDate(project.date)}</span>
                        <div className="project-card-tags">
                          {project.tags.slice(0, 3).map((tag) => (
                            <span key={tag} className="project-card-tag">
                              {tag}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                    <h3 className="project-card-title">{project.title}</h3>
                    <p className="project-card-desc">{stripMarkdown(project.description)}</p>
                  </a>
                  <div className="project-card-links">
                    {project.githubUrl && (
                      <a
                        href={project.githubUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="project-link"
                      >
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
                          <path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4" />
                          <path d="M9 18c-4.51 2-5-2-7-2" />
                        </svg>
                        GitHub
                      </a>
                    )}
                    {project.demoUrl && (
                      <a
                        href={project.demoUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="project-link"
                      >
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
                          <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
                          <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
                        </svg>
                        演示
                      </a>
                    )}
                    <a href={project.href} className="project-link project-link-primary">
                      详情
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
                    </a>
                  </div>
                </div>
              ))}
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
                <path d="M20 7H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2Z" />
                <path d="M16 3v4" />
                <path d="M8 3v4" />
                <path d="M2 11h20" />
              </svg>
              <p className="empty-title">暂无项目</p>
              <p className="empty-desc">还没有添加任何项目，请在后台添加内容。</p>
            </div>
          )}

          {/* Empty State */}
          <div
            id="empty-state"
            className={`empty-state ${currentTag !== "all" && visibleProjects.length === 0 ? "" : "hidden"}`}
          >
            <p>该标签下暂无项目。</p>
          </div>
        </div>
      </section>
    </div>
  );
}
