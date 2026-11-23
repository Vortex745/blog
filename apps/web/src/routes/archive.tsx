import { createFileRoute } from "@tanstack/react-router";
import { Badge } from "@blog/ui/ui/badge";
import { Card, CardHeader, CardPanel, CardTitle } from "@blog/ui/ui/card";
import { Separator } from "@blog/ui/ui/separator";
import { ArrowRightIcon } from "lucide-react";
import { buildHead } from "../lib/seo";
import { getArchivePayload } from "../lib/server/data";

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
    <div className="mx-auto flex max-w-5xl flex-col gap-10 px-4 py-10 sm:px-6 lg:py-14">
      <header className="flex flex-col gap-3">
        <h1 className="font-heading text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
          归档
        </h1>
        <p className="text-muted-foreground text-base" data-archive-summary>
          所有内容的完整记录。截至目前，共收录 {totalCount} 条内容，包括 {articleCount} 篇文章和{" "}
          {projectCount} 个项目。
        </p>
      </header>

      {/* Stats */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle
              className="font-heading text-3xl font-bold tabular-nums"
              data-archive-stat="articles"
            >
              {articleCount}
            </CardTitle>
          </CardHeader>
          <CardPanel className="pt-0 text-muted-foreground text-sm">文章</CardPanel>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle
              className="font-heading text-3xl font-bold tabular-nums"
              data-archive-stat="projects"
            >
              {projectCount}
            </CardTitle>
          </CardHeader>
          <CardPanel className="pt-0 text-muted-foreground text-sm">项目</CardPanel>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle
              className="font-heading text-3xl font-bold tabular-nums"
              data-archive-stat="years"
            >
              {archiveYearCount}
            </CardTitle>
          </CardHeader>
          <CardPanel className="pt-0 text-muted-foreground text-sm">年份跨度</CardPanel>
        </Card>
      </div>

      <Separator />

      {/* Articles Archive */}
      <section className="flex flex-col gap-6" data-archive-section="articles">
        <h2 className="font-heading text-2xl font-semibold tracking-tight text-foreground">文章</h2>
        {articleGroups.length === 0 ? (
          <p className="text-muted-foreground text-sm">暂无文章</p>
        ) : (
          <div className="flex flex-col gap-6" data-archive-list="articles">
            {articleGroups.map((group) => (
              <div key={group.year} className="flex flex-col gap-3" data-archive-year={group.year}>
                <div className="flex items-center gap-2.5">
                  <span className="font-heading text-lg font-semibold text-foreground">
                    {group.year}
                  </span>
                  <Badge variant="secondary" data-archive-year-count>
                    {group.items.length} 篇
                  </Badge>
                </div>

                <div className="flex flex-col gap-2">
                  {group.items.map((article) => (
                    <Card
                      key={article.href}
                      render={<a href={article.href} />}
                      className="group transition-colors hover:border-ring/40 hover:bg-accent/25"
                    >
                      <CardPanel className="flex items-center justify-between gap-4 px-4 py-3">
                        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
                          <span className="shrink-0 font-mono text-muted-foreground text-xs tabular-nums">
                            {formatDate(article.date)}
                          </span>
                          <span className="truncate font-medium text-sm text-foreground group-hover:text-primary">
                            {article.title}
                          </span>
                        </div>
                        <ArrowRightIcon className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
                      </CardPanel>
                    </Card>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <Separator />

      {/* Projects Archive */}
      <section className="flex flex-col gap-6 pb-8" data-archive-section="projects">
        <h2 className="font-heading text-2xl font-semibold tracking-tight text-foreground">项目</h2>
        {projectGroups.length === 0 ? (
          <p className="text-muted-foreground text-sm">暂无项目</p>
        ) : (
          <div className="flex flex-col gap-6" data-archive-list="projects">
            {projectGroups.map((group) => (
              <div key={group.year} className="flex flex-col gap-3" data-archive-year={group.year}>
                <div className="flex items-center gap-2.5">
                  <span className="font-heading text-lg font-semibold text-foreground">
                    {group.year}
                  </span>
                  <Badge variant="secondary" data-archive-year-count>
                    {group.items.length} 个
                  </Badge>
                </div>

                <div className="flex flex-col gap-2">
                  {group.items.map((project) => (
                    <Card
                      key={project.href}
                      render={<a href={project.href} />}
                      className="group transition-colors hover:border-ring/40 hover:bg-accent/25"
                    >
                      <CardPanel className="flex items-center justify-between gap-4 px-4 py-3">
                        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
                          <span className="shrink-0 font-mono text-muted-foreground text-xs tabular-nums">
                            {formatDate(project.date)}
                          </span>
                          <span className="truncate font-medium text-sm text-foreground group-hover:text-primary">
                            {project.title}
                          </span>
                        </div>
                        <ArrowRightIcon className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
                      </CardPanel>
                    </Card>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
