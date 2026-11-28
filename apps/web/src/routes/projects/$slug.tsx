import { Link, createFileRoute, notFound } from "@tanstack/react-router";
import { Badge } from "@blog/ui/ui/badge";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@blog/ui/ui/breadcrumb";
import { Button } from "@blog/ui/ui/button";
import { Card, CardPanel } from "@blog/ui/ui/card";
import { ExternalLinkIcon } from "@blog/ui/icons";
import { buildHead } from "../../lib/seo";
import { getProjectDetail, type ProjectDetailPayload } from "../../lib/server/data";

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
  const showCover = Boolean(detail.cover?.trim()) && !detail.cover.includes("placeholder");

  return (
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
                <BreadcrumbPage>{detail.title || "未命名项目"}</BreadcrumbPage>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>

          {showCover && (
            <div className="overflow-hidden rounded-xl bg-muted/40">
              <img
                src={detail.cover}
                alt={`${detail.title || "项目"} 封面`}
                className="max-h-96 w-full object-cover"
              />
            </div>
          )}

          <header className="flex flex-col gap-3.5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <h1 className="relative pl-4 font-heading text-2xl font-semibold tracking-tight text-foreground sm:text-3xl lg:text-4xl before:absolute before:top-1.5 before:bottom-1.5 before:left-0 before:w-1 before:rounded-full before:bg-[var(--public-accent)]">
                {detail.title || "未命名项目"}
              </h1>

              {detail.url && (
                <Button
                  className="rounded-full before:rounded-full"
                  render={<a href={detail.url} target="_blank" rel="noreferrer" />}
                >
                  <span>访问项目</span>
                  <ExternalLinkIcon />
                </Button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <time className="text-muted-foreground text-sm tabular-nums">
                {formatDateZh(detail.date)}
              </time>
              {detail.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {detail.tags.map((tag) => (
                    <Badge key={tag} variant="secondary">
                      {tag}
                    </Badge>
                  ))}
                </div>
              )}
            </div>
          </header>

          <article
            className="prose prose-coss max-w-none"
            dangerouslySetInnerHTML={{ __html: detail.html }}
          />
        </CardPanel>
      </Card>

      {detail.related.length > 0 && (
        <Card>
          <CardPanel className="flex flex-col gap-4 p-5 sm:p-6">
            <h2 className="relative pl-3 font-heading text-base font-semibold tracking-tight text-foreground before:absolute before:top-1/2 before:left-0 before:h-4 before:w-1 before:-translate-y-1/2 before:rounded-full before:bg-[var(--public-accent)]">
              相关项目
            </h2>
            <div className="divide-y divide-border">
              {detail.related.map((item) => (
                <Link
                  key={item.href}
                  to={item.href}
                  className="group flex flex-col gap-1 py-3.5 transition-colors first:pt-1 last:pb-1"
                >
                  <span className="font-medium text-base text-foreground group-hover:text-muted-foreground">
                    {item.title}
                  </span>
                  {item.description && (
                    <span className="line-clamp-2 text-muted-foreground text-sm">
                      {item.description}
                    </span>
                  )}
                </Link>
              ))}
            </div>
          </CardPanel>
        </Card>
      )}
    </div>
  );
}
