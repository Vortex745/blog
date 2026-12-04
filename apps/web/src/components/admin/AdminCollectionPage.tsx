import { Alert, AlertDescription } from "@blog/ui/ui/alert";
import { Badge } from "@blog/ui/ui/badge";
import { Button } from "@blog/ui/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@blog/ui/ui/empty";
import { ExternalLinkIcon, PencilIcon, PlusIcon, Trash2Icon } from "@blog/ui/icons";
import type { ReactNode } from "react";
import type { StatusBanner } from "./useAdminResource";

export type AdminCollectionRow = {
  key: string;
  dateAttr: string;
  dateLabel: string;
  tags: readonly string[];
  title: string;
  excerpt: string;
  publicHref: string;
  onEdit: () => void;
  onDelete: () => void;
};

interface AdminCollectionPageProps {
  heading: string;
  countId: string;
  countLabel: string;
  addLabel: string;
  onAdd: () => void;
  status: StatusBanner | null;
  emptyIcon: ReactNode;
  emptyTitle: string;
  emptyDescription: string;
  listId: string;
  rows: readonly AdminCollectionRow[];
  children?: ReactNode;
}

export function AdminCollectionPage({
  heading,
  countId,
  countLabel,
  addLabel,
  onAdd,
  status,
  emptyIcon,
  emptyTitle,
  emptyDescription,
  listId,
  rows,
  children,
}: AdminCollectionPageProps) {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <h1 className="font-heading text-2xl font-semibold tracking-tight text-foreground">
            {heading}
          </h1>
          <Badge id={countId} variant="secondary">
            {countLabel}
          </Badge>
        </div>

        <Button type="button" id="btn-add" onClick={onAdd}>
          <PlusIcon />
          <span>{addLabel}</span>
        </Button>
      </div>

      {status && (
        <Alert id="status-msg" variant={status.variant}>
          <AlertDescription>{status.text}</AlertDescription>
        </Alert>
      )}

      {rows.length === 0 ? (
        <div className="rounded-2xl border bg-card py-12">
          <Empty>
            <EmptyMedia variant="icon">{emptyIcon}</EmptyMedia>
            <EmptyHeader>
              <EmptyTitle>{emptyTitle}</EmptyTitle>
              <EmptyDescription>{emptyDescription}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        </div>
      ) : (
        <div id={listId} className="divide-y divide-border rounded-2xl border bg-card">
          {rows.map((row) => (
            <div
              key={row.key}
              className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5"
            >
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <div className="flex flex-wrap items-center gap-2 text-muted-foreground text-xs">
                  <time dateTime={row.dateAttr}>{row.dateLabel}</time>
                  {row.tags.map((tag, tagIdx) => (
                    <Badge key={`${tag}-${tagIdx}`} variant="outline" size="sm">
                      {tag}
                    </Badge>
                  ))}
                </div>
                <div className="font-semibold text-base text-foreground">{row.title}</div>
                <p className="line-clamp-2 text-muted-foreground text-sm">{row.excerpt}</p>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <Button
                  variant="outline"
                  size="icon-sm"
                  data-action="view-public"
                  title="查看前台"
                  aria-label={`查看前台 ${row.title}`}
                  render={<a href={row.publicHref} target="_blank" rel="noreferrer" />}
                >
                  <ExternalLinkIcon className="size-4" />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  data-action="edit"
                  title="编辑"
                  aria-label={`编辑 ${row.title}`}
                  onClick={row.onEdit}
                >
                  <PencilIcon className="size-4" />
                </Button>
                <Button
                  type="button"
                  variant="destructive-outline"
                  size="icon-sm"
                  data-action="delete"
                  title="删除"
                  aria-label={`删除 ${row.title}`}
                  onClick={row.onDelete}
                >
                  <Trash2Icon className="size-4" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {children}
    </div>
  );
}
