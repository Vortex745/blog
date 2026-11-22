import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import { HeroOpening } from "@blog/ui";
import { stripMarkdown } from "@blog/core/markdown";
import { COVER_IMAGE_PLACEHOLDER } from "@blog/core/placeholder-images";
import { getHomePayload } from "../lib/server/data";
import { buildHead } from "../lib/seo";
import "../styles/pages/home.css";

export const Route = createFileRoute("/")({
  head: () => buildHead({ title: "子衿的个人博客网站", description: "子衿的个人博客网站" }),
  loader: () => getHomePayload(),
  component: HomePage,
});

function formatDate(dateIso: string) {
  return new Date(dateIso).toLocaleDateString("zh-CN", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

const SWAP_QUOTES = [
  { text: "代码是思想的外壳，产品是价值观的投射。", author: "" },
  { text: "Stay hungry, stay foolish.", author: "Steve Jobs" },
  { text: "好的设计让使用者感觉不到设计的存在.", author: "Dieter Rams" },
  { text: "Talk is cheap. Show me the code.", author: "Linus Torvalds" },
];

function HomePage() {
  const { profile, home, articles, projects, quote } = Route.useLoaderData();

  useEffect(() => {
    const textEl = document.getElementById("quote-text");
    const authorEl = document.getElementById("quote-author");

    if (!textEl || !authorEl) return;

    const dur =
      Number.parseFloat(
        getComputedStyle(document.documentElement).getPropertyValue("--text-swap-dur"),
      ) || 200;

    // Initial reveal on load
    const revealTimer = setTimeout(() => {
      textEl.classList.remove("is-enter-start");
      authorEl.classList.remove("is-enter-start");
    }, 50);

    function swapText(el: HTMLElement, next: string) {
      if (!el || el.textContent === next) return;
      el.classList.add("is-exit");
      setTimeout(() => {
        el.textContent = next;
        el.classList.remove("is-exit");
        el.classList.add("is-enter-start");
        void el.offsetHeight; // force reflow
        el.classList.remove("is-enter-start");
      }, dur);
    }

    const interval = setInterval(() => {
      const nextQuote = SWAP_QUOTES[Math.floor(Math.random() * SWAP_QUOTES.length)];
      swapText(textEl, nextQuote.text);
      swapText(authorEl, nextQuote.author);
    }, 5000);

    return () => {
      clearTimeout(revealTimer);
      clearInterval(interval);
    };
  }, []);

  const coverPlaceholder = COVER_IMAGE_PLACEHOLDER;

  return (
    <div className="pg-home" style={{ display: "contents" }}>
      <HeroOpening title="子衿的个人博客网站" />

      {/* Hero Section */}
      <section className="hero-section" data-animate="hero">
        <div className="editorial-container">
          <div className="hero-grid">
            <div className="hero-content">
              <h1 className="hero-title" data-animate="hero-item">
                {home.heroTitle || "每一次提交都是向前一步。"}
              </h1>
              <p className="hero-desc" data-animate="hero-item">
                {home.heroLead || profile.bio}
              </p>
              <div className="hero-actions" data-animate="hero-item">
                <a href="/projects" className="hero-btn hero-btn-primary">
                  浏览项目
                  <svg
                    width="16"
                    height="16"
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
                <a href="/articles" className="hero-btn hero-btn-secondary">
                  阅读文章
                </a>
              </div>
              <a href="/about" className="profile-card glass" data-animate="hero-item">
                <img src={profile.avatar} alt={profile.name} className="profile-avatar" />
                <div className="profile-info">
                  <span className="profile-name">{profile.name}</span>
                  <span className="profile-role">{profile.role}</span>
                </div>
              </a>
            </div>
            <div className="hero-quote-card glass" data-animate="hero-item">
              <svg
                className="quote-icon"
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
              >
                <path d="M3 21c3 0 7-1 7-8V5c0-1.25-.756-2.017-2-2H4c-1.25 0-2 .75-2 1.972V11c0 1.25.75 2 2 2 1 0 1 0 1 1v1c0 1-1 2-2 2s-1 .008-1 1.031V21" />
                <path d="M15 21c3 0 7-1 7-8V5c0-1.25-.757-2.017-2-2h-4c-1.25 0-2 .75-2 1.972V11c0 1.25.75 2 2 2 1 0 1 0 1 1v1c0 1-1 2-2 2s-1 .008-1 1.031V21" />
              </svg>
              <p className="text-lg text-gray-800 font-medium quote-text min-h-[56px] flex items-center">
                <span className="t-text-swap is-enter-start" id="quote-text">
                  {quote.text}
                </span>
              </p>
              <p className="text-sm text-gray-500 mt-2 quote-author min-h-[20px]">
                <span className="t-text-swap is-enter-start" id="quote-author">
                  {quote.author}
                </span>
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Latest Articles */}
      <section className="content-section">
        <div className="editorial-container">
          <div className="section-header-row" data-animate="fade-up">
            <div>
              <h2 className="section-title">最新文章</h2>
              <p className="section-subtitle">技术、设计与生活的思考</p>
            </div>
            <a href="/articles" className="section-link">
              查看全部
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

          {articles.length > 0 ? (
            <div className="articles-dense-grid" data-animate="stagger">
              {articles.map((article, idx) => (
                <a
                  key={article.href}
                  href={article.href}
                  className={`article-card glass ${idx === 0 ? "article-card-featured" : ""}`}
                >
                  <div className="front-cover front-cover--card">
                    <img
                      src={article.coverImage || coverPlaceholder}
                      alt={article.coverImage ? `${article.title} 封面` : ""}
                      loading="lazy"
                    />
                  </div>
                  <div className="article-card-meta">
                    <span className="article-date">{formatDate(article.date)}</span>
                    <div className="article-tags-row">
                      {article.tags.slice(0, 3).map((tag) => (
                        <span key={tag} className="article-tag">
                          {tag}
                        </span>
                      ))}
                    </div>
                  </div>
                  <h3 className="article-card-title">{article.title}</h3>
                  <p className="article-card-desc">{stripMarkdown(article.description)}</p>
                  {idx === 0 && (
                    <span className="article-read-more">
                      阅读全文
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
                  )}
                </a>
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
        </div>
      </section>

      {/* Projects Section */}
      <section
        className="content-section section-alt home-final-section"
        style={{ padding: "32px 0 clamp(104px, 10vw, 156px)" }}
      >
        <div className="editorial-container">
          <div className="section-header-row" data-animate="fade-up">
            <div>
              <h2 className="section-title">精选项目</h2>
              <p className="section-subtitle">开源作品与个人实践</p>
            </div>
            <a href="/projects" className="section-link">
              查看全部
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

          {projects.length > 0 ? (
            <div className="projects-dense-grid" data-animate="stagger">
              {projects.map((project) => (
                <a key={project.href} href={project.href} className="project-dense-card">
                  <div className="front-cover front-cover--card">
                    <img
                      src={project.coverImage || coverPlaceholder}
                      alt={project.coverImage ? `${project.title} 封面` : ""}
                      loading="lazy"
                    />
                  </div>
                  <div className="project-dense-top">
                    <div className="project-dense-tags">
                      {project.tags.slice(0, 2).map((tag) => (
                        <span key={tag} className="project-dense-tag">
                          {tag}
                        </span>
                      ))}
                    </div>
                    <span className="project-dense-date">{formatDate(project.date)}</span>
                  </div>
                  <h3 className="project-dense-title">{project.title}</h3>
                  <p className="project-dense-desc">{stripMarkdown(project.description)}</p>
                  <div className="project-dense-links">
                    {project.githubUrl && (
                      <span className="project-dense-link">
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
                      </span>
                    )}
                    {project.demoUrl && (
                      <span className="project-dense-link">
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
                      </span>
                    )}
                  </div>
                </a>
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
        </div>
      </section>
    </div>
  );
}
