import { Link, createFileRoute, notFound, useRouterState } from "@tanstack/react-router";
import { ScrollProgress } from "@blog/ui/motion/scroll-progress";
import { Card, CardPanel } from "@blog/ui/ui/card";
import { ArticleDetailView } from "../../components/content/ContentDetailViews";
import { parseDetailTargetKey } from "../../lib/route-transition";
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

function ArticleDetailPage() {
  const detail = Route.useLoaderData() as ArticleDetailPayload;
  const transitionKey = useRouterState({
    select: (state) => parseDetailTargetKey(state.location.pathname),
  });

  return (
    <>
      <ScrollProgress className="top-0 z-40" />
      <div className="flex flex-col gap-4">
        <ArticleDetailView detail={detail} transitionKey={transitionKey} />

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
