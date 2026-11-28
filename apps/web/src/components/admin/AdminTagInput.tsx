import { toastManager } from "@blog/ui";
import { Badge } from "@blog/ui/ui/badge";
import { XIcon } from "@blog/ui/icons";
import { useState, type RefObject } from "react";

type AdminTagInputProps = {
  id: string;
  tags: string[];
  onChange: (next: string[]) => void;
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
  tags,
  onChange,
  max,
  requireHash = false,
  prefixHashOnBadge = false,
  placeholder,
  maxPlaceholder,
  inputRef,
  onError,
}: AdminTagInputProps) {
  const [draft, setDraft] = useState("");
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

    onChange([...tags, normalized]);
    setDraft("");
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      event.preventDefault();
      commitTag();
      return;
    }
    if (event.key === "Backspace" && !draft && tags.length > 0) {
      onChange(tags.slice(0, -1));
    }
  }

  function removeAt(index: number) {
    onChange(tags.filter((_, i) => i !== index));
  }

  return (
    <div className="flex min-h-9 w-full flex-wrap items-center gap-1.5 rounded-lg border border-input bg-background px-2.5 py-1.5 text-sm shadow-xs/5 ring-ring/24 transition-shadow focus-within:border-ring focus-within:ring-[3px] dark:bg-input/32">
      {tags.map((tag, index) => (
        <Badge key={`${tag}-${index}`} variant="secondary" className="gap-1 pe-1">
          <span>{prefixHashOnBadge ? `#${tag}` : tag}</span>
          <button
            type="button"
            aria-label={`移除 ${tag}`}
            onClick={() => removeAt(index)}
            className="inline-flex size-3.5 items-center justify-center rounded-xs text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <XIcon className="size-3" />
          </button>
        </Badge>
      ))}
      <input
        ref={inputRef}
        id={id}
        type="text"
        value={draft}
        disabled={atLimit}
        placeholder={atLimit ? maxPlaceholder : placeholder}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={handleKeyDown}
        className="min-w-36 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground/72 disabled:cursor-not-allowed disabled:opacity-64"
      />
    </div>
  );
}
