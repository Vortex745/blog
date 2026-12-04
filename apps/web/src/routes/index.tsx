import { Link, createFileRoute } from "@tanstack/react-router";
import { buildProjectLinks } from "@blog/core/domain-types";
import { stripMarkdown } from "@blog/core/markdown";
import {
  CalendarIcon,
  ChevronRightIcon,
  FolderKanbanIcon,
  NewspaperIcon,
  TagIcon,
  XIcon,
} from "@blog/ui/icons";
import { MotionPill, MotionPillGroup } from "@blog/ui/motion/layout-pill";
import { PageTransitionShared } from "@blog/ui/motion/page-transition";
import { Button } from "@blog/ui/ui/button";
import { Card, CardPanel } from "@blog/ui/ui/card";
import { motion } from "motion/react";
import { useMemo, useState, type ReactNode } from "react";
import { ProjectLinks } from "../components/content/ProjectLinks";
import { parseDetailTargetKey, useSharedTargetKey } from "../lib/route-transition";
import { buildHead } from "../lib/seo";
import { getHomePayload } from "../lib/server/data";

type HomeFeedFilter = "all" | "article" | "project";

type HomeFeedTransitionDirection = "none" | "down";

type HomeFeedItem =
  | {
      kind: "article";
      href: string;
      title: string;
      description: string;
      date: string;
      tags: string[];
      coverImage: string;
      wordCount: number;
      readingMinutes: number;
    }
  | {
      kind: "project";
      href: string;
      title: string;
      description: string;
      date: string;
      tags: string[];
      coverImage: string;
      githubUrl: string;
      demoUrl: string;
    };

export const Route = createFileRoute("/")({
  head: () => buildHead({ title: "子衿的个人博客网站", description: "子衿的个人博客网站" }),
  validateSearch: (
    search: Record<string, unknown>,
  ): { type?: "article" | "project"; tag?: string } => ({
    type: search.type === "article" || search.type === "project" ? search.type : undefined,
    tag: typeof search.tag === "string" && search.tag.trim() ? search.tag.trim() : undefined,
  }),
  loader: () => getHomePayload(),
  component: HomePage,
});

function formatIsoDate(dateIso: string) {
  const date = new Date(dateIso);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function hasValidCover(coverImage?: string) {
  const value = coverImage?.trim() ?? "";
  return Boolean(value) && !value.includes("placeholder");
}

function HomePage() {
  const { articles, projects } = Route.useLoaderData();
  const navigate = Route.useNavigate();
  const search = Route.useSearch();
  const sharedTargetKey = useSharedTargetKey();
  const currentType = search.type;
  const currentTag = search.tag;
  const activeFilter: HomeFeedFilter = currentType ?? "all";

  const filterKey = `${activeFilter}:${currentTag ?? ""}`;
  const [feedMotion, setFeedMotion] = useState<{
    key: string;
    dir: HomeFeedTransitionDirection;
  }>({
    key: filterKey,
    dir: "none",
  });
  let feedTransitionDir = feedMotion.dir;
  if (feedMotion.key !== filterKey) {
    feedTransitionDir = "down";
    setFeedMotion({ key: filterKey, dir: "down" });
  }

  const allItems = useMemo<Array<HomeFeedItem & { excerpt: string; visibleTags: string[] }>>(
    () =>
      [
        ...articles.map((article): HomeFeedItem => ({
          kind: "article",
          href: article.href,
          title: article.title,
          description: article.description,
          date: article.date,
          tags: article.tags,
          coverImage: article.coverImage,
          wordCount: article.wordCount,
          readingMinutes: article.readingMinutes,
        })),
        ...projects.map((project): HomeFeedItem => ({
          kind: "project",
          href: project.href,
          title: project.title,
          description: project.description,
          date: project.date,
          tags: project.tags,
          coverImage: project.coverImage,
          githubUrl: project.githubUrl,
          demoUrl: project.demoUrl,
        })),
      ]
        .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
        .map((item) => ({
          ...item,
          excerpt: stripMarkdown(item.description).trim(),
          visibleTags: Array.from(
            new Set(item.tags.map((tag) => tag.trim()).filter(Boolean)),
          ).slice(0, 4),
        })),
    [articles, projects],
  );

  const visibleItems = useMemo(
    () =>
      allItems.filter((item) => {
        if (activeFilter !== "all" && item.kind !== activeFilter) return false;
        if (currentTag && !item.tags.some((tag) => tag.trim() === currentTag)) return false;
        return true;
      }),
    [allItems, activeFilter, currentTag],
  );

  function selectFilter(nextFilter: HomeFeedFilter) {
    void navigate({
      search: {
        type: nextFilter === "all" ? undefined : nextFilter,
        tag: currentTag,
      },
      replace: true,
    });
  }

  function clearTag() {
    void navigate({
      search: {
        type: currentType,
        tag: undefined,
      },
      replace: true,
    });
  }

  function resetFilters() {
    void navigate({
      search: {
        type: undefined,
        tag: undefined,
      },
      replace: true,
    });
  }

  const filterTabs: Array<{
    value: HomeFeedFilter;
    label: string;
    count: number;
    icon?: ReactNode;
  }> = [
    { value: "all", label: "全部", count: allItems.length },
    {
      value: "article",
      label: "文章",
      count: articles.length,
      icon: <NewspaperIcon className="mx-0 size-4" />,
    },
    {
      value: "project",
      label: "项目",
      count: projects.length,
      icon: <FolderKanbanIcon className="mx-0 size-4" />,
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <Card className="relative z-10">
        <CardPanel className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 sm:px-4">
          <MotionPillGroup>
            <motion.div
              id="home-type-filters"
              role="tablist"
              aria-label="内容类型筛选"
              layoutRoot
              className="flex flex-wrap items-center gap-0.5"
            >
              {filterTabs.map((tab) => {
                const isSelected = activeFilter === tab.value;
                return (
                  <Button
                    key={tab.value}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    aria-controls="home-feed-panel"
                    variant="ghost"
                    size="sm"
                    data-filter={tab.value}
                    className={
                      isSelected
                        ? "relative isolate h-8.5 gap-1.5 rounded-full px-3 text-base font-medium text-primary-foreground before:rounded-full hover:bg-transparent hover:text-primary-foreground sm:h-8.5 sm:text-base"
                        : "relative isolate h-8.5 gap-1.5 rounded-full px-3 text-base font-medium text-muted-foreground before:rounded-full hover:bg-transparent hover:text-foreground sm:h-8.5 sm:text-base"
                    }
                    onClick={() => selectFilter(tab.value)}
                  >
                    {isSelected && <MotionPill className="rounded-full bg-primary" />}
                    <span className="relative z-10 inline-flex items-center gap-1.5">
                      {tab.icon}
                      <span>{tab.label}</span>
                      <span
                        className={
                          isSelected
                            ? "font-mono text-xs tabular-nums opacity-80"
                            : "font-mono text-xs tabular-nums opacity-65"
                        }
                      >
                        {tab.count}
                      </span>
                    </span>
                  </Button>
                );
              })}
            </motion.div>
          </MotionPillGroup>

          {currentTag && (
            <div className="inline-flex items-center gap-1 rounded-full border border-border bg-secondary/70 py-1 pr-1 pl-2.5 text-xs text-foreground">
              <TagIcon className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="max-w-40 truncate font-medium">{currentTag}</span>
              <button
                type="button"
                aria-label={`清除标签 ${currentTag}`}
                onClick={clearTag}
                className="inline-flex size-5 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-background/80 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <XIcon className="size-3.5" />
              </button>
            </div>
          )}
        </CardPanel>
      </Card>

      <div
        id="home-feed-panel"
        key={filterKey}
        data-transition-dir={feedTransitionDir}
        className={feedTransitionDir !== "none" ? "public-main-enter" : undefined}
      >
        {allItems.length === 0 ? (
          <Card>
            <CardPanel className="p-5 text-center text-muted-foreground text-sm">
              暂无文章与项目
            </CardPanel>
          </Card>
        ) : visibleItems.length === 0 ? (
          <Card>
            <CardPanel className="flex flex-col items-center gap-3 p-5 text-center text-muted-foreground text-sm">
              <span>当前筛选条件下暂无内容</span>
              <Button variant="outline" size="sm" onClick={resetFilters}>
                查看全部
              </Button>
            </CardPanel>
          </Card>
        ) : (
          <section className="flex flex-col gap-4" aria-label="内容列表">
            {visibleItems.map((item) => {
              const { excerpt, visibleTags } = item;
              const showCover = hasValidCover(item.coverImage);
              const projectLinks =
                item.kind === "project"
                  ? buildProjectLinks({ githubUrl: item.githubUrl, url: item.demoUrl })
                  : [];

              const targetKey = parseDetailTargetKey(item.href);
              const isShared = targetKey !== null && sharedTargetKey === targetKey;

              return (
                <PageTransitionShared
                  key={item.href}
                  name={isShared ? targetKey : undefined}
                  render={
                    <Card className="flex flex-col-reverse overflow-hidden transition-colors hover:border-ring/40 md:flex-row md:items-stretch">
                      <div className="flex min-w-0 flex-1 flex-col gap-3 p-5 sm:px-6 sm:py-5 md:pl-7">
                        <Link
                          to={item.href}
                          className="group relative block font-heading text-lg font-semibold leading-snug tracking-tight text-foreground transition-colors hover:text-muted-foreground sm:text-xl md:before:absolute md:before:top-1 md:before:-left-3.5 md:before:h-5 md:before:w-1 md:before:rounded-full md:before:bg-[var(--public-accent)]"
                        >
                          {item.title}
                        </Link>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-muted-foreground text-xs md:flex-nowrap">
                          <span className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap">
                            <span
                              className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-secondary text-foreground/75"
                              aria-hidden="true"
                            >
                              <CalendarIcon className="size-3.5" />
                            </span>
                            <time className="font-mono tabular-nums">
                              {formatIsoDate(item.date)}
                            </time>
                          </span>

                          <Link
                            to="/"
                            search={{ type: item.kind, tag: currentTag }}
                            className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap transition-colors hover:text-foreground"
                          >
                            <span
                              className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-secondary text-foreground/75"
                              aria-hidden="true"
                            >
                              {item.kind === "article" ? (
                                <NewspaperIcon className="size-3.5" />
                              ) : (
                                <FolderKanbanIcon className="size-3.5" />
                              )}
                            </span>
                            <span>{item.kind === "article" ? "文章" : "项目"}</span>
                          </Link>

                          {visibleTags.length > 0 && (
                            <span className="inline-flex min-w-0 shrink items-center gap-2 whitespace-nowrap">
                              <span
                                className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-secondary text-foreground/75"
                                aria-hidden="true"
                              >
                                <TagIcon className="size-3.5" />
                              </span>
                              <span className="inline-flex min-w-0 items-center gap-1 overflow-hidden">
                                {visibleTags.map((tag, index) => (
                                  <span key={tag} className="inline-flex items-center gap-1">
                                    {index > 0 && (
                                      <span className="text-muted-foreground/50" aria-hidden="true">
                                        /
                                      </span>
                                    )}
                                    <Link
                                      to="/"
                                      search={{ type: currentType, tag }}
                                      className="transition-colors hover:text-foreground"
                                    >
                                      {tag}
                                    </Link>
                                  </span>
                                ))}
                              </span>
                            </span>
                          )}

                          <ProjectLinks links={projectLinks} maxWidthClassName="max-w-[4.75rem]" />
                        </div>

                        {excerpt && (
                          <p className="line-clamp-2 text-muted-foreground text-sm leading-relaxed">
                            {excerpt}
                          </p>
                        )}

                        {item.kind === "article" && (
                          <div className="flex items-center gap-2 text-muted-foreground text-xs tabular-nums">
                            {item.wordCount > 0 ? (
                              <>
                                <span>{item.wordCount} 字</span>
                                <span className="text-muted-foreground/55" aria-hidden="true">
                                  |
                                </span>
                                <span>{item.readingMinutes} 分钟阅读</span>
                              </>
                            ) : (
                              <span>{item.readingMinutes} 分钟阅读</span>
                            )}
                          </div>
                        )}
                      </div>

                      {showCover ? (
                        <PageTransitionShared
                          name={isShared ? targetKey : undefined}
                          variant="cover"
                          render={
                            <Link
                              to={item.href}
                              aria-label={`${item.kind === "article" ? "阅读" : "查看"} ${item.title}`}
                              className="group m-2.5 mb-0 aspect-[16/10] shrink-0 overflow-hidden rounded-xl bg-muted/40 md:m-2.5 md:ml-0 md:w-44 md:self-center lg:w-48"
                            >
                              <img
                                src={item.coverImage}
                                alt={`${item.title} 封面`}
                                loading="lazy"
                                className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                              />
                            </Link>
                          }
                        />
                      ) : (
                        <Link
                          to={item.href}
                          aria-label={`${item.kind === "article" ? "阅读" : "查看"} ${item.title}`}
                          className="m-2.5 ml-0 hidden w-11 shrink-0 items-center justify-center rounded-xl bg-secondary/70 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground md:flex"
                        >
                          <ChevronRightIcon className="size-5" />
                        </Link>
                      )}
                    </Card>
                  }
                />
              );
            })}
          </section>
        )}
      </div>
    </div>
  );
}
