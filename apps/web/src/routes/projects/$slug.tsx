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
import { Card, CardDescription, CardHeader, CardPanel, CardTitle } from "@blog/ui/ui/card";
import { Frame, FramePanel } from "@blog/ui/ui/frame";
import { Separator } from "@blog/ui/ui/separator";
import { ArrowLeftIcon, ExternalLinkIcon } from "lucide-react";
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

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:py-14">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <Breadcrumb>
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbLink render={<Link to="/" />}>首页</BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbLink render={<Link to="/projects" />}>项目</BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>{detail.title || "未命名项目"}</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>

        <Button variant="ghost" size="sm" render={<Link to="/projects" />}>
          <ArrowLeftIcon />
          <span>返回项目列表</span>
        </Button>
      </div>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="flex min-w-0 flex-col gap-6">
          {detail.cover && (
            <Frame>
              <FramePanel className="overflow-hidden p-0">
                <img
                  src={detail.cover}
                  alt={`${detail.title || "项目"} 封面`}
                  className="max-h-96 w-full object-cover"
                />
              </FramePanel>
            </Frame>
          )}

          <header className="flex flex-col gap-4">
            <h1 className="font-heading text-3xl font-bold tracking-tight text-foreground sm:text-4xl lg:text-5xl">
              {detail.title || "未命名项目"}
            </h1>

            <div className="flex flex-wrap gap-1.5">
              {detail.tags.map((tag) => (
                <Badge key={tag} variant="secondary">
                  {tag}
                </Badge>
              ))}
            </div>

            <div className="flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground text-sm">
              <time>{formatDateZh(detail.date)}</time>
              <span>{detail.tags.length} 个标签</span>
            </div>
          </header>

          <Separator />

          <Card>
            <CardPanel className="p-6 sm:p-8">
              <article
                className="prose prose-coss max-w-none"
                dangerouslySetInnerHTML={{ __html: detail.html }}
              />
            </CardPanel>
          </Card>
        </div>

        <aside className="flex flex-col gap-4">
          {detail.url && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">项目操作</CardTitle>
              </CardHeader>
              <CardPanel>
                <Button
                  className="w-full"
                  render={<a href={detail.url} target="_blank" rel="noreferrer" />}
                >
                  <span>访问项目</span>
                  <ExternalLinkIcon />
                </Button>
              </CardPanel>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="text-base">技术栈</CardTitle>
            </CardHeader>
            <CardPanel className="flex flex-wrap gap-1.5">
              {detail.tags.map((tag) => (
                <Badge key={tag} variant="secondary">
                  {tag}
                </Badge>
              ))}
            </CardPanel>
          </Card>
        </aside>
      </div>

      {detail.related.length > 0 && (
        <section className="mt-12 flex flex-col gap-4">
          <h2 className="font-heading text-xl font-semibold tracking-tight text-foreground">
            相关项目
          </h2>
          <div className="grid gap-4 md:grid-cols-2">
            {detail.related.map((item) => (
              <Card
                key={item.href}
                render={<a href={item.href} />}
                className="transition-colors hover:border-ring/40 hover:bg-accent/25"
              >
                <CardHeader>
                  <CardTitle className="text-base">{item.title}</CardTitle>
                  <CardDescription className="line-clamp-2">{item.description}</CardDescription>
                </CardHeader>
              </Card>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
