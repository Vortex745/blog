import { Link, createFileRoute } from "@tanstack/react-router";
import { stripMarkdown } from "@blog/core/markdown";
import { COVER_IMAGE_PLACEHOLDER } from "@blog/core/placeholder-images";
import { MotionPill, MotionPillGroup } from "@blog/ui/motion/layout-pill";
import { Badge } from "@blog/ui/ui/badge";
import { Button } from "@blog/ui/ui/button";
import { Card, CardPanel } from "@blog/ui/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@blog/ui/ui/empty";
import { Separator } from "@blog/ui/ui/separator";
import { ArrowRightIcon, NewspaperIcon } from "lucide-react";
import { motion } from "motion/react";
import { buildHead } from "../../lib/seo";
import { getArticlesPayload } from "../../lib/server/data";

export const Route = createFileRoute("/articles/")({
  head: () =>
    buildHead({ title: "子衿的个人博客网站", description: "技术、设计与生活的思考记录。" }),
  validateSearch: (search: Record<string, unknown>): { tag?: string } => ({
    tag: typeof search.tag === "string" && search.tag ? search.tag : undefined,
  }),
  loader: () => getArticlesPayload(),
  component: ArticlesPage,
});

function formatDate(dateIso: string) {
  return new Date(dateIso).toLocaleDateString("zh-CN", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function ArticlesPage() {
  const { articles, allTags } = Route.useLoaderData();
  const navigate = Route.useNavigate();
  const currentTag = Route.useSearch().tag ?? "all";

  function selectTag(nextTag: string) {
    // 保持 URL 查询参数同步且不增加历史栈条数。
    void navigate({
      search: { tag: nextTag === "all" ? undefined : nextTag },
      replace: true,
    });
  }

  const visibleArticles = articles.filter(
    (article) => currentTag === "all" || article.tags.includes(currentTag),
  );
  const coverPlaceholder = COVER_IMAGE_PLACEHOLDER;

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:py-14">
      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline">{articles.length} 篇文章</Badge>
          <Badge variant="outline">{allTags.length} 个标签</Badge>
        </div>
        <h1 className="font-heading text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
          文章
        </h1>
        <p className="text-muted-foreground text-base">技术、设计与生活的思考记录</p>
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
                  onClick={() => selectTag(value)}
                >
                  {isSelected && <MotionPill className="rounded-lg bg-primary" />}
                  <span className="relative z-10">{label}</span>
                </Button>
              );
            })}
          </motion.div>
        </MotionPillGroup>
      )}

      {articles.length === 0 ? (
        <Empty>
          <EmptyMedia variant="icon">
            <NewspaperIcon />
          </EmptyMedia>
          <EmptyHeader>
            <EmptyTitle>暂无文章</EmptyTitle>
            <EmptyDescription>还没有发布任何文章，请在后台添加内容。</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : visibleArticles.length === 0 ? (
        <Empty id="empty-state">
          <EmptyMedia variant="icon">
            <NewspaperIcon />
          </EmptyMedia>
          <EmptyHeader>
            <EmptyTitle>该标签下暂无文章</EmptyTitle>
            <EmptyDescription>尝试切换到“全部”或其他标签继续浏览。</EmptyDescription>
          </EmptyHeader>
          <Button variant="outline" size="sm" onClick={() => selectTag("all")}>
            查看全部文章
          </Button>
        </Empty>
      ) : (
        <div id="articles-list" className="flex flex-col gap-4">
          {visibleArticles.map((article, idx) => (
            <Card
              key={article.href}
              render={<Link to={article.href} />}
              className="group overflow-hidden transition-colors hover:border-ring/40 hover:bg-accent/25"
            >
              <CardPanel className="grid gap-4 p-4 sm:grid-cols-[12rem_minmax(0,1fr)] sm:items-center sm:p-5">
                <div className="aspect-[16/10] w-full overflow-hidden rounded-lg border bg-muted/40">
                  <img
                    src={article.coverImage || coverPlaceholder}
                    alt={article.coverImage ? `${article.title} 封面` : ""}
                    loading="lazy"
                    className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                  />
                </div>

                <div className="flex min-w-0 flex-col gap-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-muted-foreground text-xs">
                    <span className="font-mono">{String(idx + 1).padStart(2, "0")}</span>
                    <time>{formatDate(article.date)}</time>
                  </div>

                  <h2 className="font-heading text-lg font-semibold tracking-tight text-foreground group-hover:text-primary">
                    {article.title}
                  </h2>

                  <p className="line-clamp-2 text-muted-foreground text-sm leading-relaxed">
                    {stripMarkdown(article.description)}
                  </p>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <div className="flex flex-wrap gap-1.5">
                      {article.tags.map((tag) => (
                        <Badge key={tag} variant="secondary" size="sm">
                          {tag}
                        </Badge>
                      ))}
                    </div>
                    <span className="inline-flex items-center gap-1 font-medium text-xs text-muted-foreground group-hover:text-foreground">
                      <span>阅读</span>
                      <ArrowRightIcon className="size-3.5" />
                    </span>
                  </div>
                </div>
              </CardPanel>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
