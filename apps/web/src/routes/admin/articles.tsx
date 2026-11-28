import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { readContentArticles } from "@blog/core";
import { ADMIN_IMAGE_PLACEHOLDER } from "@blog/core/placeholder-images";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { confirmDialog, toastManager } from "@blog/ui";
import { Alert, AlertDescription } from "@blog/ui/ui/alert";
import { Badge } from "@blog/ui/ui/badge";
import { Button } from "@blog/ui/ui/button";
import { Collapsible, CollapsiblePanel } from "@blog/ui/ui/collapsible";
import {
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@blog/ui/ui/dialog";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@blog/ui/ui/empty";
import { Field, FieldLabel } from "@blog/ui/ui/field";
import { Input } from "@blog/ui/ui/input";
import {
  Progress,
  ProgressIndicator,
  ProgressLabel,
  ProgressTrack,
  ProgressValue,
} from "@blog/ui/ui/progress";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@blog/ui/ui/tabs";
import {
  ClipboardPasteIcon,
  ImagesIcon,
  Link2Icon,
  NewspaperIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
  XIcon,
} from "@blog/ui/icons";
import { useRef, useState } from "react";
import {
  AdminAiPolishPanel,
  type PolishPresetItem,
} from "../../components/admin/AdminAiPolishPanel";
import { AdminImageUploadField } from "../../components/admin/AdminImageUploadField";
import {
  AdminMarkdownEditor,
  AdminMarkdownToolbar,
  applyMarkdownToolbarAction,
  type MarkdownToolbarAction,
} from "../../components/admin/AdminMarkdownEditor";
import { AdminTagInput } from "../../components/admin/AdminTagInput";
import { formatDate, type AdminArticle } from "../../lib/admin-content";
import { buildHead } from "../../lib/seo";
import { PRESET_PROMPTS, ensureLlmSettings } from "../../scripts/admin-ai-polish";
import {
  COVER_IMAGE_MAX_SIZE,
  uploadImageWithProgress,
  validateImageFile,
  validateImageUrl,
} from "../../scripts/admin-upload";

export const Route = createFileRoute("/admin/articles")({
  head: () => buildHead({ title: "子衿的个人博客后台", description: "文章管理" }),
  loader: () => getAdminArticles(),
  component: AdminArticlesPage,
});

const getAdminArticles = createServerFn({ method: "GET" }).handler(async () => {
  const articles = await readContentArticles().catch(() => []);
  return {
    articles: articles.map((a) => ({
      id: a.id,
      title: a.title,
      content: a.content,
      description: a.description,
      coverImage: a.coverImage,
      tags: a.tags,
      date: a.date.toISOString(),
      updatedAt: a.updatedAt?.toISOString(),
    })),
  };
});

type ArticlesResponse = {
  ok: boolean;
  articles?: AdminArticle[];
  storage?: string;
  message?: string;
};
type ArticlesPayload = { articles: AdminArticle[] };

type StatusBanner = { text: string; variant: "info" | "success" | "error" };
type ContentImageEntry = { id: string; url: string; label: string; altText: string };

const ARTICLE_TOOLBAR_ACTIONS: readonly MarkdownToolbarAction[] = [
  "bold",
  "italic",
  "heading",
  "code",
  "link",
  "quote",
  "table",
  "ul",
  "ol",
];

const ARTICLE_POLISH_PRESETS: readonly PolishPresetItem[] = [
  { key: "polite", label: "润色", systemPrompt: PRESET_PROMPTS.polite },
  { key: "concise", label: "精简", systemPrompt: PRESET_PROMPTS.concise },
  { key: "expand", label: "扩写", systemPrompt: PRESET_PROMPTS.expand },
  { key: "translate", label: "译英", systemPrompt: PRESET_PROMPTS.translate },
];

function AdminArticlesPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const tagInputRef = useRef<HTMLInputElement | null>(null);
  const contentTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const articlesQuery = useQuery({
    queryKey: ["admin-articles"],
    queryFn: async (): Promise<ArticlesPayload> => {
      const response = await fetch("/api/articles", { cache: "no-store" });
      const data = (await response.json()) as ArticlesResponse;
      return { articles: Array.isArray(data.articles) ? data.articles : [] };
    },
    initialData: Route.useLoaderData() as ArticlesPayload,
    staleTime: 0,
  });

  const articles = articlesQuery.data?.articles ?? [];

  const [status, setStatus] = useState<StatusBanner | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editIndex, setEditIndex] = useState<number | null>(null);
  const [title, setTitle] = useState("");
  const [coverImage, setCoverImage] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [content, setContent] = useState("");
  const [polishOpen, setPolishOpen] = useState(false);
  const [imagePanelOpen, setImagePanelOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  // Content image paste + URL insert state
  const [pasteProgress, setPasteProgress] = useState<number | null>(null);
  const [pasteStatus, setPasteStatus] = useState<StatusBanner | null>(null);
  const [imageUrlValue, setImageUrlValue] = useState("");
  const [urlPreviewSrc, setUrlPreviewSrc] = useState("");
  const [urlValidating, setUrlValidating] = useState(false);
  const [urlValid, setUrlValid] = useState(false);
  const [urlBadgeText, setUrlBadgeText] = useState("");
  const [urlStatus, setUrlStatus] = useState<StatusBanner | null>(null);
  const [contentImages, setContentImages] = useState<ContentImageEntry[]>([]);

  async function saveArticles(next: AdminArticle[]): Promise<boolean> {
    try {
      const response = await fetch("/api/articles", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ articles: next }),
      });
      const result = (await response.json().catch(() => ({}))) as ArticlesResponse;
      if (!response.ok || !result.ok) {
        throw new Error(result.message || "云端同步失败");
      }
      if (Array.isArray(result.articles)) {
        queryClient.setQueryData(["admin-articles"], { articles: result.articles });
      }
      await queryClient.invalidateQueries({ queryKey: ["admin-articles"] });
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : "云端同步失败";
      toastManager.add({ title: `云端同步失败：${message}`, type: "error" });
      setStatus({ text: `云端同步失败：${message}`, variant: "error" });
      return false;
    }
  }

  function resetModalState() {
    setEditIndex(null);
    setTitle("");
    setCoverImage("");
    setTags([]);
    setContent("");
    setPolishOpen(false);
    setImagePanelOpen(false);
    setPasteProgress(null);
    setPasteStatus(null);
    setImageUrlValue("");
    setUrlPreviewSrc("");
    setUrlValid(false);
    setUrlBadgeText("");
    setUrlStatus(null);
    setContentImages([]);
  }

  function openCreateDialog() {
    resetModalState();
    setDialogOpen(true);
  }

  function openEditDialog(index: number) {
    const article = articles[index];
    if (!article) return;
    resetModalState();
    setEditIndex(index);
    setTitle(article.title || "");
    setCoverImage(article.coverImage || "");
    setTags(
      Array.isArray(article.tags)
        ? article.tags.map((t) => String(t).trim().replace(/^#+/, "").trim()).filter(Boolean)
        : [],
    );
    setContent(article.content || "");
    setDialogOpen(true);
  }

  function closeDialog() {
    setDialogOpen(false);
    resetModalState();
  }

  function insertMarkdownImage(url: string, altText: string) {
    if (!url) return;
    const markdown = `\n![${altText || "图片"}](${url})\n`;
    const textarea = contentTextareaRef.current;
    if (!textarea) {
      setContent((prev) => prev + markdown);
      return;
    }
    const start = textarea.selectionStart ?? textarea.value.length;
    const text = textarea.value;
    const nextValue = text.substring(0, start) + markdown + text.substring(start);
    textarea.value = nextValue;
    textarea.selectionStart = textarea.selectionEnd = start + markdown.length;
    setContent(nextValue);
  }

  function appendContentImageItem(url: string, label: string, altText: string) {
    const id = "content-img-" + Date.now() + "-" + Math.random().toString(36).slice(2, 9);
    setContentImages((prev) => [
      ...prev,
      { id, url, label: label || url, altText: altText || label },
    ]);
  }

  async function uploadContentImage(file: File, label: string) {
    const check = validateImageFile(file, COVER_IMAGE_MAX_SIZE);
    if (!check.valid) {
      setPasteStatus({
        text:
          check.reason === "type"
            ? "正文图片仅支持 JPG、PNG、GIF、WebP 格式"
            : `图片过大 (${check.sizeMb}MB)，最大支持 ${check.maxSizeMb}MB`,
        variant: "error",
      });
      return;
    }

    setPasteProgress(0);
    setPasteStatus({ text: "正在上传正文图片...", variant: "info" });

    try {
      const image = await uploadImageWithProgress("/api/upload/content", file, setPasteProgress);
      setPasteProgress(100);
      insertMarkdownImage(image.url, label || file.name || "正文图片");
      appendContentImageItem(
        image.url,
        file.name || label || "正文图片",
        label || file.name || "正文图片",
      );
      setPasteStatus({ text: "正文图片上传并插入成功", variant: "success" });
      window.setTimeout(() => setPasteProgress(null), 500);
    } catch (err) {
      setPasteProgress(null);
      setPasteStatus({
        text: err instanceof Error ? err.message : "正文图片上传失败",
        variant: "error",
      });
    }
  }

  async function handleClipboardPaste(event: React.ClipboardEvent) {
    const items = event.clipboardData?.items;
    if (!items) return;

    const imageFiles = Array.from(items)
      .filter((item) => item.type.startsWith("image/"))
      .map((item) => item.getAsFile())
      .filter((file): file is File => Boolean(file));

    if (imageFiles.length === 0) return;
    event.preventDefault();

    for (const file of imageFiles) {
      await uploadContentImage(file, "粘贴图片");
    }
  }

  async function handleValidateImageUrl() {
    const trimmed = imageUrlValue.trim();
    if (!trimmed) {
      setUrlStatus({ text: "请输入图片 URL", variant: "error" });
      return;
    }
    if (!/^https?:\/\/.+/i.test(trimmed)) {
      setUrlStatus({ text: "URL 必须以 http:// 或 https:// 开头", variant: "error" });
      return;
    }

    setUrlValid(false);
    setUrlValidating(true);
    setUrlPreviewSrc(trimmed);
    setUrlBadgeText("验证中...");
    setUrlStatus({ text: "正在验证图片链接...", variant: "info" });

    const result = await validateImageUrl(trimmed);
    setUrlValidating(false);
    if (result.valid) {
      setUrlValid(true);
      setUrlBadgeText(`验证通过 (${result.type})`);
      setUrlStatus({ text: "图片链接验证通过，可以插入", variant: "success" });
    } else {
      setUrlValid(false);
      setUrlBadgeText(`验证失败: ${result.error}`);
      setUrlStatus({ text: "图片链接验证失败", variant: "error" });
    }
  }

  function handleConfirmInsertUrl() {
    const trimmed = imageUrlValue.trim();
    if (!trimmed || !urlValid) return;
    insertMarkdownImage(trimmed, "图床图片");
    appendContentImageItem(trimmed, "图床链接", "图床图片");
    setImageUrlValue("");
    setUrlPreviewSrc("");
    setUrlValid(false);
    setUrlBadgeText("");
    setUrlStatus({ text: "图片已插入正文", variant: "success" });
  }

  async function handleTogglePolish() {
    if (!content.trim()) {
      toastManager.add({ title: "请先输入文章内容", type: "error" });
      setStatus({ text: "请先输入文章内容", variant: "error" });
      return;
    }
    if (!(await ensureLlmSettings())) {
      const go = await confirmDialog(
        "尚未配置大模型 API，无法使用 AI 润色功能。\n\n是否现在前往 API 管理页面进行配置？",
        { title: "提示", confirmText: "前往配置", cancelText: "稍后再说" },
      );
      if (go) {
        void navigate({ to: "/admin/api" });
      }
      return;
    }
    setPolishOpen((prev) => !prev);
  }

  async function handleDelete(index: number) {
    if (!(await confirmDialog("确定要删除这篇文章吗？"))) return;
    const next = articles.slice();
    next.splice(index, 1);
    const synced = await saveArticles(next);
    if (synced) {
      setStatus({ text: "文章已删除并同步", variant: "success" });
      toastManager.add({ title: "文章已删除", type: "success" });
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();

    const trimmedTitle = title.trim();
    const trimmedContent = content.trim();

    if (trimmedTitle.length < 5) {
      const message = trimmedTitle ? "文章标题至少需要 5 个字符" : "请填写文章标题";
      toastManager.add({ title: message, type: "error" });
      setStatus({ text: "标题至少需要 5 个字符", variant: "error" });
      titleInputRef.current?.focus();
      return;
    }
    if (!trimmedContent) {
      toastManager.add({ title: "请输入文章内容", type: "error" });
      setStatus({ text: "请输入文章内容", variant: "error" });
      contentTextareaRef.current?.focus();
      return;
    }
    if (tags.length === 0) {
      toastManager.add({ title: "请至少添加一个标签", type: "error" });
      setStatus({ text: "请至少添加一个标签", variant: "error" });
      tagInputRef.current?.focus();
      return;
    }

    setSaving(true);
    const article: AdminArticle = {
      id: Date.now().toString(36),
      title: trimmedTitle,
      content: trimmedContent,
      description: trimmedContent
        .replace(/!\[[^\]]*]\([^)]*\)/g, "")
        .replace(/[#>*_`-]/g, "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 140),
      coverImage,
      tags: [...tags],
      date: new Date().toISOString(),
    };

    const next = articles.slice();
    let successMessage = "文章已添加并同步";
    if (editIndex !== null && editIndex >= 0 && editIndex < next.length) {
      next[editIndex] = {
        ...next[editIndex],
        ...article,
        id: next[editIndex].id,
        date: next[editIndex].date || article.date,
        updatedAt: new Date().toISOString(),
      };
      successMessage = "文章已更新并同步";
    } else {
      next.unshift(article);
    }

    const synced = await saveArticles(next);
    setSaving(false);
    if (synced) {
      toastManager.add({ title: successMessage, type: "success" });
      setStatus({ text: successMessage, variant: "success" });
      closeDialog();
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <h1 className="font-heading text-2xl font-semibold tracking-tight text-foreground">
            文章管理
          </h1>
          <Badge id="article-count" variant="secondary">
            {articles.length} 篇文章
          </Badge>
        </div>

        <Button type="button" id="btn-add" onClick={openCreateDialog}>
          <PlusIcon />
          <span>添加文章</span>
        </Button>
      </div>

      {status && (
        <Alert id="status-msg" variant={status.variant}>
          <AlertDescription>{status.text}</AlertDescription>
        </Alert>
      )}

      {articles.length === 0 ? (
        <div className="rounded-2xl border bg-card py-12">
          <Empty>
            <EmptyMedia variant="icon">
              <NewspaperIcon />
            </EmptyMedia>
            <EmptyHeader>
              <EmptyTitle>暂无文章</EmptyTitle>
              <EmptyDescription>点击右上角“添加文章”按钮开始写作。</EmptyDescription>
            </EmptyHeader>
          </Empty>
        </div>
      ) : (
        <div id="article-list" className="divide-y divide-border rounded-2xl border bg-card">
          {articles.map((article, index) => {
            const articleTags = Array.isArray(article.tags) ? article.tags : [];
            return (
              <div
                key={article.id ?? `${article.title}-${index}`}
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5"
              >
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-muted-foreground text-xs">
                    <time dateTime={article.date || ""}>{formatDate(article.date, "iso")}</time>
                    {articleTags.map((tag, tagIdx) => (
                      <Badge key={`${tag}-${tagIdx}`} variant="outline" size="sm">
                        {tag}
                      </Badge>
                    ))}
                  </div>
                  <div className="font-semibold text-base text-foreground">{article.title}</div>
                  <p className="line-clamp-2 text-muted-foreground text-sm">
                    {(article.content?.substring(0, 140) || "").replace(/\n/g, " ")}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon-sm"
                    data-action="edit"
                    title="编辑"
                    aria-label={`编辑 ${article.title}`}
                    onClick={() => openEditDialog(index)}
                  >
                    <PencilIcon className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="destructive-outline"
                    size="icon-sm"
                    data-action="delete"
                    title="删除"
                    aria-label={`删除 ${article.title}`}
                    onClick={() => void handleDelete(index)}
                  >
                    <Trash2Icon className="size-4" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Dialog
        open={dialogOpen}
        onOpenChange={(open) => {
          if (!open) closeDialog();
        }}
      >
        <DialogPopup id="article-modal" className="max-w-3xl">
          <DialogHeader className="px-5 py-3.5">
            <DialogTitle id="modal-title" className="text-lg">
              {editIndex !== null ? "编辑文章" : "添加文章"}
            </DialogTitle>
          </DialogHeader>

          <form
            id="article-form"
            noValidate
            className="flex min-h-0 flex-1 flex-col"
            onSubmit={handleSubmit}
          >
            <DialogPanel className="px-5 py-3">
              <div className="flex flex-col gap-3">
                <Field className="w-full">
                  <div className="flex w-full items-center justify-between gap-2">
                    <FieldLabel htmlFor="a-title">
                      标题 <span className="text-destructive">*</span>
                    </FieldLabel>
                    <span
                      id="title-hint"
                      className={`font-mono text-xs tabular-nums ${
                        title.length > 0 && title.length < 5
                          ? "text-destructive-foreground"
                          : "text-muted-foreground"
                      }`}
                    >
                      {title.length}/100
                    </span>
                  </div>
                  <Input
                    ref={titleInputRef}
                    id="a-title"
                    name="title"
                    type="text"
                    placeholder="5–100 字"
                    required
                    minLength={5}
                    maxLength={100}
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                  />
                </Field>

                <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_13.5rem] sm:items-end">
                  <Field className="w-full">
                    <div className="flex w-full items-center justify-between gap-2">
                      <FieldLabel htmlFor="tag-input">
                        标签 <span className="text-destructive">*</span>
                      </FieldLabel>
                      <span className="font-mono text-xs text-muted-foreground tabular-nums">
                        {tags.length}/5
                      </span>
                    </div>
                    <AdminTagInput
                      id="tag-input"
                      tags={tags}
                      onChange={setTags}
                      max={5}
                      requireHash
                      prefixHashOnBadge
                      placeholder="#标签 回车"
                      maxPlaceholder="已达上限"
                      inputRef={tagInputRef}
                      onError={(msg) => setStatus({ text: msg, variant: "error" })}
                    />
                  </Field>

                  <Field className="w-full">
                    <FieldLabel>封面</FieldLabel>
                    <AdminImageUploadField
                      id="cover-image-input"
                      previewUrl={coverImage}
                      placeholderUrl={ADMIN_IMAGE_PLACEHOLDER}
                      onChangeUrl={setCoverImage}
                      endpoint="/api/upload/cover"
                      maxSize={COVER_IMAGE_MAX_SIZE}
                      variant="cover"
                      title="上传封面"
                      hint="可选"
                      removeLabel="移除封面"
                      supportsDragDrop={false}
                    />
                  </Field>
                </div>

                <Field className="w-full">
                  <div className="flex w-full flex-wrap items-center justify-between gap-2">
                    <FieldLabel htmlFor="a-content">
                      正文 <span className="text-destructive">*</span>
                    </FieldLabel>
                    <AdminMarkdownToolbar
                      actions={ARTICLE_TOOLBAR_ACTIONS}
                      onAction={(action) =>
                        applyMarkdownToolbarAction(
                          contentTextareaRef.current,
                          action,
                          setContent,
                          "block",
                        )
                      }
                      extraActions={
                        <Button
                          type="button"
                          id="btn-toggle-content-image"
                          variant={imagePanelOpen ? "secondary" : "ghost"}
                          size="xs"
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => setImagePanelOpen((prev) => !prev)}
                        >
                          <ImagesIcon className="size-3.5" />
                          <span>插图</span>
                        </Button>
                      }
                      onTogglePolish={() => void handleTogglePolish()}
                      polishActive={polishOpen}
                      polishButtonId="btn-polish"
                    />
                  </div>

                  <AdminMarkdownEditor
                    id="a-content"
                    name="content"
                    textareaRef={contentTextareaRef}
                    rows={10}
                    value={content}
                    onValueChange={setContent}
                    placeholder="Markdown 正文，支持直接粘贴图片"
                    required
                    minHeightClassName="min-h-48"
                    editorMinHeight="12rem"
                    editorMaxHeight="22rem"
                    onPaste={(event) => void handleClipboardPaste(event)}
                  />

                  <Collapsible open={imagePanelOpen} onOpenChange={setImagePanelOpen}>
                    <CollapsiblePanel>
                      <div className="mt-1.5 flex w-full flex-col gap-2.5 rounded-lg border bg-muted/20 p-3">
                        <Tabs defaultValue="paste">
                          <TabsList>
                            <TabsTab value="paste">
                              <ClipboardPasteIcon className="size-3.5" />
                              <span>粘贴</span>
                            </TabsTab>
                            <TabsTab value="url">
                              <Link2Icon className="size-3.5" />
                              <span>链接</span>
                            </TabsTab>
                          </TabsList>

                          <TabsPanel value="paste" className="mt-2.5 flex flex-col gap-2">
                            <div
                              id="paste-area"
                              tabIndex={0}
                              role="button"
                              aria-label="粘贴图片上传区域"
                              onClick={() =>
                                setPasteStatus({
                                  text: "复制图片后按 Ctrl+V 粘贴",
                                  variant: "info",
                                })
                              }
                              onPaste={(event) => void handleClipboardPaste(event)}
                              className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed px-3 py-2.5 text-center text-muted-foreground text-xs transition-colors hover:border-ring hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <ClipboardPasteIcon className="size-3.5 shrink-0" />
                              <span>选中此处按 Ctrl+V 粘贴图片</span>
                            </div>

                            {pasteProgress !== null && (
                              <Progress value={pasteProgress} max={100}>
                                <div className="flex items-center justify-between gap-2 text-xs">
                                  <ProgressLabel>上传中</ProgressLabel>
                                  <ProgressValue />
                                </div>
                                <ProgressTrack>
                                  <ProgressIndicator />
                                </ProgressTrack>
                              </Progress>
                            )}

                            {pasteStatus && (
                              <Alert id="paste-status" variant={pasteStatus.variant}>
                                <AlertDescription>{pasteStatus.text}</AlertDescription>
                              </Alert>
                            )}
                          </TabsPanel>

                          <TabsPanel value="url" className="mt-2.5 flex flex-col gap-2">
                            <div className="flex w-full items-center gap-2">
                              <Input
                                id="image-url-input"
                                size="sm"
                                type="url"
                                placeholder="https://example.com/image.jpg"
                                value={imageUrlValue}
                                onChange={(event) => {
                                  setImageUrlValue(event.target.value);
                                  setUrlValid(false);
                                }}
                              />
                              <Button
                                type="button"
                                id="btn-insert-url"
                                size="sm"
                                loading={urlValidating}
                                onClick={() => void handleValidateImageUrl()}
                              >
                                验证
                              </Button>
                            </div>

                            {urlPreviewSrc && (
                              <div
                                id="url-preview"
                                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2"
                              >
                                <div className="flex items-center gap-2">
                                  <img
                                    id="url-preview-img"
                                    src={urlPreviewSrc}
                                    alt="预览"
                                    className="size-9 rounded border object-cover"
                                  />
                                  <Badge
                                    id="url-preview-status"
                                    variant={
                                      urlValid ? "success" : urlValidating ? "secondary" : "error"
                                    }
                                  >
                                    {urlBadgeText || "验证中…"}
                                  </Badge>
                                </div>
                                <Button
                                  type="button"
                                  id="btn-confirm-url"
                                  size="xs"
                                  disabled={!urlValid}
                                  onClick={handleConfirmInsertUrl}
                                >
                                  插入
                                </Button>
                              </div>
                            )}

                            {urlStatus && (
                              <Alert id="url-status" variant={urlStatus.variant}>
                                <AlertDescription>{urlStatus.text}</AlertDescription>
                              </Alert>
                            )}
                          </TabsPanel>
                        </Tabs>

                        {contentImages.length > 0 && (
                          <div id="content-images-list" className="flex flex-wrap gap-1.5">
                            {contentImages.map((img) => (
                              <div
                                key={img.id}
                                className="flex items-center gap-1.5 rounded-md border bg-background px-1.5 py-0.5 text-xs"
                              >
                                <img
                                  src={img.url}
                                  alt={img.altText}
                                  className="size-5 rounded-xs object-cover"
                                />
                                <span className="max-w-32 truncate text-foreground">
                                  {img.label}
                                </span>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-xs"
                                  aria-label={`移除 ${img.label}`}
                                  onClick={() =>
                                    setContentImages((prev) =>
                                      prev.filter((item) => item.id !== img.id),
                                    )
                                  }
                                >
                                  <XIcon className="size-3" />
                                </Button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </CollapsiblePanel>
                  </Collapsible>

                  <AdminAiPolishPanel
                    open={polishOpen}
                    onOpenChange={setPolishOpen}
                    sourceContent={content}
                    presets={ARTICLE_POLISH_PRESETS}
                    customPlaceholder="自定义指令（可选）"
                    onApply={(polished) => {
                      setContent(polished);
                      setStatus({ text: "已应用润色", variant: "success" });
                      toastManager.add({ title: "已应用润色", type: "success" });
                    }}
                    ids={{
                      panel: "polish-options",
                      run: "btn-polish-run",
                      cancel: "btn-polish-cancel",
                      custom: "polish-custom",
                      status: "polish-status",
                      diff: "polish-diff",
                      apply: "btn-apply-polish",
                      discard: "btn-discard-polish",
                    }}
                  />
                </Field>
              </div>
            </DialogPanel>

            <DialogFooter className="px-5 py-3">
              <Button
                type="button"
                id="btn-cancel"
                size="sm"
                variant="outline"
                onClick={closeDialog}
              >
                取消
              </Button>
              <Button type="submit" size="sm" loading={saving}>
                保存
              </Button>
            </DialogFooter>
          </form>
        </DialogPopup>
      </Dialog>
    </div>
  );
}
