import { Link } from "@tanstack/react-router";
import { buildProjectLinks, type ProjectLinkItem } from "@blog/core/domain-types";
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
import { PageTransitionShared } from "@blog/ui/motion/page-transition";
import { ProjectLinks } from "./ProjectLinks";

export type ArticleDetailViewData = {
  title: string;
  cover: string;
  tags: string[];
  date: string;
  updatedAt?: string;
  readingMinutes: number;
  html: string;
  toc: Array<{ depth: number; id: string; text: string }>;
};

export type ProjectDetailViewData = {
  title: string;
  cover: string;
  tags: string[];
  date: string;
  updatedAt?: string;
  url: string;
  githubUrl?: string;
  links?: ProjectLinkItem[];
  html: string;
};

function formatDateZh(dateIso: string) {
  const parsed = new Date(dateIso);
  const valid = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  return valid.toLocaleDateString("zh-CN");
}

export function ArticleDetailView({
  detail,
  preview = false,
  transitionKey,
}: {
  detail: ArticleDetailViewData;
  preview?: boolean;
  transitionKey?: string;
}) {
  const hasToc = detail.toc.length > 0;
  const showCover = Boolean(detail.cover?.trim()) && !detail.cover.includes("placeholder");

  return (
    <PageTransitionShared
      name={transitionKey}
      render={
        <Card>
          <CardPanel className="flex flex-col gap-6 p-5 sm:p-8">
            <Breadcrumb>
              <BreadcrumbList>
                <BreadcrumbItem>
                  {preview ? (
                    <span>首页</span>
                  ) : (
                    <BreadcrumbLink render={<Link to="/" />}>首页</BreadcrumbLink>
                  )}
                </BreadcrumbItem>
                <BreadcrumbSeparator />
                <BreadcrumbItem>
                  <BreadcrumbPage>{detail.title}</BreadcrumbPage>
                </BreadcrumbItem>
              </BreadcrumbList>
            </Breadcrumb>

            {showCover && (
              <PageTransitionShared
                name={transitionKey}
                variant="cover"
                render={
                  <div className="overflow-hidden rounded-xl bg-muted/40">
                    <img
                      src={detail.cover}
                      alt={`${detail.title} 封面`}
                      className="max-h-96 w-full object-cover"
                    />
                  </div>
                }
              />
            )}

            <header className="flex flex-col gap-3.5">
              {detail.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {detail.tags.map((tag) =>
                    preview ? (
                      <Badge key={tag} variant="secondary">
                        {tag}
                      </Badge>
                    ) : (
                      <Badge
                        key={tag}
                        variant="secondary"
                        render={<Link to="/" search={{ tag }} />}
                      >
                        {tag}
                      </Badge>
                    ),
                  )}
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
              id={preview ? undefined : "article-content"}
              className="prose prose-coss max-w-none"
              dangerouslySetInnerHTML={{ __html: detail.html }}
            />
          </CardPanel>
        </Card>
      }
    />
  );
}

export function ProjectDetailView({
  detail,
  preview = false,
  transitionKey,
}: {
  detail: ProjectDetailViewData;
  preview?: boolean;
  transitionKey?: string;
}) {
  const showCover = Boolean(detail.cover?.trim()) && !detail.cover.includes("placeholder");
  const projectLinks =
    detail.links ?? buildProjectLinks({ githubUrl: detail.githubUrl, url: detail.url });

  return (
    <PageTransitionShared
      name={transitionKey}
      render={
        <Card>
          <CardPanel className="flex flex-col gap-6 p-5 sm:p-8">
            <Breadcrumb>
              <BreadcrumbList>
                <BreadcrumbItem>
                  {preview ? (
                    <span>首页</span>
                  ) : (
                    <BreadcrumbLink render={<Link to="/" />}>首页</BreadcrumbLink>
                  )}
                </BreadcrumbItem>
                <BreadcrumbSeparator />
                <BreadcrumbItem>
                  <BreadcrumbPage>{detail.title || "未命名项目"}</BreadcrumbPage>
                </BreadcrumbItem>
              </BreadcrumbList>
            </Breadcrumb>

            {showCover && (
              <PageTransitionShared
                name={transitionKey}
                variant="cover"
                render={
                  <div className="overflow-hidden rounded-xl bg-muted/40">
                    <img
                      src={detail.cover}
                      alt={`${detail.title || "项目"} 封面`}
                      className="max-h-96 w-full object-cover"
                    />
                  </div>
                }
              />
            )}

            <header className="flex flex-col gap-4">
              <h1 className="relative pl-4 font-heading text-2xl font-semibold tracking-tight text-foreground sm:text-3xl lg:text-4xl before:absolute before:top-1.5 before:bottom-1.5 before:left-0 before:w-1 before:rounded-full before:bg-[var(--public-accent)]">
                {detail.title || "未命名项目"}
              </h1>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-muted-foreground text-sm md:flex-nowrap">
                <time className="shrink-0 whitespace-nowrap tabular-nums">
                  {formatDateZh(detail.date)}
                </time>
                {detail.tags.length > 0 && (
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5 md:flex-nowrap">
                    {detail.tags.map((tag) => (
                      <Badge key={tag} variant="secondary">
                        {tag}
                      </Badge>
                    ))}
                  </div>
                )}
                <ProjectLinks
                  links={projectLinks}
                  maxWidthClassName="max-w-[5rem]"
                  textClassName="text-xs"
                />
              </div>
            </header>

            <article
              className="prose prose-coss max-w-none"
              dangerouslySetInnerHTML={{ __html: detail.html }}
            />
          </CardPanel>
        </Card>
      }
    />
  );
}
