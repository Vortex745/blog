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
import { Button } from "@blog/ui/ui/button";
import { Card, CardDescription, CardHeader, CardPanel, CardTitle } from "@blog/ui/ui/card";
import { Frame, FramePanel } from "@blog/ui/ui/frame";
import { Separator } from "@blog/ui/ui/separator";
import { ArrowLeftIcon } from "lucide-react";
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

  return (
    <>
      <ScrollProgress className="top-14 z-20" />
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:py-14">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <Breadcrumb>
            <BreadcrumbList>
              <BreadcrumbItem>
                <BreadcrumbLink render={<Link to="/" />}>首页</BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
              <BreadcrumbItem>
                <BreadcrumbLink render={<Link to="/articles" />}>文章</BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
              <BreadcrumbItem>
                <BreadcrumbPage>{detail.title}</BreadcrumbPage>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>

          <Button variant="ghost" size="sm" render={<Link to="/articles" />}>
            <ArrowLeftIcon />
            <span>返回文章列表</span>
          </Button>
        </div>

        {detail.cover && (
          <Frame className="mb-8">
            <FramePanel className="overflow-hidden p-0">
              <img
                src={detail.cover}
                alt={`${detail.title} 封面`}
                className="max-h-96 w-full object-cover"
              />
            </FramePanel>
          </Frame>
        )}

        <header className="mb-8 flex flex-col gap-4">
          {detail.tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {detail.tags.map((tag) => (
                <Badge
                  key={tag}
                  variant="secondary"
                  render={<Link to="/articles" search={{ tag }} />}
                >
                  {tag}
                </Badge>
              ))}
            </div>
          )}

          <h1 className="font-heading text-3xl font-bold tracking-tight text-foreground sm:text-4xl lg:text-5xl">
            {detail.title}
          </h1>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground text-sm">
            <time>{formatDateZh(detail.date)}</time>
            {detail.updatedAt && <span>更新于 {formatDateZh(detail.updatedAt)}</span>}
            <span>{detail.readingMinutes} 分钟阅读</span>
          </div>
        </header>

        <Separator className="mb-8" />

        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_16rem]">
          <Card className="min-w-0">
            <CardPanel className="p-6 sm:p-8">
              <article
                id="article-content"
                className="prose prose-coss max-w-none"
                dangerouslySetInnerHTML={{ __html: detail.html }}
              />
            </CardPanel>
          </Card>

          <aside className="lg:sticky lg:top-20 lg:self-start">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">目录</CardTitle>
              </CardHeader>
              <CardPanel className="pt-0">
                <nav aria-label="文章目录" className="flex flex-col gap-1.5 text-sm">
                  {detail.toc.length > 0 ? (
                    detail.toc.map((heading) => (
                      <a
                        key={heading.id}
                        href={`#${heading.id}`}
                        className={`text-muted-foreground transition-colors hover:text-foreground ${
                          heading.depth === 3 ? "pl-3 text-xs" : ""
                        }`}
                      >
                        {heading.text}
                      </a>
                    ))
                  ) : (
                    <a
                      href="#article-content"
                      className="text-muted-foreground transition-colors hover:text-foreground"
                    >
                      正文
                    </a>
                  )}
                </nav>
              </CardPanel>
            </Card>
          </aside>
        </div>

        <nav aria-label="上一篇和下一篇文章" className="mt-10 grid gap-4 md:grid-cols-2">
          {detail.prev ? (
            <Card
              render={<a href={detail.prev.href} />}
              className="transition-colors hover:border-ring/40 hover:bg-accent/25"
            >
              <CardHeader>
                <CardDescription>上一篇</CardDescription>
                <CardTitle className="text-base">{detail.prev.title}</CardTitle>
              </CardHeader>
            </Card>
          ) : (
            <Card className="opacity-60">
              <CardHeader>
                <CardDescription>上一篇</CardDescription>
                <CardTitle className="text-base text-muted-foreground">已经是最新文章</CardTitle>
              </CardHeader>
            </Card>
          )}

          {detail.next ? (
            <Card
              render={<a href={detail.next.href} />}
              className="text-right transition-colors hover:border-ring/40 hover:bg-accent/25"
            >
              <CardHeader>
                <CardDescription>下一篇</CardDescription>
                <CardTitle className="text-base">{detail.next.title}</CardTitle>
              </CardHeader>
            </Card>
          ) : (
            <Card className="text-right opacity-60">
              <CardHeader>
                <CardDescription>下一篇</CardDescription>
                <CardTitle className="text-base text-muted-foreground">已经是最后一篇</CardTitle>
              </CardHeader>
            </Card>
          )}
        </nav>
      </div>
    </>
  );
}
