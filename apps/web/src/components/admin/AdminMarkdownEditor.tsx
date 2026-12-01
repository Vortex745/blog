import { renderMarkdownDocument } from "@blog/core/markdown";
import {
  BoldIcon,
  Code2Icon,
  EyeIcon,
  Heading2Icon,
  ItalicIcon,
  Link2Icon,
  ListIcon,
  ListOrderedIcon,
  PanelLeftIcon,
  PenIcon,
  QuoteIcon,
  TableIcon,
} from "@blog/ui/icons";
import { Button } from "@blog/ui/ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "@blog/ui/ui/popover";
import { Toolbar, ToolbarButton, ToolbarGroup, ToolbarSeparator } from "@blog/ui/ui/toolbar";
import { Tooltip, TooltipPopup, TooltipProvider, TooltipTrigger } from "@blog/ui/ui/tooltip";
import {
  useMemo,
  useRef,
  useState,
  type ChangeEventHandler,
  type ClipboardEvent,
  type ClipboardEventHandler,
  type CSSProperties,
  type KeyboardEvent,
  type KeyboardEventHandler,
  type ReactNode,
} from "react";
import type { DiscreteTextCommit, SelectionRange } from "../../lib/admin-undo";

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

export type MarkdownEditorMode = "edit" | "split" | "preview";

export type MarkdownTableSize = {
  rows: number;
  cols: number;
};

export type TextEditResult = {
  value: string;
  selectionStart: number;
  selectionEnd: number;
};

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

const TABLE_PICKER_COLS = [1, 2, 3, 4, 5] as const;
const TABLE_PICKER_BODY_ROWS = [2, 3, 4, 5] as const;

const MODE_OPTIONS: ReadonlyArray<{
  value: MarkdownEditorMode;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  className?: string;
}> = [
  { value: "edit", label: "编辑", icon: PenIcon },
  { value: "split", label: "分栏", icon: PanelLeftIcon, className: "hidden md:inline-flex" },
  { value: "preview", label: "预览", icon: EyeIcon },
];

export function buildMarkdownTable(rows: number, cols: number): string {
  const safeRows = Math.max(1, Math.floor(rows));
  const safeCols = Math.max(1, Math.floor(cols));
  const header = `| ${Array.from({ length: safeCols }, (_, index) => `列 ${index + 1}`).join(" | ")} |`;
  const divider = `| ${Array.from({ length: safeCols }, () => "---").join(" | ")} |`;
  const body = Array.from(
    { length: safeRows },
    () => `| ${Array.from({ length: safeCols }, () => "内容").join(" | ")} |`,
  );
  return [header, divider, ...body].join("\n");
}

export function convertTsvToMarkdownTable(text: string): string | null {
  const normalized = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const nonEmptyLines = normalized.split("\n").filter((line) => line.trim().length > 0);
  if (nonEmptyLines.length < 2) return null;
  if (/^[ \t]/.test(nonEmptyLines[0])) return null;
  if (nonEmptyLines.some((line) => !line.includes("\t"))) return null;

  const rows = nonEmptyLines.map((line) =>
    line.split("\t").map((cell) => cell.trim().replace(/\|/g, "\\|")),
  );
  const colCount = rows[0].length;
  if (colCount < 2) return null;
  if (rows.some((row) => row.length !== colCount)) return null;

  const header = `| ${rows[0].join(" | ")} |`;
  const divider = `| ${Array.from({ length: colCount }, () => "---").join(" | ")} |`;
  const body = rows.slice(1).map((row) => `| ${row.join(" | ")} |`);
  return [header, divider, ...body].join("\n");
}

function blockSurroundingBreaks(text: string, start: number, end: number) {
  const beforeText = text.slice(0, start);
  const afterText = text.slice(end);
  const prefix =
    start === 0 ? "" : beforeText.endsWith("\n\n") ? "" : beforeText.endsWith("\n") ? "\n" : "\n\n";
  const suffix =
    end === text.length
      ? "\n"
      : afterText.startsWith("\n\n")
        ? ""
        : afterText.startsWith("\n")
          ? "\n"
          : "\n\n";
  return { prefix, suffix };
}

function linePrefixBreak(text: string, start: number): string {
  if (start === 0 || text[start - 1] === "\n") return "";
  return "\n";
}

export function computeMarkdownToolbarEdit(
  text: string,
  start: number,
  end: number,
  action: MarkdownToolbarAction,
  variant: "block" | "inline-placeholders" = "block",
  tableSize?: MarkdownTableSize,
): TextEditResult {
  const safeStart = Math.max(0, Math.min(start, text.length));
  const safeEnd = Math.max(safeStart, Math.min(end, text.length));
  const selected = text.slice(safeStart, safeEnd);

  if (action === "table") {
    const table = buildMarkdownTable(tableSize?.rows ?? 2, tableSize?.cols ?? 2);
    const { prefix, suffix } = blockSurroundingBreaks(text, safeStart, safeEnd);
    const replacement = `${prefix}${table}${suffix}`;
    const firstCellStart = safeStart + prefix.length + 2;
    const firstCellEnd = firstCellStart + "列 1".length;
    return {
      value: text.slice(0, safeStart) + replacement + text.slice(safeEnd),
      selectionStart: firstCellStart,
      selectionEnd: firstCellEnd,
    };
  }

  if (variant === "inline-placeholders") {
    let replacement = selected;
    let nextStart = safeStart;
    let nextEnd = safeStart + selected.length;

    switch (action) {
      case "bold": {
        const inner = selected || "粗体文字";
        replacement = `**${inner}**`;
        nextStart = safeStart + 2;
        nextEnd = nextStart + inner.length;
        break;
      }
      case "italic": {
        const inner = selected || "斜体文字";
        replacement = `*${inner}*`;
        nextStart = safeStart + 1;
        nextEnd = nextStart + inner.length;
        break;
      }
      case "heading": {
        const prefix = `${linePrefixBreak(text, safeStart)}### `;
        const inner = selected || "标题";
        replacement = `${prefix}${inner}\n`;
        nextStart = safeStart + prefix.length;
        nextEnd = nextStart + inner.length;
        break;
      }
      case "code": {
        const prefix = `${linePrefixBreak(text, safeStart)}\`\`\`\n`;
        const inner = selected || "代码";
        replacement = `${prefix}${inner}\n\`\`\`\n`;
        nextStart = safeStart + prefix.length;
        nextEnd = nextStart + inner.length;
        break;
      }
      case "quote": {
        const prefix = `${linePrefixBreak(text, safeStart)}> `;
        const inner = selected || "引用文字";
        replacement = `${prefix}${inner}\n`;
        nextStart = safeStart + prefix.length;
        nextEnd = nextStart + inner.length;
        break;
      }
      case "link": {
        const label = selected || "链接文字";
        replacement = `[${label}](https://)`;
        nextStart = safeStart + label.length + 3;
        nextEnd = nextStart + "https://".length;
        break;
      }
      case "ul": {
        const prefix = `${linePrefixBreak(text, safeStart)}- `;
        const inner = selected || "列表项";
        replacement = `${prefix}${inner}\n`;
        nextStart = safeStart + prefix.length;
        nextEnd = nextStart + inner.length;
        break;
      }
      case "ol": {
        const prefix = `${linePrefixBreak(text, safeStart)}1. `;
        const inner = selected || "列表项";
        replacement = `${prefix}${inner}\n`;
        nextStart = safeStart + prefix.length;
        nextEnd = nextStart + inner.length;
        break;
      }
    }

    return {
      value: text.slice(0, safeStart) + replacement + text.slice(safeEnd),
      selectionStart: nextStart,
      selectionEnd: nextEnd,
    };
  }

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
      before = `${linePrefixBreak(text, safeStart)}## `;
      break;
    case "code":
      before = `${linePrefixBreak(text, safeStart)}\`\`\`\n`;
      after = "\n```\n";
      break;
    case "link": {
      const replacement = `[${selected}](url)`;
      const nextValue = text.slice(0, safeStart) + replacement + text.slice(safeEnd);
      if (selected.length > 0) {
        const urlStart = safeStart + 1 + selected.length + 2;
        return {
          value: nextValue,
          selectionStart: urlStart,
          selectionEnd: urlStart + 3,
        };
      }
      return {
        value: nextValue,
        selectionStart: safeStart + 1,
        selectionEnd: safeStart + 1,
      };
    }
    case "quote":
      before = `${linePrefixBreak(text, safeStart)}> `;
      break;
    case "ul":
      before = `${linePrefixBreak(text, safeStart)}- `;
      break;
    case "ol":
      before = `${linePrefixBreak(text, safeStart)}1. `;
      break;
  }

  const replacement = `${before}${selected}${after}`;
  const nextStart = safeStart + before.length;
  const nextEnd = nextStart + selected.length;
  return {
    value: text.slice(0, safeStart) + replacement + text.slice(safeEnd),
    selectionStart: nextStart,
    selectionEnd: nextEnd,
  };
}

export function computeIndentEdit(
  text: string,
  start: number,
  end: number,
  outdent: boolean,
): TextEditResult {
  const safeStart = Math.max(0, Math.min(start, text.length));
  const safeEnd = Math.max(safeStart, Math.min(end, text.length));

  if (!outdent && safeStart === safeEnd) {
    return {
      value: `${text.slice(0, safeStart)}  ${text.slice(safeEnd)}`,
      selectionStart: safeStart + 2,
      selectionEnd: safeStart + 2,
    };
  }

  const lineStart = safeStart === 0 ? 0 : text.lastIndexOf("\n", safeStart - 1) + 1;
  const selectedBlock = text.slice(lineStart, safeEnd);
  const lines = selectedBlock.split("\n");

  if (!outdent) {
    const indented = lines.map((line) => `  ${line}`).join("\n");
    return {
      value: text.slice(0, lineStart) + indented + text.slice(safeEnd),
      selectionStart: safeStart + 2,
      selectionEnd: safeEnd + lines.length * 2,
    };
  }

  let firstLineRemoved = 0;
  let totalRemoved = 0;
  const outdentedLines = lines.map((line, index) => {
    let removeCount = 0;
    if (line.startsWith("  ")) {
      removeCount = 2;
    } else if (line.startsWith("\t") || line.startsWith(" ")) {
      removeCount = 1;
    }
    if (index === 0) firstLineRemoved = removeCount;
    totalRemoved += removeCount;
    return line.slice(removeCount);
  });

  const nextStart = Math.max(lineStart, safeStart - firstLineRemoved);
  const nextEnd = Math.max(nextStart, safeEnd - totalRemoved);
  return {
    value: text.slice(0, lineStart) + outdentedLines.join("\n") + text.slice(safeEnd),
    selectionStart: nextStart,
    selectionEnd: nextEnd,
  };
}

function commitTextareaEdit(
  textarea: HTMLTextAreaElement,
  result: TextEditResult,
  onCommit: DiscreteTextCommit,
  previousSelection?: SelectionRange,
) {
  onCommit(result.value, {
    previousSelection,
    nextSelection: {
      start: result.selectionStart,
      end: result.selectionEnd,
    },
  });
  requestAnimationFrame(() => {
    if (!textarea.isConnected || textarea.readOnly) return;
    textarea.focus();
    textarea.setSelectionRange(result.selectionStart, result.selectionEnd);
  });
}

export function applyMarkdownToolbarAction(
  textarea: HTMLTextAreaElement | null,
  action: MarkdownToolbarAction,
  onCommit: DiscreteTextCommit,
  variant: "block" | "inline-placeholders" = "block",
  tableSize?: MarkdownTableSize,
) {
  if (!textarea || textarea.readOnly) return;
  const start = textarea.selectionStart ?? textarea.value.length;
  const end = textarea.selectionEnd ?? textarea.value.length;
  const result = computeMarkdownToolbarEdit(textarea.value, start, end, action, variant, tableSize);
  commitTextareaEdit(textarea, result, onCommit, { start, end });
}

type AdminMarkdownToolbarProps = {
  actions: readonly MarkdownToolbarAction[];
  onAction: (action: MarkdownToolbarAction, tableSize?: MarkdownTableSize) => void;
  mode?: MarkdownEditorMode;
  onModeChange?: (mode: MarkdownEditorMode) => void;
  onTogglePolish?: () => void;
  polishActive?: boolean;
  polishButtonId?: string;
  extraActions?: ReactNode;
};

export function AdminMarkdownToolbar({
  actions,
  onAction,
  mode,
  onModeChange,
  onTogglePolish,
  polishActive = false,
  polishButtonId,
  extraActions,
}: AdminMarkdownToolbarProps) {
  const [tablePickerOpen, setTablePickerOpen] = useState(false);
  const [tableHover, setTableHover] = useState<MarkdownTableSize>({ rows: 3, cols: 3 });
  const pickedTableRef = useRef(false);
  const isPreview = mode === "preview";

  function handleTableCellPick(totalRows: number, totalCols: number) {
    const safeRows = Math.max(2, totalRows);
    const safeCols = Math.max(1, totalCols);
    pickedTableRef.current = true;
    onAction("table", { rows: safeRows - 1, cols: safeCols });
    setTablePickerOpen(false);
  }

  return (
    <TooltipProvider delay={300}>
      <Toolbar className="w-fit max-w-full flex-wrap items-center gap-0.5 px-1 py-0.5">
        <ToolbarGroup className="gap-0.5">
          {actions.map((action) => {
            const { label, icon: Icon } = ACTION_META[action];

            if (action === "table") {
              return (
                <Popover
                  key={action}
                  open={tablePickerOpen && !isPreview}
                  onOpenChange={(open) => {
                    if (isPreview) return;
                    setTablePickerOpen(open);
                    if (open) setTableHover({ rows: 3, cols: 3 });
                  }}
                >
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <PopoverTrigger
                          disabled={isPreview}
                          render={
                            <ToolbarButton
                              data-action="table"
                              aria-label={label}
                              disabled={isPreview}
                              className="aria-disabled:cursor-not-allowed aria-disabled:opacity-45 aria-disabled:hover:bg-transparent aria-disabled:active:scale-100"
                              onMouseDown={(event) => event.preventDefault()}
                              render={<Button type="button" variant="ghost" size="icon-xs" />}
                            >
                              <Icon className="size-3.5" />
                            </ToolbarButton>
                          }
                        />
                      }
                    />
                    <TooltipPopup>{label}</TooltipPopup>
                  </Tooltip>

                  <PopoverPopup
                    align="start"
                    sideOffset={6}
                    finalFocus={() => {
                      if (pickedTableRef.current) {
                        pickedTableRef.current = false;
                        return false;
                      }
                      return true;
                    }}
                    className="w-auto rounded-xl p-2.5"
                  >
                    <div className="mb-2 text-xs font-medium text-foreground tabular-nums">
                      {tableHover.rows} × {tableHover.cols} 表格
                    </div>
                    <div className="grid grid-cols-5 gap-1">
                      {TABLE_PICKER_COLS.map((col) => {
                        const highlighted = col <= tableHover.cols;
                        return (
                          <div
                            key={`header-${col}`}
                            aria-hidden="true"
                            className={
                              highlighted
                                ? "size-5 rounded-xs border border-foreground/70 bg-foreground/20 transition-colors"
                                : "size-5 rounded-xs border border-border bg-muted/40 transition-colors"
                            }
                          />
                        );
                      })}
                      {TABLE_PICKER_BODY_ROWS.flatMap((row) =>
                        TABLE_PICKER_COLS.map((col) => {
                          const highlighted = row <= tableHover.rows && col <= tableHover.cols;
                          return (
                            <button
                              key={`${row}-${col}`}
                              type="button"
                              aria-label={`插入 ${row} × ${col} 表格`}
                              onMouseDown={(event) => event.preventDefault()}
                              onMouseEnter={() => setTableHover({ rows: row, cols: col })}
                              onFocus={() => setTableHover({ rows: row, cols: col })}
                              onClick={() => handleTableCellPick(row, col)}
                              className={
                                highlighted
                                  ? "size-5 cursor-pointer rounded-xs border border-foreground/45 bg-accent transition-colors"
                                  : "size-5 cursor-pointer rounded-xs border border-border bg-background transition-colors hover:border-foreground/40"
                              }
                            />
                          );
                        }),
                      )}
                    </div>
                  </PopoverPopup>
                </Popover>
              );
            }

            return (
              <Tooltip key={action}>
                <TooltipTrigger
                  render={
                    <ToolbarButton
                      data-action={action}
                      aria-label={label}
                      disabled={isPreview}
                      className="aria-disabled:cursor-not-allowed aria-disabled:opacity-45 aria-disabled:hover:bg-transparent aria-disabled:active:scale-100"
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

        {mode && onModeChange && (
          <>
            <ToolbarSeparator orientation="vertical" className="mx-0.5 h-4" />
            <ToolbarGroup className="gap-0.5" aria-label="编辑模式">
              {MODE_OPTIONS.map((option) => {
                const Icon = option.icon;
                const active = mode === option.value;
                return (
                  <ToolbarButton
                    key={option.value}
                    data-editor-mode={option.value}
                    aria-pressed={active}
                    className={option.className}
                    onClick={() => {
                      if (option.value === "preview") {
                        setTablePickerOpen(false);
                      }
                      onModeChange(option.value);
                    }}
                    render={
                      <Button type="button" variant={active ? "secondary" : "ghost"} size="xs" />
                    }
                  >
                    <Icon className="size-3.5" />
                    <span>{option.label}</span>
                  </ToolbarButton>
                );
              })}
            </ToolbarGroup>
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
  onValueChange?: (next: string) => void;
  onChange?: ChangeEventHandler<HTMLTextAreaElement>;
  onDiscreteChange?: DiscreteTextCommit;
  onKeyDown?: KeyboardEventHandler<HTMLTextAreaElement>;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  mode?: MarkdownEditorMode;
  toolbarVariant?: "block" | "inline-placeholders";
  rows?: number;
  placeholder?: string;
  required?: boolean;
  minHeightClassName?: string;
  editorMinHeight?: string;
  editorMaxHeight?: string;
  onPaste?: ClipboardEventHandler<HTMLTextAreaElement>;
};

export function AdminMarkdownEditor({
  id,
  name,
  value,
  onValueChange,
  onChange,
  onDiscreteChange,
  onKeyDown,
  textareaRef,
  mode = "edit",
  toolbarVariant = "block",
  rows = 10,
  placeholder,
  required,
  minHeightClassName = "min-h-48",
  editorMinHeight,
  editorMaxHeight,
  onPaste,
}: AdminMarkdownEditorProps) {
  const commitDiscrete: DiscreteTextCommit = onDiscreteChange ?? ((next) => onValueChange?.(next));
  const handleTextareaChange: ChangeEventHandler<HTMLTextAreaElement> =
    onChange ?? ((event) => onValueChange?.(event.target.value));

  const previewHtml = useMemo(() => {
    if (mode === "edit") return "";
    return renderMarkdownDocument(value, {
      emptyHtml: '<p class="text-muted-foreground">暂无预览内容</p>',
    }).html;
  }, [mode, value]);

  const editorStyle = {
    "--markdown-editor-min-h": editorMinHeight ?? "12rem",
    "--markdown-editor-max-h": editorMaxHeight ?? "22rem",
  } as CSSProperties;

  const heightClass = editorMinHeight ? "min-h-(--markdown-editor-min-h)" : minHeightClassName;

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    onKeyDown?.(event);
    if (event.defaultPrevented) return;
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    const textarea = event.currentTarget;

    if (event.key === "Tab") {
      event.preventDefault();
      const start = textarea.selectionStart ?? value.length;
      const end = textarea.selectionEnd ?? value.length;
      const result = computeIndentEdit(value, start, end, event.shiftKey);
      commitTextareaEdit(textarea, result, commitDiscrete, { start, end });
      return;
    }

    if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey) {
      const key = event.key.toLowerCase();
      let action: MarkdownToolbarAction | null = null;
      if (key === "b") action = "bold";
      else if (key === "i") action = "italic";
      else if (key === "k") action = "link";

      if (action) {
        event.preventDefault();
        const start = textarea.selectionStart ?? value.length;
        const end = textarea.selectionEnd ?? value.length;
        const result = computeMarkdownToolbarEdit(value, start, end, action, toolbarVariant);
        commitTextareaEdit(textarea, result, commitDiscrete, { start, end });
      }
    }
  }

  function handlePaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const items = event.clipboardData?.items;
    const hasImage = items
      ? Array.from(items).some((item) => item.type.startsWith("image/"))
      : false;
    if (hasImage) {
      onPaste?.(event);
      return;
    }

    const plainText = event.clipboardData?.getData("text/plain") ?? "";
    const markdownTable = convertTsvToMarkdownTable(plainText);
    if (markdownTable) {
      event.preventDefault();
      const textarea = event.currentTarget;
      const start = textarea.selectionStart ?? value.length;
      const end = textarea.selectionEnd ?? value.length;
      const { prefix, suffix } = blockSurroundingBreaks(value, start, end);
      const insertion = `${prefix}${markdownTable}${suffix}`;
      const caret = start + insertion.length;
      commitTextareaEdit(
        textarea,
        {
          value: value.slice(0, start) + insertion + value.slice(end),
          selectionStart: caret,
          selectionEnd: caret,
        },
        commitDiscrete,
        { start, end },
      );
      return;
    }

    onPaste?.(event);
  }

  const textareaBaseClass =
    "w-full rounded-lg border border-input bg-background px-3 py-2 font-mono text-sm leading-relaxed text-foreground outline-none transition-colors placeholder:text-muted-foreground/72 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/24 dark:bg-input/32";

  if (mode === "preview") {
    return (
      <div style={editorStyle} className="w-full">
        <textarea
          ref={textareaRef}
          id={id}
          name={name}
          value={value}
          readOnly
          tabIndex={-1}
          aria-hidden="true"
          className="sr-only"
        />
        <div
          data-markdown-preview
          className={`${heightClass} max-h-(--markdown-editor-max-h) w-full overflow-auto rounded-lg border border-input bg-background p-3 prose prose-coss prose-sm max-w-none`}
          dangerouslySetInnerHTML={{ __html: previewHtml }}
        />
      </div>
    );
  }

  if (mode === "split") {
    return (
      <div style={editorStyle} className="grid w-full min-w-0 grid-cols-1 gap-2.5 md:grid-cols-2">
        <textarea
          ref={textareaRef}
          id={id}
          name={name}
          rows={rows}
          placeholder={placeholder}
          required={required}
          value={value}
          onChange={handleTextareaChange}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          className={`${textareaBaseClass} ${heightClass} min-w-0 max-h-(--markdown-editor-max-h) resize-none overflow-auto md:h-(--markdown-editor-max-h)`}
        />
        <div
          data-markdown-preview
          className={`${heightClass} min-w-0 max-h-(--markdown-editor-max-h) w-full overflow-auto rounded-lg border border-input bg-background p-3 prose prose-coss prose-sm max-w-none md:h-(--markdown-editor-max-h)`}
          dangerouslySetInnerHTML={{ __html: previewHtml }}
        />
      </div>
    );
  }

  return (
    <div style={editorStyle} className="w-full">
      <textarea
        ref={textareaRef}
        id={id}
        name={name}
        rows={rows}
        placeholder={placeholder}
        required={required}
        value={value}
        onChange={handleTextareaChange}
        onKeyDown={handleKeyDown}
        onPaste={handlePaste}
        className={`${textareaBaseClass} ${heightClass} max-h-(--markdown-editor-max-h) resize-y`}
      />
    </div>
  );
}
