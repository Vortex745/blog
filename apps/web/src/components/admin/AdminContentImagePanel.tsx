import { ClipboardPasteIcon, Link2Icon, XIcon } from "@blog/ui/icons";
import { Alert, AlertDescription } from "@blog/ui/ui/alert";
import { Badge } from "@blog/ui/ui/badge";
import { Button } from "@blog/ui/ui/button";
import { Collapsible, CollapsiblePanel } from "@blog/ui/ui/collapsible";
import { Input } from "@blog/ui/ui/input";
import {
  Progress,
  ProgressIndicator,
  ProgressLabel,
  ProgressTrack,
  ProgressValue,
} from "@blog/ui/ui/progress";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@blog/ui/ui/tabs";
import { useCallback, useRef, useState, type ClipboardEvent } from "react";
import type { DiscreteTextCommit } from "../../lib/admin-undo";
import {
  COVER_IMAGE_MAX_SIZE,
  uploadImageWithProgress,
  validateImageFile,
} from "../../scripts/admin-upload";
import type { StatusBanner } from "./useAdminResource";
import { useImageUrlValidator } from "./useImageUrlValidator";

export type ContentImageEntry = {
  id: string;
  url: string;
  label: string;
  altText: string;
};

export function insertMarkdownImageAtSelection(
  textarea: HTMLTextAreaElement | null,
  currentValue: string,
  url: string,
  altText: string,
  onCommit: DiscreteTextCommit,
): string {
  if (!url) return currentValue;
  const markdown = `\n![${altText || "图片"}](${url})\n`;

  if (!textarea || textarea.readOnly) {
    const nextValue = currentValue + markdown;
    onCommit(nextValue);
    return nextValue;
  }

  const start = Math.max(
    0,
    Math.min(textarea.selectionStart ?? currentValue.length, currentValue.length),
  );
  const end = Math.max(start, Math.min(textarea.selectionEnd ?? start, currentValue.length));
  const nextValue = currentValue.slice(0, start) + markdown + currentValue.slice(end);
  const caret = start + markdown.length;

  onCommit(nextValue, {
    previousSelection: { start, end },
    nextSelection: { start: caret, end: caret },
  });
  requestAnimationFrame(() => {
    if (!textarea.isConnected || textarea.readOnly) return;
    textarea.focus();
    textarea.setSelectionRange(caret, caret);
  });

  return nextValue;
}

export function useAdminContentImages({
  textareaRef,
  getValue,
  onValueChange,
}: {
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  getValue: () => string;
  onValueChange: DiscreteTextCommit;
}) {
  const sessionRef = useRef(0);
  const pasteBatchRef = useRef(0);
  const pasteTimerRef = useRef<number | undefined>(undefined);
  const [panelOpen, setPanelOpen] = useState(false);
  const [pasteProgress, setPasteProgress] = useState<number | null>(null);
  const [pasteStatus, setPasteStatus] = useState<StatusBanner | null>(null);
  const [contentImages, setContentImages] = useState<ContentImageEntry[]>([]);
  const urlValidator = useImageUrlValidator("图片链接验证通过，可以插入");

  const clearPasteTimer = useCallback(() => {
    window.clearTimeout(pasteTimerRef.current);
    pasteTimerRef.current = undefined;
  }, []);

  function reset() {
    sessionRef.current += 1;
    pasteBatchRef.current += 1;
    clearPasteTimer();
    setPanelOpen(false);
    setPasteProgress(null);
    setPasteStatus(null);
    urlValidator.resetAll();
    setContentImages([]);
  }

  function appendContentImageItem(url: string, label: string, altText: string) {
    const id = "content-img-" + Date.now() + "-" + Math.random().toString(36).slice(2, 9);
    setContentImages((prev) => [
      ...prev,
      { id, url, label: label || url, altText: altText || label },
    ]);
  }

  async function uploadContentImage(
    file: File,
    label: string,
    sessionId: number,
    batchId: number,
  ): Promise<boolean> {
    const check = validateImageFile(file, COVER_IMAGE_MAX_SIZE);
    if (!check.valid) {
      setPasteStatus({
        text:
          check.reason === "type"
            ? "正文图片仅支持 JPG、PNG、GIF、WebP 格式"
            : `图片过大 (${check.sizeMb}MB)，最大支持 ${check.maxSizeMb}MB`,
        variant: "error",
      });
      return false;
    }

    clearPasteTimer();
    setPasteProgress(0);
    setPasteStatus({ text: "正在上传正文图片...", variant: "info" });

    try {
      const image = await uploadImageWithProgress("/api/upload/content", file, (percent) => {
        if (sessionRef.current === sessionId && pasteBatchRef.current === batchId) {
          setPasteProgress(percent);
        }
      });
      if (sessionRef.current !== sessionId) return false;
      setPasteProgress(100);
      const liveValue =
        textareaRef.current && !textareaRef.current.readOnly
          ? textareaRef.current.value
          : getValue();
      insertMarkdownImageAtSelection(
        textareaRef.current,
        liveValue,
        image.url,
        label || file.name || "正文图片",
        onValueChange,
      );
      appendContentImageItem(
        image.url,
        file.name || label || "正文图片",
        label || file.name || "正文图片",
      );
      setPasteStatus({ text: "正文图片上传并插入成功", variant: "success" });
      pasteTimerRef.current = window.setTimeout(() => {
        if (sessionRef.current === sessionId && pasteBatchRef.current === batchId) {
          setPasteProgress(null);
        }
      }, 500);
      return true;
    } catch (err) {
      if (sessionRef.current !== sessionId) return false;
      setPasteProgress(null);
      setPasteStatus({
        text: err instanceof Error ? err.message : "正文图片上传失败",
        variant: "error",
      });
      return false;
    }
  }

  async function handleClipboardPaste(event: ClipboardEvent) {
    const items = event.clipboardData?.items;
    if (!items) return;

    const imageFiles = Array.from(items)
      .filter((item) => item.type.startsWith("image/"))
      .map((item) => item.getAsFile())
      .filter((file): file is File => Boolean(file));

    if (imageFiles.length === 0) return;
    event.preventDefault();
    setPanelOpen(true);

    const sessionId = sessionRef.current;
    const batchId = ++pasteBatchRef.current;
    for (const file of imageFiles) {
      if (sessionRef.current !== sessionId) return;
      await uploadContentImage(file, "粘贴图片", sessionId, batchId);
    }
  }

  function handleConfirmInsertUrl() {
    const trimmed = urlValidator.getValue().trim();
    if (!trimmed || !urlValidator.valid) return;
    insertMarkdownImageAtSelection(
      textareaRef.current,
      getValue(),
      trimmed,
      "图床图片",
      onValueChange,
    );
    appendContentImageItem(trimmed, "图床链接", "图床图片");
    urlValidator.resetAll({ text: "图片已插入正文", variant: "success" });
  }

  return {
    panelOpen,
    setPanelOpen,
    pasteProgress,
    pasteStatus,
    urlValidator,
    contentImages,
    clearPasteTimer,
    reset,
    showPasteHint: () => setPasteStatus({ text: "复制图片后按 Ctrl+V 粘贴", variant: "info" }),
    handleClipboardPaste,
    handleConfirmInsertUrl,
    removeContentImage: (id: string) =>
      setContentImages((prev) => prev.filter((item) => item.id !== id)),
  };
}

export type AdminContentImageController = ReturnType<typeof useAdminContentImages>;

export function AdminContentImagePanel({
  controller,
}: {
  controller: AdminContentImageController;
}) {
  const { urlValidator, clearPasteTimer } = controller;
  const attachCleanup = useCallback(
    (node: HTMLDivElement | null) => {
      if (!node) return;
      return () => clearPasteTimer();
    },
    [clearPasteTimer],
  );

  return (
    <Collapsible open={controller.panelOpen} onOpenChange={controller.setPanelOpen}>
      <CollapsiblePanel>
        <div
          ref={attachCleanup}
          className="mt-1.5 flex w-full flex-col gap-2.5 rounded-lg border bg-muted/20 p-3"
        >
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
                onClick={controller.showPasteHint}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    controller.showPasteHint();
                  }
                }}
                onPaste={(event) => void controller.handleClipboardPaste(event)}
                className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed px-3 py-2.5 text-center text-muted-foreground text-xs transition-colors hover:border-ring hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ClipboardPasteIcon className="size-3.5 shrink-0" />
                <span>选中此处按 Ctrl+V 粘贴图片</span>
              </div>

              {controller.pasteProgress !== null && (
                <Progress value={controller.pasteProgress} max={100}>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <ProgressLabel>上传中</ProgressLabel>
                    <ProgressValue />
                  </div>
                  <ProgressTrack>
                    <ProgressIndicator />
                  </ProgressTrack>
                </Progress>
              )}

              {controller.pasteStatus && (
                <Alert id="paste-status" variant={controller.pasteStatus.variant}>
                  <AlertDescription>{controller.pasteStatus.text}</AlertDescription>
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
                  value={urlValidator.value}
                  onChange={urlValidator.onInputChange}
                  onKeyDown={urlValidator.onInputKeyDown}
                />
                <Button
                  type="button"
                  id="btn-insert-url"
                  size="sm"
                  loading={urlValidator.validating}
                  onClick={() => void urlValidator.validate()}
                >
                  验证
                </Button>
              </div>

              {urlValidator.showPreviewRow && (
                <div
                  id="url-preview"
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2"
                >
                  <div className="flex items-center gap-2">
                    {urlValidator.previewSrc && (
                      <img
                        id="url-preview-img"
                        src={urlValidator.previewSrc}
                        alt="预览"
                        className="size-9 rounded border object-cover"
                      />
                    )}
                    <Badge
                      id="url-preview-status"
                      variant={
                        urlValidator.valid
                          ? "success"
                          : urlValidator.validating
                            ? "secondary"
                            : "error"
                      }
                    >
                      {urlValidator.badgeText || "验证中…"}
                    </Badge>
                  </div>
                  <Button
                    type="button"
                    id="btn-confirm-url"
                    size="xs"
                    disabled={!urlValidator.valid}
                    onClick={controller.handleConfirmInsertUrl}
                  >
                    插入
                  </Button>
                </div>
              )}

              {urlValidator.status && (
                <Alert id="url-status" variant={urlValidator.status.variant}>
                  <AlertDescription>{urlValidator.status.text}</AlertDescription>
                </Alert>
              )}
            </TabsPanel>
          </Tabs>

          {controller.contentImages.length > 0 && (
            <div id="content-images-list" className="flex flex-wrap gap-1.5">
              {controller.contentImages.map((img) => (
                <div
                  key={img.id}
                  className="flex items-center gap-1.5 rounded-md border bg-background px-1.5 py-0.5 text-xs"
                >
                  <img src={img.url} alt={img.altText} className="size-5 rounded-xs object-cover" />
                  <span className="max-w-32 truncate text-foreground">{img.label}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label={`移除 ${img.label}`}
                    onClick={() => controller.removeContentImage(img.id)}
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
  );
}
