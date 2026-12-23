import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { readContentArticles } from "@blog/core";
import { confirmDialog, toastManager } from "@blog/ui";
import { Button } from "@blog/ui/ui/button";
import {
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@blog/ui/ui/dialog";
import { Field, FieldLabel } from "@blog/ui/ui/field";
import { Input } from "@blog/ui/ui/input";
import { EyeIcon, ImagesIcon, NewspaperIcon } from "@blog/ui/icons";
import { useRef, useState } from "react";
import {
  AdminAiPolishPanel,
  type PolishPresetItem,
} from "../../components/admin/AdminAiPolishPanel";
import { AdminCollectionPage } from "../../components/admin/AdminCollectionPage";
import {
  AdminContentImagePanel,
  useAdminContentImages,
} from "../../components/admin/AdminContentImagePanel";
import {
  AdminContentPreviewDialog,
  type PreviewTheme,
} from "../../components/admin/AdminContentPreviewDialog";
import { AdminImageUploadField } from "../../components/admin/AdminImageUploadField";
import {
  AdminMarkdownEditor,
  AdminMarkdownToolbar,
  applyMarkdownToolbarAction,
  type MarkdownEditorMode,
  type MarkdownToolbarAction,
} from "../../components/admin/AdminMarkdownEditor";
import { AdminTagInput } from "../../components/admin/AdminTagInput";
import { useAdminListResource, type StatusBanner } from "../../components/admin/useAdminResource";
import { buildPublicArticleHref, formatDate, type AdminArticle } from "../../lib/admin-content";
import { useUndoableTags, useUndoableText } from "../../lib/admin-undo";
import { buildHead } from "../../lib/seo";
import { PRESET_PROMPTS, ensureLlmSettings } from "../../scripts/admin-ai-polish";
import { COVER_IMAGE_MAX_SIZE } from "../../scripts/admin-upload";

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
      publicId: a.publicId,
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
  const navigate = useNavigate();
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const tagInputRef = useRef<HTMLInputElement | null>(null);
  const contentTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const loaderData = Route.useLoaderData() as { articles: AdminArticle[] };

  const [status, setStatus] = useState<StatusBanner | null>(null);
  const resource = useAdminListResource<AdminArticle, "articles">({
    endpoint: "/api/articles",
    queryKey: "admin-articles",
    field: "articles",
    initialItems: loaderData.articles,
    onSaveError: (text) => setStatus({ text, variant: "error" }),
  });
  const articles = resource.items;

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const titleField = useUndoableText("");
  const [coverImage, setCoverImage] = useState("");
  const tagsField = useUndoableTags([]);
  const contentField = useUndoableText("");
  const title = titleField.value;
  const tags = tagsField.tags;
  const content = contentField.value;
  const [editorMode, setEditorMode] = useState<MarkdownEditorMode>("edit");
  const [polishOpen, setPolishOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewInitialTheme, setPreviewInitialTheme] = useState<PreviewTheme>("light");
  const [saving, setSaving] = useState(false);
  const currentArticle = editId !== null ? articles.find((a) => a.id === editId) : undefined;

  const contentImages = useAdminContentImages({
    textareaRef: contentTextareaRef,
    getValue: contentField.getValue,
    onValueChange: contentField.commitDiscrete,
  });

  function resetModalState() {
    setEditId(null);
    titleField.reset("");
    setCoverImage("");
    tagsField.reset([]);
    contentField.reset("");
    setEditorMode("edit");
    setPolishOpen(false);
    setPreviewOpen(false);
    setPreviewInitialTheme("light");
    contentImages.reset();
  }

  function openPreview() {
    setPreviewInitialTheme(document.documentElement.classList.contains("dark") ? "dark" : "light");
    setPreviewOpen(true);
  }

  function openCreateDialog() {
    resetModalState();
    setDialogOpen(true);
  }

  function openEditDialog(article: AdminArticle) {
    resetModalState();
    setEditId(article.id ?? null);
    titleField.reset(article.title || "");
    setCoverImage(article.coverImage || "");
    tagsField.reset(
      Array.isArray(article.tags)
        ? article.tags.map((t) => String(t).trim().replace(/^#+/, "").trim()).filter(Boolean)
        : [],
    );
    contentField.reset(article.content || "");
    setDialogOpen(true);
  }

  function closeDialog() {
    setDialogOpen(false);
    resetModalState();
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
      if (go) void navigate({ to: "/admin/api" });
      return;
    }
    setPolishOpen((prev) => !prev);
  }

  async function handleDelete(article: AdminArticle, index: number) {
    if (!(await confirmDialog("确定要删除这篇文章吗？"))) return;
    const latest = resource.getLatest();
    const targetIdx = article.id ? latest.findIndex((item) => item.id === article.id) : index;
    if (targetIdx < 0) return;
    const next = latest.slice();
    next.splice(targetIdx, 1);
    if (await resource.save(next)) {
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
      if (editorMode === "preview") {
        setEditorMode("edit");
        requestAnimationFrame(() => contentTextareaRef.current?.focus());
      } else {
        contentTextareaRef.current?.focus();
      }
      return;
    }
    if (tags.length === 0) {
      toastManager.add({ title: "请至少添加一个标签", type: "error" });
      setStatus({ text: "请至少添加一个标签", variant: "error" });
      tagInputRef.current?.focus();
      return;
    }

    setSaving(true);
    const now = new Date().toISOString();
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
      date: now,
    };

    const next = resource.getLatest().slice();
    const targetIdx = editId !== null ? next.findIndex((item) => item.id === editId) : -1;
    let successMessage = "文章已添加并同步";
    if (targetIdx >= 0) {
      const existing = next[targetIdx];
      next[targetIdx] = {
        ...existing,
        ...article,
        id: existing.id,
        publicId: existing.publicId,
        date: existing.date || now,
        updatedAt: now,
      };
      successMessage = "文章已更新并同步";
    } else {
      next.unshift(article);
    }

    const synced = await resource.save(next);
    setSaving(false);
    if (synced) {
      toastManager.add({ title: successMessage, type: "success" });
      setStatus({ text: successMessage, variant: "success" });
      closeDialog();
    }
  }

  return (
    <AdminCollectionPage
      heading="文章管理"
      countId="article-count"
      countLabel={`${articles.length} 篇文章`}
      addLabel="添加文章"
      onAdd={openCreateDialog}
      status={status}
      emptyIcon={<NewspaperIcon />}
      emptyTitle="暂无文章"
      emptyDescription="点击右上角“添加文章”按钮开始写作。"
      listId="article-list"
      rows={articles.map((article, index) => ({
        key: article.id ?? `${article.title}-${index}`,
        dateAttr: article.date || "",
        dateLabel: formatDate(article.date, "iso"),
        tags: Array.isArray(article.tags) ? article.tags : [],
        title: article.title || "",
        excerpt: (article.content?.substring(0, 140) || "").replace(/\n/g, " "),
        publicHref: buildPublicArticleHref(article, index),
        onEdit: () => openEditDialog(article),
        onDelete: () => void handleDelete(article, index),
      }))}
    >
      <Dialog
        open={dialogOpen}
        onOpenChange={(open) => {
          if (!open) closeDialog();
        }}
      >
        <DialogPopup
          id="article-modal"
          className={editorMode === "split" ? "max-w-5xl" : "max-w-3xl"}
        >
          <DialogHeader className="px-5 py-3.5">
            <DialogTitle id="modal-title" className="text-lg">
              {editId !== null ? "编辑文章" : "添加文章"}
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
                    {...titleField.bind}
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
                      controller={tagsField}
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
                      mode={editorMode}
                      onModeChange={setEditorMode}
                      onAction={(action, tableSize) =>
                        applyMarkdownToolbarAction(
                          contentTextareaRef.current,
                          action,
                          contentField.commitDiscrete,
                          "block",
                          tableSize,
                        )
                      }
                      extraActions={
                        <Button
                          type="button"
                          id="btn-toggle-content-image"
                          variant={contentImages.panelOpen ? "secondary" : "ghost"}
                          size="xs"
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => contentImages.setPanelOpen((prev) => !prev)}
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
                    mode={editorMode}
                    rows={10}
                    value={content}
                    onChange={contentField.onChange}
                    onDiscreteChange={contentField.commitDiscrete}
                    onKeyDown={contentField.onKeyDown}
                    placeholder="Markdown 正文，支持直接粘贴图片或表格"
                    required
                    editorMinHeight="12rem"
                    editorMaxHeight="22rem"
                    onPaste={(event) => void contentImages.handleClipboardPaste(event)}
                  />

                  <AdminContentImagePanel controller={contentImages} />

                  <AdminAiPolishPanel
                    open={polishOpen}
                    onOpenChange={setPolishOpen}
                    sourceContent={content}
                    presets={ARTICLE_POLISH_PRESETS}
                    customPlaceholder="自定义指令（可选）"
                    onApply={(polished) => {
                      contentField.commitDiscrete(polished);
                      if (editorMode !== "preview") {
                        requestAnimationFrame(() => contentTextareaRef.current?.focus());
                      }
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

            <DialogFooter className="px-5 py-3 sm:justify-between">
              <Button
                type="button"
                id="btn-preview-article"
                size="sm"
                variant="outline"
                onClick={openPreview}
              >
                <EyeIcon className="size-3.5" />
                <span>预览</span>
              </Button>
              <div className="flex flex-col-reverse gap-2 sm:flex-row">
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
              </div>
            </DialogFooter>
          </form>

          <AdminContentPreviewDialog
            open={previewOpen}
            onOpenChange={setPreviewOpen}
            initialTheme={previewInitialTheme}
            target={{
              kind: "article",
              title,
              cover: coverImage,
              tags,
              content,
              date: currentArticle?.date,
              updatedAt: currentArticle?.updatedAt,
            }}
          />
        </DialogPopup>
      </Dialog>
    </AdminCollectionPage>
  );
}
