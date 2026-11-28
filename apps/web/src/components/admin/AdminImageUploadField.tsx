import { Alert, AlertDescription } from "@blog/ui/ui/alert";
import { Button } from "@blog/ui/ui/button";
import {
  Progress,
  ProgressIndicator,
  ProgressLabel,
  ProgressTrack,
  ProgressValue,
} from "@blog/ui/ui/progress";
import { RotateCcwIcon, UploadIcon, XIcon } from "@blog/ui/icons";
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
  hint?: string;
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
  hint = "",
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
            ? "仅支持 JPG / PNG / GIF / WebP"
            : `文件过大 (${check.sizeMb}MB)，上限 ${check.maxSizeMb}MB`,
        variant: "error",
      });
      return;
    }

    setProgress(0);
    setStatus({ text: "上传中…", variant: "info" });

    try {
      const image = await uploadImageWithProgress(endpoint, file, setProgress);
      setProgress(100);
      onChangeUrl(image.url);
      setStatus({ text: "已上传", variant: "success" });
      window.setTimeout(() => {
        setProgress(null);
        setStatus(null);
      }, 900);
    } catch (err) {
      setProgress(null);
      setStatus({
        text: err instanceof Error ? err.message : "上传失败",
        variant: "error",
      });
    }
  }

  function handleReset() {
    onChangeUrl(variant === "avatar" ? placeholderUrl : "");
    if (inputRef.current) inputRef.current.value = "";
    setStatus(null);
  }

  return (
    <div className="flex w-full flex-col gap-1.5">
      <div
        role="button"
        tabIndex={0}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            inputRef.current?.click();
          }
        }}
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
        className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border transition-colors outline-none hover:border-ring focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/24 ${
          variant === "avatar"
            ? "min-h-9 border-dashed border-input px-2 py-1"
            : hasCustomImage
              ? "min-h-9 border-input bg-muted/25 px-2 py-1"
              : "min-h-9 border-dashed border-input px-3 py-1.5"
        } ${dragOver ? "border-ring bg-accent/40" : ""}`}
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
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <img
              id="avatar-preview-img"
              src={previewUrl || placeholderUrl}
              alt="头像预览"
              onError={() => onChangeUrl(placeholderUrl)}
              className="size-7 shrink-0 rounded-full border object-cover"
            />
            <span className="truncate text-sm text-foreground">{title}</span>
            {hint && <span className="ml-auto shrink-0 text-xs text-muted-foreground">{hint}</span>}
          </div>
        ) : hasCustomImage ? (
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <img
              src={previewUrl}
              alt="封面预览"
              className="h-7 w-11 shrink-0 rounded border object-cover"
            />
            <span className="truncate text-xs text-foreground">已上传封面</span>
          </div>
        ) : (
          <div className="flex min-w-0 flex-1 items-center gap-2 text-muted-foreground">
            <UploadIcon className="size-3.5 shrink-0" />
            <span className="truncate text-sm text-foreground">{title}</span>
            {hint && <span className="ml-auto shrink-0 text-xs text-muted-foreground">{hint}</span>}
          </div>
        )}

        {(variant === "avatar" || hasCustomImage) && (
          <Button
            type="button"
            size="icon-xs"
            variant="ghost"
            title={removeLabel}
            aria-label={removeLabel}
            onClick={(event) => {
              event.stopPropagation();
              handleReset();
            }}
            className="shrink-0 text-muted-foreground hover:text-foreground"
          >
            {variant === "avatar" ? (
              <RotateCcwIcon className="size-3.5" />
            ) : (
              <XIcon className="size-3.5" />
            )}
          </Button>
        )}
      </div>

      {progress !== null && (
        <Progress value={progress} max={100}>
          <div className="flex items-center justify-between gap-2 text-xs">
            <ProgressLabel>上传中</ProgressLabel>
            <ProgressValue />
          </div>
          <ProgressTrack>
            <ProgressIndicator />
          </ProgressTrack>
        </Progress>
      )}

      {status && status.variant === "error" && (
        <Alert variant="error">
          <AlertDescription>{status.text}</AlertDescription>
        </Alert>
      )}
    </div>
  );
}
