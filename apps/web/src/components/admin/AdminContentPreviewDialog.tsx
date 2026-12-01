import { buildProjectLinks } from "@blog/core/domain-types";
import { renderMarkdown, renderMarkdownDocument, stripMarkdown } from "@blog/core/markdown";
import { MoonIcon, SunIcon } from "@blog/ui/icons";
import { cn } from "@blog/ui/lib/utils";
import { Badge } from "@blog/ui/ui/badge";
import { Button } from "@blog/ui/ui/button";
import { Dialog, DialogHeader, DialogPopup, DialogTitle } from "@blog/ui/ui/dialog";
import { ScrollArea } from "@blog/ui/ui/scroll-area";
import { useMemo, useState } from "react";
import {
  ArticleDetailView,
  ProjectDetailView,
  type ArticleDetailViewData,
  type ProjectDetailViewData,
} from "../content/ContentDetailViews";

export type AdminPreviewTarget =
  | {
      kind: "article";
      title: string;
      cover?: string;
      tags: string[];
      content: string;
      date?: string;
      updatedAt?: string;
    }
  | {
      kind: "project";
      title: string;
      cover?: string;
      category: string;
      techTags: string[];
      githubUrl?: string;
      url: string;
      description: string;
      date?: string;
      updatedAt?: string;
    };

export type PreviewViewport = "desktop" | "mobile";
export type PreviewTheme = "light" | "dark";

function normalizeDateIso(value?: string): string {
  if (!value) return new Date().toISOString();
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
}

function normalizeOptionalDateIso(value?: string): string | undefined {
  if (!value) return undefined;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
}

export function buildArticlePreviewData(
  input: Extract<AdminPreviewTarget, { kind: "article" }>,
): ArticleDetailViewData {
  const rendered = renderMarkdownDocument(input.content, {
    emptyHtml: "<p>暂无正文内容。</p>",
    includeToc: true,
    headingIdPrefix: "preview-heading",
  });
  const plain = stripMarkdown(input.content).trim();
  const readingMinutes = Math.max(1, Math.ceil(plain.split(/\s+/).filter(Boolean).length / 240));
  const tags = [...new Set(input.tags.map((tag) => tag.trim()).filter(Boolean))];

  return {
    title: input.title.trim() || "未命名文章",
    cover: (input.cover ?? "").trim(),
    tags,
    date: normalizeDateIso(input.date),
    updatedAt: normalizeOptionalDateIso(input.updatedAt),
    readingMinutes,
    html: rendered.html,
    toc: rendered.toc.filter((heading) => heading.depth > 1 && heading.depth < 4),
  };
}

export function buildProjectPreviewData(
  input: Extract<AdminPreviewTarget, { kind: "project" }>,
): ProjectDetailViewData {
  const html = renderMarkdown(input.description, {
    emptyHtml: "<p>暂无项目说明。</p>",
  });
  const tags = [
    ...new Set([input.category, ...input.techTags].map((item) => item.trim()).filter(Boolean)),
  ];
  const links = buildProjectLinks({ githubUrl: input.githubUrl, url: input.url });

  return {
    title: input.title.trim() || "未命名项目",
    cover: (input.cover ?? "").trim(),
    tags,
    date: normalizeDateIso(input.date),
    updatedAt: normalizeOptionalDateIso(input.updatedAt),
    url: links.find((l) => l.kind === "web")?.href ?? "",
    githubUrl: links.find((l) => l.kind === "github")?.href ?? "",
    links,
    html,
  };
}

type AdminContentPreviewDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  target: AdminPreviewTarget;
  initialTheme?: PreviewTheme;
};

export function AdminContentPreviewDialog({
  open,
  onOpenChange,
  target,
  initialTheme = "light",
}: AdminContentPreviewDialogProps) {
  const [viewport, setViewport] = useState<PreviewViewport>("desktop");
  const [themeOverride, setThemeOverride] = useState<PreviewTheme | null>(null);
  const theme: PreviewTheme = themeOverride ?? initialTheme;

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      setViewport("desktop");
      setThemeOverride(null);
    }
    onOpenChange(nextOpen);
  }

  const articleDetail = useMemo(() => {
    if (!open || target.kind !== "article") return null;
    return buildArticlePreviewData(target);
  }, [open, target]);

  const projectDetail = useMemo(() => {
    if (!open || target.kind !== "project") return null;
    return buildProjectPreviewData(target);
  }, [open, target]);

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogPopup id="content-preview-modal" className="h-[88vh] max-w-5xl overflow-hidden">
        <DialogHeader className="flex-row flex-wrap items-center justify-between gap-2 border-b px-5 py-3">
          <div className="flex items-center gap-2">
            <DialogTitle className="text-base">前台效果预览</DialogTitle>
            <Badge variant="secondary" size="sm">
              草稿预览
            </Badge>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 pe-10">
            <div className="flex items-center gap-0.5 rounded-lg border border-border bg-muted/40 p-0.5">
              <Button
                type="button"
                size="xs"
                variant={viewport === "desktop" ? "secondary" : "ghost"}
                data-preview-viewport="desktop"
                aria-pressed={viewport === "desktop"}
                onClick={() => setViewport("desktop")}
              >
                桌面
              </Button>
              <Button
                type="button"
                size="xs"
                variant={viewport === "mobile" ? "secondary" : "ghost"}
                data-preview-viewport="mobile"
                aria-pressed={viewport === "mobile"}
                onClick={() => setViewport("mobile")}
              >
                手机
              </Button>
            </div>

            <Button
              type="button"
              size="xs"
              variant="outline"
              data-preview-theme-toggle
              aria-pressed={theme === "dark"}
              aria-label={theme === "dark" ? "切换到浅色模式" : "切换到深色模式"}
              onClick={() => setThemeOverride(theme === "dark" ? "light" : "dark")}
            >
              {theme === "dark" ? (
                <>
                  <SunIcon className="size-3.5" />
                  <span>浅色</span>
                </>
              ) : (
                <>
                  <MoonIcon className="size-3.5" />
                  <span>深色</span>
                </>
              )}
            </Button>
          </div>
        </DialogHeader>

        <ScrollArea overscrollContain fill className="min-h-0 flex-1">
          <div
            data-preview-surface
            data-preview-theme={theme}
            className={cn(
              "public-surface min-h-full bg-background text-foreground transition-colors",
              theme === "dark" && "dark",
            )}
          >
            <div
              data-preview-frame={viewport}
              className={
                viewport === "mobile"
                  ? "mx-auto w-[375px] max-w-full min-w-0 p-3"
                  : "mx-auto w-full min-w-0 max-w-3xl p-4 sm:p-6"
              }
            >
              {articleDetail ? (
                <ArticleDetailView detail={articleDetail} preview />
              ) : projectDetail ? (
                <ProjectDetailView detail={projectDetail} preview />
              ) : null}
            </div>
          </div>
        </ScrollArea>
      </DialogPopup>
    </Dialog>
  );
}
