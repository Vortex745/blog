import { Link, createFileRoute, notFound, useRouterState } from "@tanstack/react-router";
import { Card, CardPanel } from "@blog/ui/ui/card";
import { ProjectDetailView } from "../../components/content/ContentDetailViews";
import { parseDetailTargetKey } from "../../lib/route-transition";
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

function ProjectDetailPage() {
  const detail = Route.useLoaderData() as ProjectDetailPayload;
  const transitionKey = useRouterState({
    select: (state) => parseDetailTargetKey(state.location.pathname),
  });

  return (
    <div className="flex flex-col gap-4">
      <ProjectDetailView detail={detail} transitionKey={transitionKey} />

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
