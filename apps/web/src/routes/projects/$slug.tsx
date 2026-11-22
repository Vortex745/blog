import { createFileRoute, notFound } from "@tanstack/react-router";
import { getProjectDetail, type ProjectDetailPayload } from "../../lib/server/data";
import { buildHead } from "../../lib/seo";

export const Route = createFileRoute("/projects/$slug")({
  head: ({ match }) => {
    const detail = (match.loaderData ?? null) as ProjectDetailPayload | null | undefined;
    return buildHead({
      title: "子衿的个人博客网站",
      description: detail?.description ?? "后台本地项目详情",
      image: detail?.cover || undefined,
    });
  },
  loader: async ({ params }) => {
    const detail = await getProjectDetail({ data: params.slug });
    if (!detail) throw notFound();
    return detail;
  },
  component: ProjectDetailPage,
});

function formatDateZh(dateIso: string) {
  return new Date(dateIso).toLocaleDateString("zh-CN");
}

function ProjectDetailPage() {
  const detail = Route.useLoaderData() as ProjectDetailPayload;

  return (
    <section className="section-light min-h-[100dvh] px-5 py-16 md:py-24">
      <div className="mx-auto max-w-[1120px]">
        <a
          href="/projects"
          className="link-text mb-8 inline-block text-[var(--color-link-blue)] no-underline hover:underline"
        >
          ← 返回项目列表
        </a>

        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div>
            {detail.cover && (
              <div
                className="mb-10 overflow-hidden rounded-[30px] border border-black/[0.08] bg-[var(--card)]"
                data-animate="fade-up"
              >
                <div className="flex gap-2 border-b border-black/[0.06] px-[18px] py-[14px]">
                  <span className="h-2.5 w-2.5 rounded-full bg-black/20" />
                  <span className="h-2.5 w-2.5 rounded-full bg-black/20" />
                  <span className="h-2.5 w-2.5 rounded-full bg-black/20" />
                </div>
                <div className="front-cover front-cover--project-hero">
                  <img src={detail.cover} alt={`${detail.title || "项目"} 封面`} />
                </div>
              </div>
            )}

            <header className="mb-12 max-w-3xl" data-animate="hero">
              <h1 className="display-hero text-[var(--color-near-black)]" data-animate="hero-item">
                {detail.title || "未命名项目"}
              </h1>
              <div className="mb-5 mt-4 flex flex-wrap gap-2" data-animate="hero-item">
                {detail.tags.map((tag) => (
                  <span key={tag} className="apple-badge">
                    {tag}
                  </span>
                ))}
              </div>
              <div
                className="caption-text mt-5 flex flex-wrap gap-x-4 gap-y-2 text-[var(--color-text-secondary)]"
                data-animate="hero-item"
              >
                <time>{formatDateZh(detail.date)}</time>
                <span>{detail.tags.length} 个标签</span>
              </div>
            </header>

            <article
              className="prose prose-apple max-w-none rounded-[28px] bg-[var(--card)] p-6 md:p-10"
              data-animate="fade-up"
              dangerouslySetInnerHTML={{ __html: detail.html }}
            />
          </div>

          <aside className="space-y-5" data-animate="fade-up">
            <div className="apple-card">
              <h2 className="card-title text-[var(--color-near-black)]">项目操作</h2>
              <div className="mt-6 flex flex-col gap-3">
                {detail.url && (
                  <a href={detail.url} className="btn-primary" target="_blank" rel="noreferrer">
                    访问项目
                  </a>
                )}
              </div>
            </div>

            <div className="apple-card">
              <h2 className="card-title text-[var(--color-near-black)]">技术栈</h2>
              <div className="mt-5 flex flex-wrap gap-2">
                {detail.tags.map((tag) => (
                  <span key={tag} className="apple-badge">
                    {tag}
                  </span>
                ))}
              </div>
            </div>
          </aside>
        </div>

        {detail.related.length > 0 && (
          <section className="mt-14" data-animate="fade-up">
            <h2 className="section-heading mb-6 text-[var(--color-near-black)]">相关项目</h2>
            <div className="grid gap-5 md:grid-cols-2" data-animate="stagger">
              {detail.related.map((item) => (
                <a key={item.href} href={item.href} className="apple-card no-underline">
                  <h3 className="card-title text-[var(--color-near-black)]">{item.title}</h3>
                  <p className="caption-text mt-3 text-[var(--color-text-secondary)]">
                    {item.description}
                  </p>
                </a>
              ))}
            </div>
          </section>
        )}
      </div>
    </section>
  );
}
