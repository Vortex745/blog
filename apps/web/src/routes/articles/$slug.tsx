import { Link, createFileRoute, notFound } from "@tanstack/react-router";
import { ScrollProgress } from "@blog/ui/motion/scroll-progress";
import { Badge } from "@blog/ui/ui/badge";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@blog/ui/ui/breadcrumb";
import { Card, CardPanel } from "@blog/ui/ui/card";
import { buildHead } from "../../lib/seo";
import { getArticleDetail, type ArticleDetailPayload } from "../../lib/server/data";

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
  const detail = Route.useLoaderData() as ArticleDetailPayload;
  const hasToc = detail.toc.length > 0;
  const showCover = Boolean(detail.cover?.trim()) && !detail.cover.includes("placeholder");

  return (
    <>
      <ScrollProgress className="top-0 z-40" />
      <div className="flex flex-col gap-4">
        <Card>
          <CardPanel className="flex flex-col gap-6 p-5 sm:p-8">
            <Breadcrumb>
              <BreadcrumbList>
                <BreadcrumbItem>
                  <BreadcrumbLink render={<Link to="/" />}>首页</BreadcrumbLink>
                </BreadcrumbItem>
                <BreadcrumbSeparator />
                <BreadcrumbItem>
                  <BreadcrumbPage>{detail.title}</BreadcrumbPage>
                </BreadcrumbItem>
              </BreadcrumbList>
            </Breadcrumb>

            {showCover && (
              <div className="overflow-hidden rounded-xl bg-muted/40">
                <img
                  src={detail.cover}
                  alt={`${detail.title} 封面`}
                  className="max-h-96 w-full object-cover"
                />
              </div>
            )}

            <header className="flex flex-col gap-3.5">
              {detail.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {detail.tags.map((tag) => (
                    <Badge key={tag} variant="secondary" render={<Link to="/" search={{ tag }} />}>
                      {tag}
                    </Badge>
                  ))}
                </div>
              )}

              <h1 className="relative pl-4 font-heading text-2xl font-semibold tracking-tight text-foreground sm:text-3xl lg:text-4xl before:absolute before:top-1.5 before:bottom-1.5 before:left-0 before:w-1 before:rounded-full before:bg-[var(--public-accent)]">
                {detail.title}
              </h1>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground text-sm">
                <time>{formatDateZh(detail.date)}</time>
                {detail.updatedAt && <span>更新于 {formatDateZh(detail.updatedAt)}</span>}
                <span>{detail.readingMinutes} 分钟阅读</span>
              </div>
            </header>

            {hasToc && (
              <details className="rounded-xl border border-border bg-secondary/40 px-4 py-3 text-sm">
                <summary className="cursor-pointer font-medium text-foreground select-none">
                  文章目录（{detail.toc.length}）
                </summary>
                <nav
                  aria-label="文章目录"
                  className="mt-3 flex flex-col gap-1.5 border-t border-border pt-3"
                >
                  {detail.toc.map((heading) => (
                    <a
                      key={heading.id}
                      href={`#${heading.id}`}
                      className={`text-muted-foreground transition-colors hover:text-foreground ${
                        heading.depth === 3 ? "pl-4 text-xs" : ""
                      }`}
                    >
                      {heading.text}
                    </a>
                  ))}
                </nav>
              </details>
            )}

            <article
              id="article-content"
              className="prose prose-coss max-w-none"
              dangerouslySetInnerHTML={{ __html: detail.html }}
            />
          </CardPanel>
        </Card>

        {(detail.prev || detail.next) && (
          <nav aria-label="上一篇和下一篇文章" className="grid gap-4 sm:grid-cols-2">
            {detail.prev ? (
              <Card
                render={<Link to={detail.prev.href} />}
                className="group transition-colors hover:border-ring/40 hover:bg-accent/25"
              >
                <CardPanel className="flex flex-col gap-1 p-4 sm:p-5">
                  <span className="text-muted-foreground text-xs">上一篇</span>
                  <span className="truncate font-medium text-sm text-foreground group-hover:text-muted-foreground">
                    {detail.prev.title}
                  </span>
                </CardPanel>
              </Card>
            ) : (
              <div className="hidden sm:block" />
            )}

            {detail.next && (
              <Card
                render={<Link to={detail.next.href} />}
                className="group transition-colors hover:border-ring/40 hover:bg-accent/25 sm:text-right"
              >
                <CardPanel className="flex flex-col gap-1 p-4 sm:items-end sm:p-5">
                  <span className="text-muted-foreground text-xs">下一篇</span>
                  <span className="truncate font-medium text-sm text-foreground group-hover:text-muted-foreground">
                    {detail.next.title}
                  </span>
                </CardPanel>
              </Card>
            )}
          </nav>
        )}
      </div>
    </>
  );
}
