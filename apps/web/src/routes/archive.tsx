import { Link, createFileRoute } from "@tanstack/react-router";
import { Badge } from "@blog/ui/ui/badge";
import { Card, CardPanel } from "@blog/ui/ui/card";
import { ArrowRightIcon } from "@blog/ui/icons";
import { buildHead } from "../lib/seo";
import { getArchivePayload } from "../lib/server/data";

export const Route = createFileRoute("/archive")({
  head: () =>
    buildHead({ title: "子衿的个人博客网站", description: "所有内容的归档记录，按时间顺序排列。" }),
  loader: () => getArchivePayload(),
  component: ArchivePage,
});

function formatMonthDay(dateIso: string): string {
  const date = new Date(dateIso);
  return `${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

type ArchiveGroup = {
  year: string;
  items: Array<{ title: string; date: string; href: string }>;
};

function ArchiveSectionCard({
  section,
  title,
  emptyText,
  groups,
}: Readonly<{
  section: "articles" | "projects";
  title: string;
  emptyText: string;
  groups: ArchiveGroup[];
}>) {
  return (
    <Card data-archive-section={section}>
      <CardPanel className="flex flex-col gap-6 p-5 sm:p-6">
        <h2 className="relative pl-3 font-heading text-lg font-semibold tracking-tight text-foreground before:absolute before:top-1/2 before:left-0 before:h-4 before:w-1 before:-translate-y-1/2 before:rounded-full before:bg-[var(--public-accent)]">
          {title}
        </h2>

        {groups.length === 0 ? (
          <p className="text-muted-foreground text-sm">{emptyText}</p>
        ) : (
          <div className="flex flex-col gap-7" data-archive-list={section}>
            {groups.map((group) => (
              <div key={group.year} className="flex flex-col gap-2" data-archive-year={group.year}>
                <div className="flex items-center gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center">
                    <span className="size-3 rounded-full border-2 border-[var(--public-accent)] bg-card" />
                  </span>
                  <span className="font-heading text-lg font-semibold text-foreground tabular-nums">
                    {group.year}
                  </span>
                  <Badge variant="secondary" size="sm" data-archive-year-count>
                    {group.items.length}
                  </Badge>
                </div>

                <div className="archive-dash-line flex flex-col gap-0.5 py-1">
                  {group.items.map((item) => (
                    <Link
                      key={item.href}
                      to={item.href}
                      className="group relative flex min-w-0 items-center justify-between gap-3 rounded-lg py-2 pr-2 pl-9 transition-colors hover:bg-[var(--public-accent-soft)]"
                    >
                      <span
                        aria-hidden="true"
                        className="absolute top-1/2 left-[0.5625rem] size-1.5 -translate-y-1/2 rounded-full bg-muted-foreground/60 transition-all group-hover:scale-125 group-hover:bg-[var(--public-accent)]"
                      />
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <span className="shrink-0 font-mono text-muted-foreground text-xs tabular-nums">
                          {formatMonthDay(item.date)}
                        </span>
                        <span className="truncate font-medium text-sm text-foreground group-hover:text-muted-foreground">
                          {item.title}
                        </span>
                      </div>
                      <ArrowRightIcon className="size-3.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
                    </Link>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </CardPanel>
    </Card>
  );
}

function ArchivePage() {
  const { articleGroups, projectGroups, articleCount, projectCount, archiveYearCount } =
    Route.useLoaderData();

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardPanel className="flex flex-col gap-2.5 p-5 sm:p-6">
          <h1 className="font-heading text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            归档
          </h1>
          <p className="flex flex-wrap items-center gap-x-2 text-muted-foreground text-sm tabular-nums">
            <span>
              <strong className="font-semibold text-foreground" data-archive-stat="articles">
                {articleCount}
              </strong>{" "}
              篇文章
            </span>
            <span aria-hidden="true">·</span>
            <span>
              <strong className="font-semibold text-foreground" data-archive-stat="projects">
                {projectCount}
              </strong>{" "}
              个项目
            </span>
            <span aria-hidden="true">·</span>
            <span>
              <strong className="font-semibold text-foreground" data-archive-stat="years">
                {archiveYearCount}
              </strong>{" "}
              年
            </span>
          </p>
        </CardPanel>
      </Card>

      <ArchiveSectionCard
        section="articles"
        title="文章"
        emptyText="暂无文章"
        groups={articleGroups}
      />

      <ArchiveSectionCard
        section="projects"
        title="项目"
        emptyText="暂无项目"
        groups={projectGroups}
      />
    </div>
  );
}
