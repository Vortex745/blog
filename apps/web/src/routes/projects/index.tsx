import { Link, createFileRoute } from "@tanstack/react-router";
import { stripMarkdown } from "@blog/core/markdown";
import { COVER_IMAGE_PLACEHOLDER } from "@blog/core/placeholder-images";
import { MotionPill, MotionPillGroup } from "@blog/ui/motion/layout-pill";
import { Badge } from "@blog/ui/ui/badge";
import { Button } from "@blog/ui/ui/button";
import { Card, CardFooter, CardPanel } from "@blog/ui/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@blog/ui/ui/empty";
import { Separator } from "@blog/ui/ui/separator";
import { ArrowRightIcon, ExternalLinkIcon, FolderKanbanIcon, GitBranchIcon } from "lucide-react";
import { motion } from "motion/react";
import { useState } from "react";
import { buildHead } from "../../lib/seo";
import { getProjectsPayload } from "../../lib/server/data";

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
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:py-14">
      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline">{projects.length} 个项目</Badge>
          <Badge variant="outline">{allTags.length} 个技术标签</Badge>
        </div>
        <h1 className="font-heading text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
          项目
        </h1>
        <p className="text-muted-foreground text-base">开源作品与个人实践</p>
      </header>

      <Separator className="my-6" />

      {allTags.length > 0 && (
        <MotionPillGroup>
          <motion.div
            id="tag-filters"
            layoutRoot
            className="mb-8 flex flex-wrap items-center gap-2"
          >
            {[
              { key: "__all__", value: "all", label: "全部" },
              ...allTags.map((tag) => ({ key: `tag-${tag}`, value: tag, label: tag })),
            ].map(({ key, value, label }) => {
              const isSelected = currentTag === value;
              return (
                <Button
                  key={key}
                  type="button"
                  variant={isSelected ? "ghost" : "outline"}
                  size="sm"
                  data-tag={value}
                  className={
                    isSelected
                      ? "relative isolate border-primary bg-transparent text-primary-foreground hover:bg-transparent hover:text-primary-foreground"
                      : "relative isolate"
                  }
                  onClick={() => setCurrentTag(value)}
                >
                  {isSelected && <MotionPill className="rounded-lg bg-primary" />}
                  <span className="relative z-10">{label}</span>
                </Button>
              );
            })}
          </motion.div>
        </MotionPillGroup>
      )}

      {projects.length === 0 ? (
        <Empty>
          <EmptyMedia variant="icon">
            <FolderKanbanIcon />
          </EmptyMedia>
          <EmptyHeader>
            <EmptyTitle>暂无项目</EmptyTitle>
            <EmptyDescription>还没有添加任何项目，请在后台添加内容。</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : visibleProjects.length === 0 ? (
        <Empty id="empty-state">
          <EmptyMedia variant="icon">
            <FolderKanbanIcon />
          </EmptyMedia>
          <EmptyHeader>
            <EmptyTitle>该标签下暂无项目</EmptyTitle>
            <EmptyDescription>尝试切换到其他标签继续浏览。</EmptyDescription>
          </EmptyHeader>
          <Button variant="outline" size="sm" onClick={() => setCurrentTag("all")}>
            查看全部项目
          </Button>
        </Empty>
      ) : (
        <div id="projects-list" className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {visibleProjects.map((project, idx) => (
            <Card key={project.href} className="group flex flex-col overflow-hidden">
              <Link to={project.href} className="flex flex-1 flex-col">
                <div className="aspect-[16/10] w-full overflow-hidden border-b bg-muted/40">
                  <img
                    src={project.coverImage || coverPlaceholder}
                    alt={project.coverImage ? `${project.title} 封面` : ""}
                    loading="lazy"
                    className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                  />
                </div>

                <CardPanel className="flex flex-1 flex-col gap-2.5 p-5">
                  <div className="flex items-center justify-between gap-2 text-muted-foreground text-xs">
                    <span className="font-mono">{String(idx + 1).padStart(2, "0")}</span>
                    <time>{formatDate(project.date)}</time>
                  </div>

                  <h2 className="font-heading text-lg font-semibold tracking-tight text-foreground group-hover:text-primary">
                    {project.title}
                  </h2>

                  <p className="line-clamp-2 flex-1 text-muted-foreground text-sm leading-relaxed">
                    {stripMarkdown(project.description)}
                  </p>

                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {project.tags.slice(0, 3).map((tag) => (
                      <Badge key={tag} variant="secondary" size="sm">
                        {tag}
                      </Badge>
                    ))}
                  </div>
                </CardPanel>
              </Link>

              <CardFooter className="flex flex-wrap items-center justify-between gap-2 border-t px-5 py-3">
                <div className="flex items-center gap-1.5">
                  {project.githubUrl && (
                    <Button
                      variant="ghost"
                      size="xs"
                      render={
                        <a href={project.githubUrl} target="_blank" rel="noopener noreferrer" />
                      }
                    >
                      <GitBranchIcon className="size-3.5" />
                      <span>GitHub</span>
                    </Button>
                  )}
                  {project.demoUrl && (
                    <Button
                      variant="ghost"
                      size="xs"
                      render={
                        <a href={project.demoUrl} target="_blank" rel="noopener noreferrer" />
                      }
                    >
                      <ExternalLinkIcon className="size-3.5" />
                      <span>演示</span>
                    </Button>
                  )}
                </div>

                <Button variant="outline" size="xs" render={<Link to={project.href} />}>
                  <span>详情</span>
                  <ArrowRightIcon className="size-3.5" />
                </Button>
              </CardFooter>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
