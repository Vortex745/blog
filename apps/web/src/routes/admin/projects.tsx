import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { readContentProjects } from "@blog/core";
import { resolveProjectLink } from "@blog/core/domain-types";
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
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "@blog/ui/ui/select";
import { EyeIcon, FolderKanbanIcon, GitBranchIcon, ImagesIcon } from "@blog/ui/icons";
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
import { buildPublicProjectHref, formatDate, type AdminProject } from "../../lib/admin-content";
import { useUndoableTags, useUndoableText } from "../../lib/admin-undo";
import { buildHead } from "../../lib/seo";
import { PROJECT_POLISH_PROMPTS, ensureLlmSettings } from "../../scripts/admin-ai-polish";
import { requestLlmChat } from "../../scripts/admin-llm";
import { COVER_IMAGE_MAX_SIZE } from "../../scripts/admin-upload";

export const Route = createFileRoute("/admin/projects")({
  head: () => buildHead({ title: "子衿的个人博客后台", description: "项目管理" }),
  loader: () => getAdminProjects(),
  component: AdminProjectsPage,
});

const PROJECT_CATEGORIES = [
  { value: "Web", label: "Web" },
  { value: "App", label: "App" },
  { value: "工具", label: "工具" },
  { value: "开源", label: "开源" },
  { value: "其他", label: "其他" },
] as const;

const PROJECT_TAG_LIMIT = 8;

const PROJECT_TOOLBAR_ACTIONS: readonly MarkdownToolbarAction[] = [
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

const PROJECT_POLISH_PRESETS: readonly PolishPresetItem[] = [
  { key: "polite", label: "润色", systemPrompt: PROJECT_POLISH_PROMPTS.polite },
  { key: "concise", label: "精简", systemPrompt: PROJECT_POLISH_PROMPTS.concise },
  { key: "expand", label: "扩写", systemPrompt: PROJECT_POLISH_PROMPTS.expand },
];

const README_SUMMARIZE_PROMPT =
  "你是一位技术文档摘要专家。请用简洁的中文总结以下项目 README 内容，概括项目的核心功能和定位（150字以内）。只输出总结内容，不要解释。如果不是中文项目名，保留英文原名。";

const getAdminProjects = createServerFn({ method: "GET" }).handler(async () => {
  const projects = await readContentProjects().catch(() => []);
  return {
    projects: projects.map((p) => ({
      id: p.id,
      publicId: p.publicId,
      title: p.title,
      category: p.category,
      tech: p.tech,
      url: p.url,
      githubUrl: p.githubUrl,
      description: p.description,
      imageData: p.imageData,
      date: p.date.toISOString(),
      updatedAt: p.updatedAt?.toISOString(),
    })),
  };
});

function splitProjectTags(value: string | undefined) {
  return (value || "")
    .split(/[,，]/)
    .map((item) => item.trim().replace(/^#+/, "").trim())
    .filter(Boolean);
}

function parseGithubUrl(url: string) {
  const href = resolveProjectLink(url)?.href;
  if (!href) return null;
  try {
    const parsed = new URL(href);
    if (parsed.hostname !== "github.com" && parsed.hostname !== "www.github.com") return null;
    const parts = parsed.pathname.split("/").filter(Boolean);
    if (parts.length < 2) return null;
    const repo = parts[1].replace(/\.git$/i, "");
    return repo ? { owner: parts[0], repo } : null;
  } catch {
    return null;
  }
}

type GithubRepoInfo = {
  name?: string;
  description?: string;
  readme_summary?: string;
  readme_cleaned?: string;
  html_url?: string;
  language?: string;
  topics?: string[];
};

async function fetchGithubRepo(owner: string, repo: string): Promise<GithubRepoInfo | null> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(
      `/api/github-repo?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(repo)}`,
      { signal: controller.signal, headers: { accept: "application/json" } },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { ok?: boolean; repo?: GithubRepoInfo };
    return data.ok ? (data.repo ?? null) : null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeout);
  }
}

function AdminProjectsPage() {
  const descRef = useRef<HTMLTextAreaElement | null>(null);
  const tagInputRef = useRef<HTMLInputElement | null>(null);
  const dialogSessionRef = useRef(0);
  const loaderData = Route.useLoaderData() as { projects: AdminProject[] };

  const [status, setStatus] = useState<StatusBanner | null>(null);
  const resource = useAdminListResource<AdminProject, "projects">({
    endpoint: "/api/projects",
    queryKey: "admin-projects",
    field: "projects",
    initialItems: loaderData.projects,
    onSaveError: (text) => setStatus({ text, variant: "error" }),
  });
  const projects = resource.items;

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const titleField = useUndoableText("");
  const [category, setCategory] = useState("");
  const techTagsField = useUndoableTags([]);
  const urlField = useUndoableText("");
  const githubUrlField = useUndoableText("");
  const descField = useUndoableText("");
  const title = titleField.value;
  const techTags = techTagsField.tags;
  const url = urlField.value;
  const description = descField.value;
  const [imageData, setImageData] = useState("");
  const [editorMode, setEditorMode] = useState<MarkdownEditorMode>("edit");
  const [polishOpen, setPolishOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewInitialTheme, setPreviewInitialTheme] = useState<PreviewTheme>("light");
  const [githubStatusText, setGithubStatusText] = useState("");
  const [saving, setSaving] = useState(false);
  const currentProject = editId !== null ? projects.find((p) => p.id === editId) : undefined;

  const contentImages = useAdminContentImages({
    textareaRef: descRef,
    getValue: descField.getValue,
    onValueChange: descField.commitDiscrete,
  });

  function resetForm() {
    dialogSessionRef.current += 1;
    setEditId(null);
    titleField.reset("");
    setCategory("");
    techTagsField.reset([]);
    urlField.reset("");
    githubUrlField.reset("");
    descField.reset("");
    setImageData("");
    setEditorMode("edit");
    setPolishOpen(false);
    setPreviewOpen(false);
    setPreviewInitialTheme("light");
    setGithubStatusText("");
    contentImages.reset();
  }

  function openPreview() {
    setPreviewInitialTheme(document.documentElement.classList.contains("dark") ? "dark" : "light");
    setPreviewOpen(true);
  }

  function openCreateDialog() {
    resetForm();
    setDialogOpen(true);
  }

  function openEditDialog(p: AdminProject) {
    resetForm();
    setEditId(p.id ?? null);
    titleField.reset(p.title || "");
    setCategory(p.category || "");
    techTagsField.reset(splitProjectTags(p.tech));
    urlField.reset(p.url || "");
    githubUrlField.reset(p.githubUrl || "");
    descField.reset(p.description || "");
    setImageData(p.imageData || "");
    setDialogOpen(true);
  }

  function closeDialog() {
    setDialogOpen(false);
    resetForm();
  }

  async function handleDelete(project: AdminProject, index: number) {
    if (!(await confirmDialog(`确定要删除项目 "${project.title}" 吗？`))) return;
    const latest = resource.getLatest();
    const targetIdx = project.id ? latest.findIndex((item) => item.id === project.id) : index;
    if (targetIdx < 0) return;
    const next = latest.slice();
    next.splice(targetIdx, 1);
    if (await resource.save(next)) {
      setStatus({ text: "已删除", variant: "success" });
      toastManager.add({ title: "项目已删除", type: "success" });
    }
  }

  async function handleGithubFill() {
    const sessionId = dialogSessionRef.current;
    const trimmed = githubUrlField.getValue().trim();
    if (!trimmed) {
      setStatus({ text: "请输入 GitHub 链接", variant: "error" });
      return;
    }
    const parsed = parseGithubUrl(trimmed);
    if (!parsed) {
      setStatus({
        text: "请输入有效的 GitHub 仓库链接，如 https://github.com/owner/repo",
        variant: "error",
      });
      return;
    }

    setGithubStatusText("获取中...");
    setStatus({ text: "正在获取仓库信息...", variant: "info" });

    const repo = await fetchGithubRepo(parsed.owner, parsed.repo);
    if (dialogSessionRef.current !== sessionId) return;
    if (!repo) {
      setGithubStatusText("");
      setStatus({ text: "无法获取仓库信息，请检查链接是否正确", variant: "error" });
      return;
    }

    if (!titleField.getValue().trim() && repo.name) titleField.commitDiscrete(repo.name);
    const descriptionWasEmpty = !descField.getValue().trim();
    const fallback = repo.readme_summary || repo.description || "";
    if (descriptionWasEmpty && fallback) descField.commitDiscrete(fallback);
    if (repo.html_url && repo.html_url !== githubUrlField.getValue().trim()) {
      githubUrlField.commitDiscrete(repo.html_url);
    }

    const nextTags = techTagsField.getTags().slice();
    if (repo.language && !nextTags.includes(repo.language) && nextTags.length < PROJECT_TAG_LIMIT) {
      nextTags.push(repo.language);
    }
    if (Array.isArray(repo.topics)) {
      for (const topic of repo.topics) {
        if (nextTags.length >= PROJECT_TAG_LIMIT) break;
        if (!nextTags.includes(topic)) nextTags.push(topic);
      }
    }
    techTagsField.commitTags(nextTags, nextTags.length >= PROJECT_TAG_LIMIT ? "" : undefined);
    setStatus({ text: "已自动填充仓库信息", variant: "success" });

    if (descriptionWasEmpty && repo.readme_cleaned && repo.readme_cleaned.length > 50) {
      const descBeforeSummary = descField.getValue();
      setGithubStatusText("AI 总结中...");
      setStatus({ text: "正在用 AI 总结 README 生成项目介绍...", variant: "info" });
      try {
        if (await ensureLlmSettings()) {
          if (dialogSessionRef.current !== sessionId) return;
          const summary = await requestLlmChat({
            messages: [
              { role: "system", content: README_SUMMARIZE_PROMPT },
              { role: "user", content: repo.readme_cleaned },
            ],
            temperature: 0.3,
            onSlow: () => {
              if (dialogSessionRef.current === sessionId) {
                setStatus({ text: "AI 响应较慢，请继续等待...", variant: "info" });
              }
            },
          });
          if (dialogSessionRef.current !== sessionId) return;
          if (summary && descField.getValue() === descBeforeSummary) {
            descField.commitDiscrete(summary);
            setStatus({ text: "已用 AI 生成项目介绍", variant: "success" });
          } else {
            setStatus({ text: "已使用基础 README 摘要", variant: "info" });
          }
        } else if (dialogSessionRef.current === sessionId) {
          setStatus({ text: "AI 未配置，已使用基础 README 摘要", variant: "info" });
        }
      } catch {
        if (dialogSessionRef.current === sessionId) {
          setStatus({ text: "AI 总结失败，已使用基础 README 摘要", variant: "info" });
        }
      }
    }

    if (dialogSessionRef.current === sessionId) setGithubStatusText("");
  }

  async function handleTogglePolish() {
    if (!description.trim()) {
      toastManager.add({ title: "请先填写项目介绍", type: "error" });
      setStatus({ text: "请先填写项目介绍", variant: "error" });
      if (editorMode === "preview") {
        setEditorMode("edit");
        requestAnimationFrame(() => descRef.current?.focus());
      } else {
        descRef.current?.focus();
      }
      return;
    }
    if (!(await ensureLlmSettings())) {
      toastManager.add({ title: "请先在 API 管理中配置 LLM API", type: "error" });
      setStatus({ text: "请先在 API 管理中配置 LLM API", variant: "error" });
      return;
    }
    setPolishOpen((prev) => !prev);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const trimmedTitle = title.trim();
    const trimmedCategory = category.trim();
    const trimmedUrl = url.trim();
    const trimmedGithubUrl = githubUrlField.getValue().trim();
    const trimmedDesc = description.trim();
    const tech = techTags.join(",");

    if (!trimmedTitle || !trimmedCategory || !trimmedDesc) {
      const msg = !trimmedTitle
        ? "请填写项目名称"
        : !trimmedCategory
          ? "请选择项目分类"
          : "请填写项目介绍";
      toastManager.add({ title: msg, type: "error" });
      setStatus({ text: "请填写所有必填项", variant: "error" });
      return;
    }
    if (!tech) {
      toastManager.add({ title: "请用 # 添加至少一个技术标签", type: "error" });
      setStatus({ text: "请用 # 添加至少一个技术标签", variant: "error" });
      tagInputRef.current?.focus();
      return;
    }

    setSaving(true);
    const now = new Date().toISOString();
    const next = resource.getLatest().slice();
    const targetIdx = editId !== null ? next.findIndex((item) => item.id === editId) : -1;

    const cleanProject = (existing?: AdminProject): AdminProject => ({
      id: existing?.id || Date.now().toString(36),
      publicId: existing?.publicId,
      title: trimmedTitle,
      category: trimmedCategory,
      tech,
      url: trimmedUrl,
      githubUrl: trimmedGithubUrl,
      description: trimmedDesc,
      imageData,
      date: existing?.date || now,
      updatedAt: now,
    });

    if (targetIdx >= 0) next[targetIdx] = cleanProject(next[targetIdx]);
    else next.push(cleanProject());

    const ok = await resource.save(next);
    setSaving(false);
    if (ok) {
      const msg = editId !== null ? "项目已保存" : "项目已添加";
      toastManager.add({ title: msg, type: "success" });
      setStatus({ text: msg, variant: "success" });
      closeDialog();
    }
  }

  return (
    <AdminCollectionPage
      heading="项目管理"
      countId="project-count"
      countLabel={`${projects.length} 个项目`}
      addLabel="添加项目"
      onAdd={openCreateDialog}
      status={status}
      emptyIcon={<FolderKanbanIcon />}
      emptyTitle="暂无项目"
      emptyDescription="点击右上角“添加项目”按钮创建第一个项目。"
      listId="project-list"
      rows={projects.map((p, index) => ({
        key: p.id ?? `${p.title}-${index}`,
        dateAttr: p.date || "",
        dateLabel: p.date ? formatDate(p.date, "iso") : "-",
        tags: [...splitProjectTags(p.tech), ...(p.category ? [p.category] : [])],
        title: p.title || "",
        excerpt: p.description?.substring(0, 140) || "",
        publicHref: buildPublicProjectHref(p, index),
        onEdit: () => openEditDialog(p),
        onDelete: () => void handleDelete(p, index),
      }))}
    >
      <Dialog
        open={dialogOpen}
        onOpenChange={(open) => {
          if (!open) closeDialog();
        }}
      >
        <DialogPopup
          id="project-modal"
          className={editorMode === "split" ? "max-w-5xl" : "max-w-3xl"}
        >
          <DialogHeader className="px-6 py-4">
            <DialogTitle id="modal-title" className="text-lg">
              {editId !== null ? "编辑项目" : "添加项目"}
            </DialogTitle>
          </DialogHeader>

          <form
            id="project-form"
            noValidate
            className="flex min-h-0 flex-1 flex-col"
            onSubmit={handleSubmit}
          >
            <DialogPanel className="px-6 py-4">
              <div className="flex flex-col gap-4">
                <div className="grid gap-4 sm:grid-cols-3">
                  <Field className="w-full sm:col-span-2">
                    <FieldLabel htmlFor="p-title">
                      名称 <span className="text-destructive">*</span>
                    </FieldLabel>
                    <Input
                      id="p-title"
                      name="title"
                      type="text"
                      placeholder="项目名称"
                      required
                      {...titleField.bind}
                    />
                  </Field>

                  <Field className="w-full">
                    <FieldLabel htmlFor="p-category">
                      分类 <span className="text-destructive">*</span>
                    </FieldLabel>
                    <Select
                      items={PROJECT_CATEGORIES}
                      value={category || null}
                      onValueChange={(nextValue) => setCategory(nextValue ?? "")}
                    >
                      <SelectTrigger id="p-category">
                        <SelectValue placeholder="选择" />
                      </SelectTrigger>
                      <SelectPopup>
                        {PROJECT_CATEGORIES.map((item) => (
                          <SelectItem key={item.value} value={item.value}>
                            {item.label}
                          </SelectItem>
                        ))}
                      </SelectPopup>
                    </Select>
                  </Field>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field className="w-full">
                    <FieldLabel htmlFor="p-github">GitHub</FieldLabel>
                    <div className="flex w-full items-center gap-2">
                      <Input
                        id="p-github"
                        name="github"
                        type="text"
                        placeholder="github.com/owner/repo"
                        {...githubUrlField.bind}
                      />
                      <Button
                        type="button"
                        id="btn-github-fill"
                        size="sm"
                        variant="outline"
                        loading={Boolean(githubStatusText)}
                        onClick={() => void handleGithubFill()}
                      >
                        <GitBranchIcon className="size-3.5" />
                        <span>{githubStatusText || "填充"}</span>
                      </Button>
                    </div>
                  </Field>

                  <Field className="w-full">
                    <FieldLabel htmlFor="p-url">链接</FieldLabel>
                    <Input
                      id="p-url"
                      name="url"
                      type="text"
                      placeholder="任意链接，可不填"
                      {...urlField.bind}
                    />
                  </Field>
                </div>

                <div className="grid gap-4 sm:grid-cols-2 sm:items-end">
                  <Field className="w-full">
                    <div className="flex w-full items-center justify-between gap-2">
                      <FieldLabel htmlFor="project-tag-input">
                        标签 <span className="text-destructive">*</span>
                      </FieldLabel>
                      <span className="font-mono text-xs text-muted-foreground tabular-nums">
                        {techTags.length}/{PROJECT_TAG_LIMIT}
                      </span>
                    </div>
                    <AdminTagInput
                      id="project-tag-input"
                      controller={techTagsField}
                      max={PROJECT_TAG_LIMIT}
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
                      id="p-image"
                      previewUrl={imageData}
                      onChangeUrl={setImageData}
                      endpoint="/api/upload/cover"
                      maxSize={COVER_IMAGE_MAX_SIZE}
                      variant="cover"
                      title="上传封面"
                      hint="可选"
                      removeLabel="移除封面"
                    />
                  </Field>
                </div>

                <Field className="w-full">
                  <div className="flex w-full flex-wrap items-center justify-between gap-2">
                    <FieldLabel htmlFor="p-desc">
                      介绍 <span className="text-destructive">*</span>
                    </FieldLabel>
                    <AdminMarkdownToolbar
                      actions={PROJECT_TOOLBAR_ACTIONS}
                      mode={editorMode}
                      onModeChange={setEditorMode}
                      onAction={(action, tableSize) =>
                        applyMarkdownToolbarAction(
                          descRef.current,
                          action,
                          descField.commitDiscrete,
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
                      polishButtonId="btn-polish-project"
                    />
                  </div>

                  <AdminMarkdownEditor
                    id="p-desc"
                    name="description"
                    textareaRef={descRef}
                    mode={editorMode}
                    rows={8}
                    value={description}
                    onChange={descField.onChange}
                    onDiscreteChange={descField.commitDiscrete}
                    onKeyDown={descField.onKeyDown}
                    placeholder="Markdown 简介，支持直接粘贴图片或表格"
                    required
                    editorMinHeight="11rem"
                    editorMaxHeight="20rem"
                    onPaste={(event) => void contentImages.handleClipboardPaste(event)}
                  />

                  <AdminContentImagePanel controller={contentImages} />

                  <AdminAiPolishPanel
                    open={polishOpen}
                    onOpenChange={setPolishOpen}
                    sourceContent={description}
                    presets={PROJECT_POLISH_PRESETS}
                    customPlaceholder="自定义指令（可选）"
                    onApply={(polished) => {
                      descField.commitDiscrete(polished);
                      if (editorMode !== "preview") {
                        requestAnimationFrame(() => descRef.current?.focus());
                      }
                      toastManager.add({ title: "已应用润色", type: "success" });
                    }}
                    ids={{
                      panel: "project-polish-options",
                      run: "btn-project-polish-run",
                      cancel: "btn-project-polish-cancel",
                      custom: "project-polish-custom",
                      status: "project-polish-status",
                      diff: "project-polish-diff",
                      apply: "btn-project-polish-apply",
                      discard: "btn-project-polish-discard",
                    }}
                  />
                </Field>
              </div>
            </DialogPanel>

            <DialogFooter className="px-6 py-3.5 sm:justify-between">
              <Button
                type="button"
                id="btn-preview-project"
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
              kind: "project",
              title,
              cover: imageData,
              category,
              techTags,
              githubUrl: githubUrlField.value,
              url,
              description,
              date: currentProject?.date,
            }}
          />
        </DialogPopup>
      </Dialog>
    </AdminCollectionPage>
  );
}
