import { Button } from "@blog/ui/ui/button";
import { Toolbar, ToolbarButton, ToolbarGroup, ToolbarSeparator } from "@blog/ui/ui/toolbar";
import { Tooltip, TooltipPopup, TooltipProvider, TooltipTrigger } from "@blog/ui/ui/tooltip";
import {
  BoldIcon,
  Code2Icon,
  Heading2Icon,
  ItalicIcon,
  Link2Icon,
  ListIcon,
  ListOrderedIcon,
  PenIcon,
  QuoteIcon,
  TableIcon,
} from "@blog/ui/icons";
import {
  useCallback,
  useEffect,
  type ClipboardEventHandler,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  initMarkdownRenderers,
  refreshMarkdownRendererFor,
} from "../../scripts/admin-markdown-renderer";

export type MarkdownToolbarAction =
  | "bold"
  | "italic"
  | "heading"
  | "code"
  | "link"
  | "quote"
  | "table"
  | "ul"
  | "ol";

const ACTION_META: Record<
  MarkdownToolbarAction,
  { label: string; icon: React.ComponentType<{ className?: string }> }
> = {
  bold: { label: "粗体", icon: BoldIcon },
  italic: { label: "斜体", icon: ItalicIcon },
  heading: { label: "标题", icon: Heading2Icon },
  code: { label: "代码块", icon: Code2Icon },
  link: { label: "链接", icon: Link2Icon },
  quote: { label: "引用", icon: QuoteIcon },
  table: { label: "表格", icon: TableIcon },
  ul: { label: "无序列表", icon: ListIcon },
  ol: { label: "有序列表", icon: ListOrderedIcon },
};

export function applyMarkdownToolbarAction(
  textarea: HTMLTextAreaElement | null,
  action: MarkdownToolbarAction,
  onValueChange: (next: string) => void,
  variant: "block" | "inline-placeholders" = "block",
) {
  if (!textarea) return;
  const start = textarea.selectionStart ?? textarea.value.length;
  const end = textarea.selectionEnd ?? textarea.value.length;
  const text = textarea.value;
  const selected = text.substring(start, end);

  let replacement = "";
  let nextStart = start;
  let nextEnd = start;

  if (variant === "inline-placeholders") {
    switch (action) {
      case "bold": {
        const inner = selected || "粗体文字";
        replacement = `**${inner}**`;
        nextStart = start + 2;
        nextEnd = nextStart + inner.length;
        break;
      }
      case "italic": {
        const inner = selected || "斜体文字";
        replacement = `*${inner}*`;
        nextStart = start + 1;
        nextEnd = nextStart + inner.length;
        break;
      }
      case "heading": {
        replacement = `\n### ${selected || "标题"}\n`;
        nextStart = nextEnd = start + replacement.length - 1;
        break;
      }
      case "quote": {
        replacement = `\n> ${selected || "引用文字"}\n`;
        nextStart = nextEnd = start + replacement.length - 1;
        break;
      }
      case "link": {
        const label = selected || "链接文字";
        replacement = `[${label}](https://)`;
        nextStart = nextEnd = start + label.length + 3;
        break;
      }
      case "ul": {
        replacement = `\n- ${selected || "列表项"}\n`;
        nextStart = nextEnd = start + replacement.length - 1;
        break;
      }
      default:
        replacement = selected;
        nextStart = nextEnd = start + replacement.length;
    }
  } else {
    let before = "";
    let after = "";
    switch (action) {
      case "bold":
        before = "**";
        after = "**";
        break;
      case "italic":
        before = "*";
        after = "*";
        break;
      case "heading":
        before = "\n## ";
        break;
      case "code":
        before = "\n```\n";
        after = "\n```\n";
        break;
      case "link":
        before = "[";
        after = "](url)";
        break;
      case "quote":
        before = "\n> ";
        break;
      case "table":
        before = "\n| Column A | Column B |\n| --- | --- |\n| Content | Content |\n";
        break;
      case "ul":
        before = "\n- ";
        break;
      case "ol":
        before = "\n1. ";
        break;
    }
    replacement = before + selected + after;
    nextStart = start + before.length;
    nextEnd = nextStart + selected.length;
  }

  const nextValue = text.substring(0, start) + replacement + text.substring(end);
  textarea.value = nextValue;
  textarea.selectionStart = nextStart;
  textarea.selectionEnd = nextEnd;
  textarea.focus();
  refreshMarkdownRendererFor(textarea);
  onValueChange(nextValue);
}

type AdminMarkdownToolbarProps = {
  actions: readonly MarkdownToolbarAction[];
  onAction: (action: MarkdownToolbarAction) => void;
  onTogglePolish?: () => void;
  polishActive?: boolean;
  polishButtonId?: string;
  extraActions?: ReactNode;
};

export function AdminMarkdownToolbar({
  actions,
  onAction,
  onTogglePolish,
  polishActive = false,
  polishButtonId,
  extraActions,
}: AdminMarkdownToolbarProps) {
  return (
    <TooltipProvider delay={300}>
      <Toolbar className="w-fit flex-wrap items-center gap-0.5 px-1 py-0.5">
        <ToolbarGroup className="gap-0.5">
          {actions.map((action) => {
            const { label, icon: Icon } = ACTION_META[action];
            return (
              <Tooltip key={action}>
                <TooltipTrigger
                  render={
                    <ToolbarButton
                      data-action={action}
                      aria-label={label}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => onAction(action)}
                      render={<Button type="button" variant="ghost" size="icon-xs" />}
                    >
                      <Icon className="size-3.5" />
                    </ToolbarButton>
                  }
                />
                <TooltipPopup>{label}</TooltipPopup>
              </Tooltip>
            );
          })}
        </ToolbarGroup>

        {extraActions && (
          <>
            <ToolbarSeparator orientation="vertical" className="mx-0.5 h-4" />
            {extraActions}
          </>
        )}

        {onTogglePolish && (
          <>
            <ToolbarSeparator orientation="vertical" className="mx-0.5 h-4" />
            <Tooltip>
              <TooltipTrigger
                render={
                  <ToolbarButton
                    id={polishButtonId}
                    aria-label="AI 润色"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={onTogglePolish}
                    render={
                      <Button
                        type="button"
                        variant={polishActive ? "secondary" : "ghost"}
                        size="xs"
                      />
                    }
                  >
                    <PenIcon className="size-3.5" />
                    <span>润色</span>
                  </ToolbarButton>
                }
              />
              <TooltipPopup>AI 润色</TooltipPopup>
            </Tooltip>
          </>
        )}
      </Toolbar>
    </TooltipProvider>
  );
}

type AdminMarkdownEditorProps = {
  id: string;
  name: string;
  value: string;
  onValueChange: (next: string) => void;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  rows?: number;
  placeholder?: string;
  required?: boolean;
  minHeightClassName?: string;
  editorMinHeight?: string;
  editorMaxHeight?: string;
  onPaste?: ClipboardEventHandler<HTMLDivElement>;
};

export function AdminMarkdownEditor({
  id,
  name,
  value,
  onValueChange,
  textareaRef,
  rows = 10,
  placeholder,
  required,
  minHeightClassName = "min-h-48",
  editorMinHeight,
  editorMaxHeight,
  onPaste,
}: AdminMarkdownEditorProps) {
  const attachContainer = useCallback(
    (container: HTMLDivElement | null) => {
      const textarea = textareaRef.current;
      if (!container || !textarea) return;

      if (container.dataset.markdownRendererReady !== "true") {
        initMarkdownRenderers(container);
      }

      const handleSync = () => {
        onValueChange(textarea.value);
      };

      textarea.addEventListener("input", handleSync);
      textarea.addEventListener("change", handleSync);

      return () => {
        textarea.removeEventListener("input", handleSync);
        textarea.removeEventListener("change", handleSync);
      };
    },
    [textareaRef, onValueChange],
  );

  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    if (textarea.value !== value) {
      textarea.value = value;
      refreshMarkdownRendererFor(textarea);
    }
  }, [textareaRef, value]);

  const editorStyle =
    editorMinHeight || editorMaxHeight
      ? ({
          ...(editorMinHeight ? { "--markdown-editor-min-h": editorMinHeight } : {}),
          ...(editorMaxHeight ? { "--markdown-editor-max-h": editorMaxHeight } : {}),
        } as CSSProperties)
      : undefined;

  return (
    <div
      ref={attachContainer}
      style={editorStyle}
      className="markdown-renderer w-full"
      data-markdown-renderer
      onPaste={onPaste}
    >
      <div className="markdown-renderer-pane is-active" data-markdown-edit-pane>
        <textarea
          ref={textareaRef}
          id={id}
          name={name}
          rows={rows}
          placeholder={placeholder}
          required={required}
          defaultValue={value}
          data-markdown-source
          className={`w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/24 dark:bg-input/32 ${minHeightClassName}`}
        />
      </div>
    </div>
  );
}
