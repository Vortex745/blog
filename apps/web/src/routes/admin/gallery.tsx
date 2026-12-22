import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { readContentGallery } from "@blog/core";
import { confirmDialog, toastManager } from "@blog/ui";
import { Alert, AlertDescription } from "@blog/ui/ui/alert";
import { Badge } from "@blog/ui/ui/badge";
import { Button } from "@blog/ui/ui/button";
import { Card, CardFooter, CardHeader, CardPanel, CardTitle } from "@blog/ui/ui/card";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@blog/ui/ui/dialog";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@blog/ui/ui/empty";
import { Field, FieldDescription, FieldLabel } from "@blog/ui/ui/field";
import { Input } from "@blog/ui/ui/input";
import {
  Progress,
  ProgressIndicator,
  ProgressLabel,
  ProgressTrack,
  ProgressValue,
} from "@blog/ui/ui/progress";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@blog/ui/ui/tabs";
import { EyeIcon, ImagesIcon, Link2Icon, Trash2Icon, UploadIcon } from "@blog/ui/icons";
import { useCallback, useRef, useState } from "react";
import { useAdminListResource, type StatusBanner } from "../../components/admin/useAdminResource";
import { useImageUrlValidator } from "../../components/admin/useImageUrlValidator";
import { formatDate } from "../../lib/admin-content";
import { useUndoableText } from "../../lib/admin-undo";
import { buildHead } from "../../lib/seo";
import {
  COVER_IMAGE_MAX_SIZE,
  formatBytes,
  IMAGE_ACCEPT_TYPES,
  uploadImageWithProgress,
  validateImageFile,
} from "../../scripts/admin-upload";

export const Route = createFileRoute("/admin/gallery")({
  head: () => buildHead({ title: "子衿的个人博客后台", description: "图库管理" }),
  loader: () => getAdminGallery(),
  component: AdminGalleryPage,
});

type GalleryItem = {
  id?: string;
  imageData?: string;
  url?: string;
  title?: string;
  name?: string;
  filename?: string;
  size?: number;
  type?: string;
  source?: string;
  date?: string;
  downloadCount?: number;
};

type UploadProgressRow = {
  id: string;
  filename: string;
  percent: number;
};

const getAdminGallery = createServerFn({ method: "GET" }).handler(async () => {
  const gallery = await readContentGallery().catch(() => []);
  return {
    gallery: gallery.map((g) => ({
      id: g.id,
      imageData: g.imageData,
      title: g.title,
      name: g.title,
      filename: g.title,
      size: 0,
      type: "image/unknown",
      source: "sqlite",
      date: g.date.toISOString(),
      downloadCount: 0,
    })),
  };
});

function resolveGalleryImageSrc(
  item: Pick<GalleryItem, "imageData" | "url"> | null | undefined,
): string {
  return String(item?.imageData || item?.url || "").trim();
}

function stripFileExtension(value: string | undefined) {
  return String(value || "").replace(/\.[a-z0-9]{2,5}$/i, "");
}

function normalizeTitle(value: string | undefined, fallback: string | undefined) {
  return String(value || "").trim() || String(fallback || "未命名图片").trim();
}

function getConfiguredUploadTitle(file: File, baseTitle: string, index: number, total: number) {
  const title = normalizeTitle(baseTitle, stripFileExtension(file.name));
  return total > 1 ? `${title} ${index + 1}` : title;
}

function getUrlFallbackTitle(url: string) {
  try {
    const pathname = new URL(url).pathname;
    const filename = decodeURIComponent(pathname.split("/").filter(Boolean).pop() || "");
    return stripFileExtension(filename) || "链接图片";
  } catch {
    return "链接图片";
  }
}

function AdminGalleryPage() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadNameInputRef = useRef<HTMLInputElement | null>(null);
  const timersRef = useRef<Set<number>>(new Set());
  const loaderData = Route.useLoaderData() as { gallery: GalleryItem[] };

  const [uploadStatus, setUploadStatus] = useState<StatusBanner | null>(null);
  const resource = useAdminListResource<GalleryItem, "gallery">({
    endpoint: "/api/gallery",
    queryKey: "admin-gallery",
    field: "gallery",
    initialItems: loaderData.gallery,
    onSaveError: (text) => setUploadStatus({ text, variant: "error" }),
  });
  const gallery = resource.items;

  const [dragOver, setDragOver] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<UploadProgressRow[]>([]);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const uploadBaseNameField = useUndoableText("");
  const uploadBaseName = uploadBaseNameField.value;

  const urlTitleField = useUndoableText("");
  const urlTitle = urlTitleField.value;
  const urlValidator = useImageUrlValidator("图片链接验证通过，可以导入");
  const [importingUrl, setImportingUrl] = useState(false);
  const [previewItem, setPreviewItem] = useState<GalleryItem | null>(null);

  function scheduleTimer(callback: () => void, ms: number) {
    const id = window.setTimeout(() => {
      timersRef.current.delete(id);
      callback();
    }, ms);
    timersRef.current.add(id);
  }

  const pageRef = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    const timers = timersRef.current;
    return () => {
      for (const id of timers) window.clearTimeout(id);
      timers.clear();
    };
  }, []);

  function handleLocalFiles(files: File[]) {
    const validFiles: File[] = [];
    let firstError = "";
    for (const file of files) {
      const check = validateImageFile(file, COVER_IMAGE_MAX_SIZE);
      if (check.valid) {
        validFiles.push(file);
      } else if (!firstError) {
        firstError =
          check.reason === "type"
            ? "仅支持 JPG、PNG、GIF、WebP、BMP、TIFF 图片"
            : `文件过大 (${check.sizeMb}MB)，上限 ${check.maxSizeMb}MB`;
      }
    }
    if (validFiles.length === 0) {
      const msg = firstError || "请选择图片文件";
      setUploadStatus({ text: msg, variant: "error" });
      toastManager.add({ title: msg, type: "error" });
      return;
    }
    if (firstError) {
      toastManager.add({ title: `已跳过不支持的文件：${firstError}`, type: "error" });
    }
    setPendingFiles(validFiles);
    uploadBaseNameField.reset(
      validFiles.length === 1 ? stripFileExtension(validFiles[0]?.name) : "",
    );
    scheduleTimer(() => {
      uploadNameInputRef.current?.focus();
      uploadNameInputRef.current?.select();
    }, 30);
  }

  function closeUploadNameModal() {
    setPendingFiles([]);
    uploadBaseNameField.reset("");
  }

  async function uploadGalleryImage(file: File, title: string, currentList: GalleryItem[]) {
    const rowId = "upload-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6);
    setUploadProgress((prev) => [...prev, { id: rowId, filename: file.name, percent: 0 }]);

    try {
      const image = await uploadImageWithProgress("/api/upload/content", file, (percent) => {
        setUploadProgress((prev) =>
          prev.map((row) => (row.id === rowId ? { ...row, percent } : row)),
        );
      });
      setUploadProgress((prev) =>
        prev.map((row) => (row.id === rowId ? { ...row, percent: 100 } : row)),
      );
      scheduleTimer(() => {
        setUploadProgress((prev) => prev.filter((row) => row.id !== rowId));
      }, 800);

      const item: GalleryItem = {
        id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
        imageData: image.url,
        title,
        name: title,
        filename: file.name,
        size: file.size,
        type: file.type,
        source: "local",
        date: new Date().toISOString(),
        downloadCount: 0,
      };
      const updated = await resource.save([item, ...currentList]);
      if (updated) {
        setUploadStatus({ text: `「${title}」上传成功`, variant: "success" });
        toastManager.add({ title: `「${title}」上传成功`, type: "success" });
      }
      return updated;
    } catch (err) {
      setUploadProgress((prev) => prev.filter((row) => row.id !== rowId));
      const msg = err instanceof Error ? err.message : "上传失败";
      setUploadStatus({ text: msg, variant: "error" });
      toastManager.add({ title: msg, type: "error" });
      return null;
    }
  }

  async function confirmLocalUpload() {
    const files = pendingFiles.slice();
    if (files.length === 0) return;

    const baseTitle = uploadBaseName.trim();
    if (!baseTitle) {
      setUploadStatus({ text: "请输入图片名称", variant: "error" });
      toastManager.add({ title: "请输入图片名称", type: "error" });
      uploadNameInputRef.current?.focus();
      return;
    }

    closeUploadNameModal();
    let latestGallery = resource.getLatest().slice();
    for (const [index, file] of files.entries()) {
      const updated = await uploadGalleryImage(
        file,
        getConfiguredUploadTitle(file, baseTitle, index, files.length),
        latestGallery,
      );
      if (updated) latestGallery = updated;
    }
  }

  async function handleConfirmUrlImport() {
    const trimmed = urlValidator.getValue().trim();
    if (!trimmed || !urlValidator.valid || importingUrl) return;

    setImportingUrl(true);
    const title = normalizeTitle(urlTitle, getUrlFallbackTitle(trimmed));
    const item: GalleryItem = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
      imageData: trimmed,
      title,
      name: title,
      filename: getUrlFallbackTitle(trimmed),
      size: 0,
      type: "image/unknown",
      source: "url",
      date: new Date().toISOString(),
      downloadCount: 0,
    };

    const updated = await resource.save([item, ...resource.getLatest()]);
    setImportingUrl(false);
    if (updated) {
      urlTitleField.reset("");
      urlValidator.resetAll({ text: "图片导入成功", variant: "success" });
      toastManager.add({ title: "图片导入成功", type: "success" });
    }
  }

  async function handleDelete(target: GalleryItem, index: number) {
    const displayName = normalizeTitle(target.title, stripFileExtension(target.name));
    if (!(await confirmDialog(`确定要删除「${displayName}」吗？`))) return;

    const latest = resource.getLatest();
    const targetIdx = target.id ? latest.findIndex((item) => item.id === target.id) : index;
    if (targetIdx < 0) return;
    const next = latest.slice();
    next.splice(targetIdx, 1);
    if (await resource.save(next)) {
      setUploadStatus({ text: "图片已删除", variant: "success" });
      toastManager.add({ title: "图片已删除", type: "success" });
    }
  }

  return (
    <div ref={pageRef} className="flex flex-col gap-6">
      <h1 className="font-heading text-2xl font-semibold tracking-tight text-foreground">
        图库管理
      </h1>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">上传图片</CardTitle>
        </CardHeader>
        <CardPanel>
          <Tabs defaultValue="local">
            <TabsList>
              <TabsTab value="local">
                <UploadIcon className="size-3.5" />
                <span>本地上传</span>
              </TabsTab>
              <TabsTab value="url">
                <Link2Icon className="size-3.5" />
                <span>图床链接</span>
              </TabsTab>
            </TabsList>

            <TabsPanel value="local" className="mt-4 flex flex-col gap-4">
              <div
                id="drop-zone"
                role="button"
                tabIndex={0}
                onClick={() => fileInputRef.current?.click()}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                onDragOver={(event) => {
                  event.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(event) => {
                  event.preventDefault();
                  setDragOver(false);
                  handleLocalFiles(Array.from(event.dataTransfer.files || []));
                }}
                className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed py-10 text-center transition-colors hover:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  dragOver ? "border-ring bg-accent/40" : ""
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  id="local-file-input"
                  accept={IMAGE_ACCEPT_TYPES.join(",")}
                  multiple
                  className="sr-only"
                  onChange={(event) => {
                    const files = Array.from(event.target.files || []);
                    if (files.length > 0) handleLocalFiles(files);
                    event.target.value = "";
                  }}
                />
                <UploadIcon className="size-7 text-muted-foreground" />
                <span className="font-medium text-sm text-foreground">点击或拖拽图片到此处</span>
                <span className="text-muted-foreground text-xs">单张最大 32MB</span>
              </div>

              {uploadProgress.length > 0 && (
                <div id="upload-progress-list" className="flex flex-col gap-2">
                  {uploadProgress.map((item) => (
                    <Progress key={item.id} value={item.percent} max={100}>
                      <div className="flex items-center justify-between gap-2">
                        <ProgressLabel className="truncate">{item.filename}</ProgressLabel>
                        <ProgressValue />
                      </div>
                      <ProgressTrack>
                        <ProgressIndicator />
                      </ProgressTrack>
                    </Progress>
                  ))}
                </div>
              )}

              {uploadStatus && (
                <Alert id="upload-status" variant={uploadStatus.variant}>
                  <AlertDescription>{uploadStatus.text}</AlertDescription>
                </Alert>
              )}
            </TabsPanel>

            <TabsPanel value="url" className="mt-4 flex flex-col gap-4">
              <Field className="w-full">
                <FieldLabel htmlFor="gallery-url-title-input">图片标题</FieldLabel>
                <Input
                  id="gallery-url-title-input"
                  type="text"
                  placeholder="为这张图片添加标题"
                  {...urlTitleField.bind}
                />
              </Field>

              <Field className="w-full">
                <FieldLabel htmlFor="gallery-url-input">图片链接</FieldLabel>
                <div className="flex w-full items-center gap-2">
                  <Input
                    id="gallery-url-input"
                    type="url"
                    placeholder="输入图片 URL，如 https://example.com/image.jpg"
                    value={urlValidator.value}
                    onChange={urlValidator.onInputChange}
                    onKeyDown={urlValidator.onInputKeyDown}
                  />
                  <Button
                    type="button"
                    id="btn-add-url"
                    loading={urlValidator.validating}
                    onClick={() => void urlValidator.validate()}
                  >
                    添加
                  </Button>
                </div>
              </Field>

              {urlValidator.showPreviewRow && (
                <div
                  id="url-import-preview"
                  className="flex flex-wrap items-center justify-between gap-4 rounded-xl border p-4"
                >
                  <div className="flex items-center gap-3">
                    {urlValidator.previewSrc && (
                      <img
                        id="url-import-img"
                        src={urlValidator.previewSrc}
                        alt="预览"
                        className="size-16 rounded-lg border object-cover"
                      />
                    )}
                    <Badge
                      id="url-import-status"
                      variant={
                        urlValidator.valid
                          ? "success"
                          : urlValidator.validating
                            ? "secondary"
                            : "error"
                      }
                    >
                      {urlValidator.badgeText || "验证中..."}
                    </Badge>
                  </div>
                  <Button
                    type="button"
                    id="btn-confirm-import"
                    size="sm"
                    loading={importingUrl}
                    disabled={!urlValidator.valid}
                    onClick={() => void handleConfirmUrlImport()}
                  >
                    确认导入
                  </Button>
                </div>
              )}

              {urlValidator.status && (
                <Alert id="url-import-status-msg" variant={urlValidator.status.variant}>
                  <AlertDescription>{urlValidator.status.text}</AlertDescription>
                </Alert>
              )}
            </TabsPanel>
          </Tabs>
        </CardPanel>
      </Card>

      <section className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-heading text-base font-semibold tracking-tight text-foreground">
            图片列表
          </h2>
          <Badge id="image-count" variant="secondary">
            {gallery.length} 张图片
          </Badge>
        </div>

        {gallery.length === 0 ? (
          <div className="rounded-2xl border bg-card py-12">
            <Empty>
              <EmptyMedia variant="icon">
                <ImagesIcon />
              </EmptyMedia>
              <EmptyHeader>
                <EmptyTitle>暂无图片</EmptyTitle>
                <EmptyDescription>使用上方上传功能添加本地图片或导入图床链接。</EmptyDescription>
              </EmptyHeader>
            </Empty>
          </div>
        ) : (
          <div
            id="gallery-grid"
            className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
          >
            {gallery.map((img, index) => {
              const title = normalizeTitle(img.title, stripFileExtension(img.name));
              const fileLabel = img.filename || img.name || title;
              const src = resolveGalleryImageSrc(img);
              return (
                <Card key={img.id ?? `${title}-${index}`} className="overflow-hidden">
                  <div className="aspect-[4/3] w-full overflow-hidden border-b bg-muted/40">
                    <img
                      src={src || undefined}
                      alt={title}
                      loading="lazy"
                      className="size-full object-cover"
                    />
                  </div>
                  <CardPanel className="flex flex-col gap-1 p-3">
                    <div className="truncate font-medium text-sm text-foreground" title={title}>
                      {title}
                    </div>
                    <div className="truncate text-muted-foreground text-xs">
                      {fileLabel}
                      {img.date ? ` · ${formatDate(img.date, "iso")}` : ""}
                      {Number(img.size) > 0 ? ` · ${formatBytes(img.size)}` : ""}
                    </div>
                  </CardPanel>
                  <CardFooter className="justify-end gap-1.5 border-t px-3 py-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-xs"
                      aria-label={`预览 ${title}`}
                      title="预览"
                      onClick={() => setPreviewItem(img)}
                    >
                      <EyeIcon className="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="destructive-outline"
                      size="icon-xs"
                      data-action="delete"
                      aria-label={`删除 ${title}`}
                      title="删除"
                      onClick={() => void handleDelete(img, index)}
                    >
                      <Trash2Icon className="size-3.5" />
                    </Button>
                  </CardFooter>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      <Dialog
        open={previewItem !== null}
        onOpenChange={(open) => {
          if (!open) setPreviewItem(null);
        }}
      >
        <DialogPopup id="preview-modal" className="max-w-3xl">
          <DialogHeader>
            <DialogTitle id="preview-name">
              {previewItem
                ? normalizeTitle(previewItem.title, stripFileExtension(previewItem.name))
                : ""}
            </DialogTitle>
            <DialogDescription id="preview-size">
              {previewItem
                ? [
                    previewItem.date ? `上传于 ${formatDate(previewItem.date, "iso")}` : "",
                    Number(previewItem.size) > 0 ? formatBytes(previewItem.size) : "",
                  ]
                    .filter(Boolean)
                    .join(" · ")
                : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogPanel>
            {previewItem && (
              <img
                id="preview-img"
                src={resolveGalleryImageSrc(previewItem) || undefined}
                alt="预览"
                className="max-h-[65vh] w-full rounded-xl object-contain"
              />
            )}
          </DialogPanel>
        </DialogPopup>
      </Dialog>

      <Dialog
        open={pendingFiles.length > 0}
        onOpenChange={(open) => {
          if (!open) closeUploadNameModal();
        }}
      >
        <DialogPopup id="upload-name-modal" className="max-w-md">
          <DialogHeader>
            <DialogTitle>配置图片名称</DialogTitle>
            <DialogDescription id="upload-name-summary">
              {pendingFiles.length > 1
                ? `已选择 ${pendingFiles.length} 张图片`
                : `已选择 ${pendingFiles[0]?.name || "图片"}`}
            </DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <Field className="w-full">
              <FieldLabel htmlFor="upload-name-input">图片名称</FieldLabel>
              <Input
                ref={uploadNameInputRef}
                id="upload-name-input"
                type="text"
                maxLength={80}
                autoComplete="off"
                value={uploadBaseName}
                onChange={uploadBaseNameField.onChange}
                onKeyDown={(event) => {
                  uploadBaseNameField.handleKeyDown(event);
                  if (event.defaultPrevented) return;
                  if (event.nativeEvent.isComposing || event.keyCode === 229) return;
                  if (event.key === "Enter") {
                    event.preventDefault();
                    void confirmLocalUpload();
                  }
                }}
              />
              <FieldDescription>多张图片会按输入名称自动追加序号。</FieldDescription>
            </Field>
          </DialogPanel>
          <DialogFooter>
            <Button
              type="button"
              id="btn-cancel-upload-name"
              variant="outline"
              onClick={closeUploadNameModal}
            >
              取消
            </Button>
            <Button
              type="button"
              id="btn-confirm-upload-name"
              onClick={() => void confirmLocalUpload()}
            >
              确认上传
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </div>
  );
}
