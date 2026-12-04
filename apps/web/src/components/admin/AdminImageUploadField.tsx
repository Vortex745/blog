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
import { useCallback, useRef, useState } from "react";
import {
  IMAGE_ACCEPT_TYPES,
  uploadImageWithProgress,
  validateImageFile,
} from "../../scripts/admin-upload";

type AdminImageUploadFieldProps = {
  id: string;
  previewUrl: string;
  placeholderUrl?: string;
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
  placeholderUrl = "",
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
  const uploadSeqRef = useRef(0);
  const clearTimerRef = useRef<number | undefined>(undefined);
  const [dragOver, setDragOver] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [errorText, setErrorText] = useState("");

  const hasCustomImage =
    variant === "avatar"
      ? Boolean(previewUrl && previewUrl !== placeholderUrl)
      : Boolean(previewUrl);

  const attachRootRef = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    return () => {
      uploadSeqRef.current += 1;
      window.clearTimeout(clearTimerRef.current);
    };
  }, []);

  async function processFile(file: File) {
    const check = validateImageFile(file, maxSize);
    if (!check.valid) {
      setErrorText(
        check.reason === "type"
          ? "仅支持 JPG / PNG / GIF / WebP"
          : `文件过大 (${check.sizeMb}MB)，上限 ${check.maxSizeMb}MB`,
      );
      return;
    }

    const seq = ++uploadSeqRef.current;
    window.clearTimeout(clearTimerRef.current);
    setProgress(0);
    setErrorText("");

    try {
      const image = await uploadImageWithProgress(endpoint, file, (percent) => {
        if (uploadSeqRef.current === seq) setProgress(percent);
      });
      if (uploadSeqRef.current !== seq) return;
      setProgress(100);
      onChangeUrl(image.url);
      clearTimerRef.current = window.setTimeout(() => {
        if (uploadSeqRef.current === seq) setProgress(null);
      }, 900);
    } catch (err) {
      if (uploadSeqRef.current !== seq) return;
      setProgress(null);
      setErrorText(err instanceof Error ? err.message : "上传失败");
    }
  }

  function handleReset() {
    uploadSeqRef.current += 1;
    window.clearTimeout(clearTimerRef.current);
    setProgress(null);
    onChangeUrl(variant === "avatar" ? placeholderUrl : "");
    if (inputRef.current) inputRef.current.value = "";
    setErrorText("");
  }

  return (
    <div ref={attachRootRef} className="flex w-full flex-col gap-1.5">
      <div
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
        className={`flex w-full items-center justify-between gap-2 rounded-lg border transition-colors hover:border-ring focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/24 ${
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
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 outline-none"
        >
          {variant === "avatar" ? (
            <>
              <img
                id="avatar-preview-img"
                src={previewUrl || placeholderUrl}
                alt="头像预览"
                onError={() => onChangeUrl(placeholderUrl)}
                className="size-7 shrink-0 rounded-full border object-cover"
              />
              <span className="truncate text-sm text-foreground">{title}</span>
              {hint && (
                <span className="ml-auto shrink-0 text-xs text-muted-foreground">{hint}</span>
              )}
            </>
          ) : hasCustomImage ? (
            <>
              <img
                src={previewUrl}
                alt="封面预览"
                className="h-7 w-11 shrink-0 rounded border object-cover"
              />
              <span className="truncate text-xs text-foreground">已上传封面</span>
            </>
          ) : (
            <div className="flex min-w-0 flex-1 items-center gap-2 text-muted-foreground">
              <UploadIcon className="size-3.5 shrink-0" />
              <span className="truncate text-sm text-foreground">{title}</span>
              {hint && (
                <span className="ml-auto shrink-0 text-xs text-muted-foreground">{hint}</span>
              )}
            </div>
          )}
        </div>

        {(variant === "avatar" || hasCustomImage) && (
          <Button
            type="button"
            size="icon-xs"
            variant="ghost"
            title={removeLabel}
            aria-label={removeLabel}
            onClick={handleReset}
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

      {errorText && (
        <Alert variant="error">
          <AlertDescription>{errorText}</AlertDescription>
        </Alert>
      )}
    </div>
  );
}
