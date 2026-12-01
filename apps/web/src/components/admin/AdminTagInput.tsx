import { toastManager } from "@blog/ui";
import { Badge } from "@blog/ui/ui/badge";
import { XIcon } from "@blog/ui/icons";
import { useRef, type KeyboardEvent, type RefObject } from "react";
import type { UndoableTagsController } from "../../lib/admin-undo";

type AdminTagInputProps = {
  id: string;
  controller: UndoableTagsController;
  max: number;
  requireHash?: boolean;
  prefixHashOnBadge?: boolean;
  placeholder: string;
  maxPlaceholder: string;
  inputRef?: RefObject<HTMLInputElement | null>;
  onError?: (message: string) => void;
};

export function AdminTagInput({
  id,
  controller,
  max,
  requireHash = false,
  prefixHashOnBadge = false,
  placeholder,
  maxPlaceholder,
  inputRef,
  onError,
}: AdminTagInputProps) {
  const internalInputRef = useRef<HTMLInputElement | null>(null);
  const resolvedInputRef = inputRef ?? internalInputRef;
  const { tags, draft } = controller;
  const atLimit = tags.length >= max;

  function reportError(message: string) {
    toastManager.add({ title: message, type: "error" });
    onError?.(message);
  }

  function commitTag() {
    const raw = draft.trim();
    if (!raw) return;

    let normalized = raw;
    if (requireHash) {
      if (!raw.startsWith("#")) {
        reportError("请以 # 开始输入标签");
        return;
      }
      normalized = raw.replace(/^#+/, "").trim();
      if (!normalized) return;
    }

    if (tags.length >= max) {
      reportError(`最多 ${max} 个标签`);
      return;
    }
    if (tags.includes(normalized)) {
      reportError("标签已存在");
      return;
    }

    controller.commitTags([...tags, normalized], "");
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    controller.handleKeyDown(event);
    if (event.defaultPrevented) return;
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;

    if (event.key === "Enter") {
      event.preventDefault();
      if (!atLimit) commitTag();
      return;
    }
    if (event.key === "Backspace") {
      if (atLimit && draft) {
        event.preventDefault();
        controller.commitTags(tags, "");
        return;
      }
      if (!draft && tags.length > 0) {
        event.preventDefault();
        controller.commitTags(tags.slice(0, -1), "");
      }
    }
  }

  function removeAt(index: number) {
    resolvedInputRef.current?.focus();
    controller.commitTags(tags.filter((_, i) => i !== index));
  }

  return (
    <div className="flex min-h-9 w-full flex-wrap items-center gap-1.5 rounded-lg border border-input bg-background px-2.5 py-1.5 text-sm shadow-xs/5 ring-ring/24 transition-shadow focus-within:border-ring focus-within:ring-[3px] dark:bg-input/32">
      {tags.map((tag, index) => (
        <Badge key={`${tag}-${index}`} variant="secondary" className="gap-1 pe-1">
          <span>{prefixHashOnBadge ? `#${tag}` : tag}</span>
          <button
            type="button"
            aria-label={`移除 ${tag}`}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => removeAt(index)}
            className="inline-flex size-3.5 items-center justify-center rounded-xs text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <XIcon className="size-3" />
          </button>
        </Badge>
      ))}
      <input
        ref={resolvedInputRef}
        id={id}
        type="text"
        value={draft}
        readOnly={atLimit}
        aria-readonly={atLimit || undefined}
        placeholder={atLimit ? maxPlaceholder : placeholder}
        onChange={(event) => {
          if (atLimit) return;
          controller.onDraftChange(event);
        }}
        onKeyDown={handleKeyDown}
        className="min-w-36 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground/72 read-only:cursor-not-allowed read-only:opacity-64"
      />
    </div>
  );
}
