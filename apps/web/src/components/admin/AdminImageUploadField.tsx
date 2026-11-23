import { Alert, AlertDescription } from "@blog/ui/ui/alert";
import { Button } from "@blog/ui/ui/button";
import { Frame, FramePanel } from "@blog/ui/ui/frame";
import {
  Progress,
  ProgressLabel,
  ProgressTrack,
  ProgressIndicator,
  ProgressValue,
} from "@blog/ui/ui/progress";
import { RotateCcwIcon, XIcon } from "lucide-react";
import { useRef, useState } from "react";
import {
  IMAGE_ACCEPT_TYPES,
  uploadImageWithProgress,
  validateImageFile,
} from "../../scripts/admin-upload";

type UploadStatus = { text: string; variant: "info" | "success" | "error" };

type AdminImageUploadFieldProps = {
  id: string;
  previewUrl: string;
  placeholderUrl: string;
  onChangeUrl: (nextUrl: string) => void;
  endpoint: string;
  maxSize: number;
  variant: "cover" | "avatar";
  title: string;
  hint: string;
  removeLabel: string;
  supportsDragDrop?: boolean;
};

export function AdminImageUploadField({
  id,
  previewUrl,
  placeholderUrl,
  onChangeUrl,
  endpoint,
  maxSize,
  variant,
  title,
  hint,
  removeLabel,
  supportsDragDrop = true,
}: AdminImageUploadFieldProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [status, setStatus] = useState<UploadStatus | null>(null);

  const hasCustomImage =
    variant === "avatar"
      ? Boolean(previewUrl && previewUrl !== placeholderUrl)
      : Boolean(previewUrl);

  async function processFile(file: File) {
    const check = validateImageFile(file, maxSize);
    if (!check.valid) {
      setStatus({
        text:
          check.reason === "type"
            ? "仅支持 JPG、PNG、GIF、WebP 格式"
            : `文件过大 (${check.sizeMb}MB)，最大支持 ${check.maxSizeMb}MB`,
        variant: "error",
      });
      return;
    }

    setProgress(0);
    setStatus({
      text: variant === "avatar" ? "正在上传头像..." : "正在上传封面图片...",
      variant: "info",
    });

    try {
      const image = await uploadImageWithProgress(endpoint, file, setProgress);
      setProgress(100);
      onChangeUrl(image.url);
      setStatus({
        text: variant === "avatar" ? "头像上传成功" : "封面图片上传成功",
        variant: "success",
      });
      window.setTimeout(() => setProgress(null), 500);
    } catch (err) {
      setProgress(null);
      setStatus({
        text: err instanceof Error ? err.message : "图片上传失败",
        variant: "error",
      });
    }
  }

  function handleReset() {
    onChangeUrl(variant === "avatar" ? placeholderUrl : "");
    if (inputRef.current) inputRef.current.value = "";
    setStatus(variant === "avatar" ? { text: "已恢复默认头像", variant: "info" } : null);
  }

  return (
    <div className="flex flex-col gap-3">
      <Frame className={dragOver ? "ring-2 ring-ring" : undefined}>
        <FramePanel
          className="relative flex cursor-pointer items-center justify-center p-4"
          onClick={() => inputRef.current?.click()}
          onDragOver={
            supportsDragDrop
              ? (event) => {
                  event.preventDefault();
                  setDragOver(true);
                }
              : undefined
          }
          onDragLeave={supportsDragDrop ? () => setDragOver(false) : undefined}
          onDrop={
            supportsDragDrop
              ? (event) => {
                  event.preventDefault();
                  setDragOver(false);
                  const file = event.dataTransfer.files?.[0];
                  if (file) void processFile(file);
                }
              : undefined
          }
        >
          <input
            ref={inputRef}
            id={id}
            type="file"
            accept={IMAGE_ACCEPT_TYPES.join(",")}
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void processFile(file);
              event.target.value = "";
            }}
          />

          {variant === "avatar" ? (
            <div className="flex w-full items-center gap-4">
              <img
                id="avatar-preview-img"
                src={previewUrl || placeholderUrl}
                alt="头像预览"
                onError={() => onChangeUrl(placeholderUrl)}
                className="size-16 shrink-0 rounded-full border object-cover"
              />
              <div className="flex flex-col gap-1">
                <span className="font-medium text-sm text-foreground">{title}</span>
                <span className="text-muted-foreground text-xs">{hint}</span>
              </div>
            </div>
          ) : hasCustomImage ? (
            <img
              src={previewUrl}
              alt="封面预览"
              className="max-h-52 w-full rounded-lg object-cover"
            />
          ) : (
            <div className="flex flex-col items-center gap-2 py-4 text-center">
              <img
                src={placeholderUrl}
                alt=""
                loading="lazy"
                className="h-20 w-auto rounded-md opacity-75"
              />
              <span className="font-medium text-sm text-foreground">{title}</span>
              <span className="text-muted-foreground text-xs">{hint}</span>
            </div>
          )}

          {(variant === "avatar" || hasCustomImage) && (
            <Button
              type="button"
              size="icon-xs"
              variant="secondary"
              title={removeLabel}
              aria-label={removeLabel}
              onClick={(event) => {
                event.stopPropagation();
                handleReset();
              }}
              className="absolute top-3 right-3"
            >
              {variant === "avatar" ? (
                <RotateCcwIcon className="size-3.5" />
              ) : (
                <XIcon className="size-3.5" />
              )}
            </Button>
          )}
        </FramePanel>
      </Frame>

      {progress !== null && (
        <Progress value={progress} max={100}>
          <div className="flex items-center justify-between gap-2">
            <ProgressLabel>上传进度</ProgressLabel>
            <ProgressValue />
          </div>
          <ProgressTrack>
            <ProgressIndicator />
          </ProgressTrack>
        </Progress>
      )}

      {status && (
        <Alert variant={status.variant}>
          <AlertDescription>{status.text}</AlertDescription>
        </Alert>
      )}
    </div>
  );
}
