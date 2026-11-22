import { createFileRoute } from "@tanstack/react-router";
import { getAboutPayload } from "../lib/server/data";
import { buildHead } from "../lib/seo";
import "../styles/pages/about.css";

export const Route = createFileRoute("/about")({
  head: () =>
    buildHead({
      title: "子衿的个人博客网站",
      description: "设计高于装饰。我相信剥离不必要的元素，揭示本质。",
    }),
  loader: () => getAboutPayload(),
  component: AboutPage,
});

function AboutPage() {
  const about = Route.useLoaderData();

  return (
    <div className="pg-about" style={{ display: "contents" }}>
      <section className="about-section">
        <div className="editorial-container">
          <div className="about-grid">
            {/* Profile */}
            <div className="about-profile" data-animate="fade-up">
              <div className="about-photo">
                <img src={about.avatar} alt="个人头像" className="photo-image" id="about-avatar" />
              </div>
              <div className="about-profile-meta">
                <h1 className="about-profile-name" id="about-profile-name">
                  {about.name}
                </h1>
                <p className="about-profile-role" id="about-profile-role">
                  {about.role}
                </p>
                <p className="about-profile-bio" id="about-profile-bio">
                  {about.bio}
                </p>
                <p className="about-profile-desc" id="about-profile-desc">
                  {about.description}
                </p>
              </div>
            </div>

            {/* Philosophy */}
            <div className="philosophy-card glass" data-animate="fade-up">
              <h2 className="card-title">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="card-icon"
                >
                  <path d="M12 5a3 3 0 1 0-5.997.125 4 4 0 0 0-2.526 5.77 4 4 0 0 0 .556 6.588A4 4 0 1 0 12 18Z" />
                  <path d="M9 13a4.5 4.5 0 0 0 3-4" />
                  <path d="M6.003 5.125A3 3 0 0 0 6.401 6.5" />
                  <path d="M3.477 10.896a4 4 0 0 1 .585-.396" />
                  <path d="M6 18a4 4 0 0 1-1.967-.516" />
                  <path d="M12 13h4" />
                  <path d="M12 18h6a2 2 0 0 1 2 2v1" />
                  <path d="M12 8h8" />
                  <path d="M16 8V5a2 2 0 0 1 2-2" />
                  <circle cx="16" cy="13" r=".5" />
                  <circle cx="18" cy="3" r=".5" />
                  <circle cx="20" cy="21" r=".5" />
                  <circle cx="20" cy="8" r=".5" />
                </svg>
                理念
              </h2>
              <div
                className="philosophy-body prose prose-apple max-w-none"
                id="about-philosophy"
                dangerouslySetInnerHTML={{ __html: about.philosophyHtml }}
              />
            </div>

            {/* Skills */}
            <div className="skills-section" data-animate="fade-up">
              <h3 className="skills-label" data-animate="fade-up">
                核心能力
              </h3>
              <div className="skills-list" data-animate="stagger" id="about-skills">
                {about.skills?.map((skill) => (
                  <span key={skill} className="skill-tag">
                    {skill}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
