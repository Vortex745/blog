import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { readContentGallery } from "@blog/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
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
import { useRef, useState } from "react";
import { useUndoableText } from "../../lib/admin-undo";
import { buildHead } from "../../lib/seo";
import { uploadImageWithProgress, validateImageUrl } from "../../scripts/admin-upload";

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

type GalleryResponse = { ok: boolean; gallery?: GalleryItem[]; message?: string };

type StatusBanner = {
  text: string;
  variant: "info" | "success" | "error";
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

function formatFileSize(bytes?: number) {
  const size = bytes ?? 0;
  if (size < 1024) return size + " B";
  if (size < 1024 * 1024) return (size / 1024).toFixed(1) + " KB";
  return (size / 1024 / 1024).toFixed(1) + " MB";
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
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadNameInputRef = useRef<HTMLInputElement | null>(null);
  const urlValidateSeqRef = useRef(0);

  const galleryQuery = useQuery({
    queryKey: ["admin-gallery"],
    queryFn: async (): Promise<{ gallery: GalleryItem[] }> => {
      const response = await fetch("/api/gallery", { cache: "no-store" });
      const data = (await response.json()) as GalleryResponse;
      return { gallery: Array.isArray(data.gallery) ? data.gallery : [] };
    },
    initialData: Route.useLoaderData() as { gallery: GalleryItem[] },
    staleTime: 0,
  });

  const gallery = galleryQuery.data?.gallery ?? [];

  const [dragOver, setDragOver] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<UploadProgressRow[]>([]);
  const [uploadStatus, setUploadStatus] = useState<StatusBanner | null>(null);

  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const uploadBaseNameField = useUndoableText("");
  const uploadBaseName = uploadBaseNameField.value;

  const urlTitleField = useUndoableText("");
  const urlValueField = useUndoableText("");
  const urlTitle = urlTitleField.value;
  const urlValue = urlValueField.value;
  const [urlPreviewSrc, setUrlPreviewSrc] = useState("");
  const [urlValidating, setUrlValidating] = useState(false);
  const [urlValid, setUrlValid] = useState(false);
  const [urlBadgeText, setUrlBadgeText] = useState("");
  const [urlStatus, setUrlStatus] = useState<StatusBanner | null>(null);

  // Lightbox preview dialog
  const [previewItem, setPreviewItem] = useState<GalleryItem | null>(null);

  async function saveGallery(next: GalleryItem[]): Promise<GalleryItem[] | null> {
    try {
      const response = await fetch("/api/gallery", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ gallery: next }),
      });
      const result = (await response.json().catch(() => ({}))) as GalleryResponse;
      if (!response.ok || !result.ok) {
        throw new Error(result.message || "云端同步失败");
      }
      const normalized = Array.isArray(result.gallery) ? result.gallery : next;
      queryClient.setQueryData(["admin-gallery"], { gallery: normalized });
      await queryClient.invalidateQueries({ queryKey: ["admin-gallery"] });
      return normalized;
    } catch (err) {
      const message = err instanceof Error ? err.message : "云端同步失败";
      toastManager.add({ title: `云端同步失败：${message}`, type: "error" });
      setUploadStatus({ text: `云端同步失败：${message}`, variant: "error" });
      return null;
    }
  }

  function handleLocalFiles(files: File[]) {
    const imageFiles = files.filter((file) => file.type.startsWith("image/"));
    if (imageFiles.length === 0) {
      setUploadStatus({ text: "请选择图片文件", variant: "error" });
      return;
    }
    setPendingFiles(imageFiles);
    uploadBaseNameField.reset(
      imageFiles.length === 1 ? stripFileExtension(imageFiles[0]?.name) : "",
    );
    window.setTimeout(() => {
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
      window.setTimeout(() => {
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
      const updated = await saveGallery([item, ...currentList]);
      if (updated) {
        setUploadStatus({ text: `「${title}」上传成功`, variant: "success" });
        toastManager.add({ title: `「${title}」上传成功`, type: "success" });
      }
      return updated;
    } catch (err) {
      setUploadProgress((prev) => prev.filter((row) => row.id !== rowId));
      setUploadStatus({
        text: err instanceof Error ? err.message : "上传失败",
        variant: "error",
      });
      return null;
    }
  }

  async function confirmLocalUpload() {
    const files = pendingFiles.slice();
    if (files.length === 0) return;

    const baseTitle = uploadBaseName.trim();
    if (!baseTitle) {
      setUploadStatus({ text: "请输入图片名称", variant: "error" });
      uploadNameInputRef.current?.focus();
      return;
    }

    closeUploadNameModal();
    let latestGallery = gallery.slice();
    for (const [index, file] of files.entries()) {
      const updated = await uploadGalleryImage(
        file,
        getConfiguredUploadTitle(file, baseTitle, index, files.length),
        latestGallery,
      );
      if (updated) {
        latestGallery = updated;
      }
    }
  }

  function clearUrlValidationState() {
    urlValidateSeqRef.current += 1;
    setUrlValidating(false);
    setUrlValid(false);
    setUrlPreviewSrc("");
    setUrlBadgeText("");
    setUrlStatus(null);
  }

  async function handleValidateUrl() {
    const trimmed = urlValueField.getValue().trim();
    if (!trimmed) {
      setUrlStatus({ text: "请输入图片 URL", variant: "error" });
      return;
    }
    if (!/^https?:\/\/.+/i.test(trimmed)) {
      setUrlStatus({ text: "URL 必须以 http:// 或 https:// 开头", variant: "error" });
      return;
    }

    const seq = ++urlValidateSeqRef.current;
    setUrlValid(false);
    setUrlValidating(true);
    setUrlPreviewSrc(trimmed);
    setUrlBadgeText("验证中...");
    setUrlStatus({ text: "正在验证图片链接...", variant: "info" });

    const result = await validateImageUrl(trimmed);
    if (urlValidateSeqRef.current !== seq) return;
    setUrlValidating(false);
    if (result.valid) {
      setUrlValid(true);
      setUrlBadgeText(`验证通过 (${result.type})`);
      setUrlStatus({ text: "图片链接验证通过，可以导入", variant: "success" });
    } else {
      setUrlValid(false);
      setUrlBadgeText(`验证失败: ${result.error}`);
      setUrlStatus({ text: "图片链接验证失败", variant: "error" });
    }
  }

  async function handleConfirmUrlImport() {
    const trimmed = urlValue.trim();
    if (!trimmed || !urlValid) return;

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

    const updated = await saveGallery([item, ...gallery]);
    if (updated) {
      urlValueField.reset("");
      urlTitleField.reset("");
      setUrlPreviewSrc("");
      setUrlValid(false);
      setUrlBadgeText("");
      setUrlStatus({ text: "图片导入成功", variant: "success" });
      toastManager.add({ title: "图片导入成功", type: "success" });
    }
  }

  async function handleDelete(index: number) {
    const target = gallery[index];
    if (!target) return;
    const displayName = normalizeTitle(target.title, stripFileExtension(target.name));
    if (!(await confirmDialog(`确定要删除「${displayName}」吗？`))) return;

    const next = gallery.slice();
    next.splice(index, 1);
    const updated = await saveGallery(next);
    if (updated) {
      setUploadStatus({ text: "图片已删除", variant: "success" });
      toastManager.add({ title: "图片已删除", type: "success" });
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <h1 className="font-heading text-2xl font-semibold tracking-tight text-foreground">
        图库管理
      </h1>

      {/* Upload Section */}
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
                  const files = Array.from(event.dataTransfer.files || []).filter((f) =>
                    f.type.startsWith("image/"),
                  );
                  handleLocalFiles(files);
                }}
                className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed py-10 text-center transition-colors hover:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  dragOver ? "border-ring bg-accent/40" : ""
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  id="local-file-input"
                  accept="image/jpeg,image/png,image/gif,image/webp,image/bmp,image/tiff"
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
                    value={urlValue}
                    onChange={(event) => {
                      urlValueField.onChange(event);
                      clearUrlValidationState();
                    }}
                    onKeyDown={(event) => {
                      if (urlValueField.handleKeyDown(event) !== null) {
                        clearUrlValidationState();
                      }
                    }}
                  />
                  <Button
                    type="button"
                    id="btn-add-url"
                    loading={urlValidating}
                    onClick={() => void handleValidateUrl()}
                  >
                    添加
                  </Button>
                </div>
              </Field>

              {urlPreviewSrc && (
                <div
                  id="url-import-preview"
                  className="flex flex-wrap items-center justify-between gap-4 rounded-xl border p-4"
                >
                  <div className="flex items-center gap-3">
                    <img
                      id="url-import-img"
                      src={urlPreviewSrc}
                      alt="预览"
                      className="size-16 rounded-lg border object-cover"
                    />
                    <Badge
                      id="url-import-status"
                      variant={urlValid ? "success" : urlValidating ? "secondary" : "error"}
                    >
                      {urlBadgeText || "验证中..."}
                    </Badge>
                  </div>
                  <Button
                    type="button"
                    id="btn-confirm-import"
                    size="sm"
                    disabled={!urlValid}
                    onClick={() => void handleConfirmUrlImport()}
                  >
                    确认导入
                  </Button>
                </div>
              )}

              {urlStatus && (
                <Alert id="url-import-status-msg" variant={urlStatus.variant}>
                  <AlertDescription>{urlStatus.text}</AlertDescription>
                </Alert>
              )}
            </TabsPanel>
          </Tabs>
        </CardPanel>
      </Card>

      {/* Gallery List */}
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
                      {fileLabel} · {formatFileSize(img.size)}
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
                      onClick={() => void handleDelete(index)}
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

      {/* Preview Dialog */}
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
              {previewItem ? formatFileSize(previewItem.size) : ""}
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

      {/* Local Upload Naming Dialog */}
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
