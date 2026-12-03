import { Alert, AlertDescription } from "@blog/ui/ui/alert";
import { Button } from "@blog/ui/ui/button";
import { Collapsible, CollapsiblePanel } from "@blog/ui/ui/collapsible";
import { Input } from "@blog/ui/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@blog/ui/ui/toggle-group";
import { PenIcon } from "@blog/ui/icons";
import { useCallback, useRef, useState } from "react";
import { useUndoableText } from "../../lib/admin-undo";
import { ensureLlmSettings, runAiPolish } from "../../scripts/admin-ai-polish";

export type PolishPresetItem = {
  key: string;
  label: string;
  systemPrompt: string;
};

type PolishPhase =
  | { kind: "idle" }
  | { kind: "running"; statusText: string }
  | { kind: "error"; message: string }
  | { kind: "preview"; original: string; polished: string; statusText: string };

type AdminAiPolishPanelProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sourceContent: string;
  presets: readonly PolishPresetItem[];
  customPlaceholder: string;
  onApply: (polishedText: string) => void;
  ids?: {
    panel?: string;
    run?: string;
    cancel?: string;
    custom?: string;
    status?: string;
    diff?: string;
    apply?: string;
    discard?: string;
  };
};

export function AdminAiPolishPanel({
  open,
  onOpenChange,
  sourceContent,
  presets,
  customPlaceholder,
  onApply,
  ids,
}: AdminAiPolishPanelProps) {
  const [selectedPreset, setSelectedPreset] = useState(presets[0]?.key ?? "polite");
  const customPromptField = useUndoableText("");
  const customPrompt = customPromptField.value;
  const [phase, setPhase] = useState<PolishPhase>({ kind: "idle" });
  const [wasOpen, setWasOpen] = useState(open);
  const reqSeqRef = useRef(0);

  if (wasOpen !== open) {
    setWasOpen(open);
    if (!open) {
      customPromptField.reset("");
      setPhase({ kind: "idle" });
    }
  }

  const attachPanelRef = useCallback(
    (node: HTMLDivElement | null) => {
      if (!node || !open) return;
      return () => {
        reqSeqRef.current += 1;
      };
    },
    [open],
  );

  function resetAndClose() {
    reqSeqRef.current += 1;
    customPromptField.reset("");
    setPhase({ kind: "idle" });
    onOpenChange(false);
  }

  async function handleRun() {
    const content = sourceContent.trim();
    if (!content) {
      setPhase({ kind: "error", message: "没有可润色的内容" });
      return;
    }

    const seq = ++reqSeqRef.current;
    if (!(await ensureLlmSettings())) {
      if (reqSeqRef.current !== seq) return;
      setPhase({ kind: "error", message: "LLM API 未配置，请前往 API 管理页面配置" });
      return;
    }
    if (reqSeqRef.current !== seq) return;

    const activePreset = presets.find((p) => p.key === selectedPreset) ?? presets[0];
    const systemPrompt = customPrompt.trim() || activePreset?.systemPrompt || "";
    setPhase({ kind: "running", statusText: "正在润色中，请稍候..." });

    try {
      const polished = await runAiPolish({
        content,
        systemPrompt,
        onSlow: () => {
          if (reqSeqRef.current === seq) {
            setPhase({ kind: "running", statusText: "API 响应较慢，请继续等待..." });
          }
        },
      });
      if (reqSeqRef.current !== seq) return;
      setPhase({
        kind: "preview",
        original: content,
        polished,
        statusText: "润色完成，请预览对比",
      });
    } catch (err) {
      if (reqSeqRef.current !== seq) return;
      setPhase({
        kind: "error",
        message: "润色失败: " + (err instanceof Error ? err.message : String(err)),
      });
    }
  }

  function handleApply() {
    if (phase.kind !== "preview") return;
    onApply(phase.polished);
    resetAndClose();
  }

  function handleDiscard() {
    reqSeqRef.current += 1;
    setPhase({ kind: "idle" });
  }

  return (
    <Collapsible open={open} onOpenChange={onOpenChange}>
      <CollapsiblePanel id={ids?.panel}>
        <div
          ref={attachPanelRef}
          className="mt-1.5 flex flex-col gap-2.5 rounded-lg border bg-muted/25 p-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <ToggleGroup
              variant="outline"
              size="sm"
              value={[selectedPreset]}
              onValueChange={(next) => {
                if (next[0]) setSelectedPreset(String(next[0]));
              }}
            >
              {presets.map((preset) => (
                <ToggleGroupItem key={preset.key} value={preset.key}>
                  {preset.label}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>

            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                id={ids?.run}
                size="xs"
                loading={phase.kind === "running"}
                onClick={() => void handleRun()}
              >
                <PenIcon className="size-3.5" />
                <span>润色</span>
              </Button>
              <Button
                type="button"
                id={ids?.cancel}
                size="xs"
                variant="outline"
                onClick={resetAndClose}
              >
                收起
              </Button>
            </div>
          </div>

          <Input
            id={ids?.custom}
            size="sm"
            type="text"
            placeholder={customPlaceholder}
            {...customPromptField.bind}
          />

          {phase.kind !== "idle" && (
            <Alert
              id={ids?.status}
              variant={
                phase.kind === "error" ? "error" : phase.kind === "preview" ? "success" : "info"
              }
            >
              <AlertDescription>
                {phase.kind === "error" ? phase.message : phase.statusText}
              </AlertDescription>
            </Alert>
          )}

          {phase.kind === "preview" && (
            <div id={ids?.diff} className="flex flex-col gap-2 border-t border-border pt-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-xs text-muted-foreground">对比</span>
                <div className="flex items-center gap-1.5">
                  <Button type="button" id={ids?.apply} size="xs" onClick={handleApply}>
                    应用
                  </Button>
                  <Button
                    type="button"
                    id={ids?.discard}
                    size="xs"
                    variant="outline"
                    onClick={handleDiscard}
                  >
                    放弃
                  </Button>
                </div>
              </div>

              <div className="grid gap-2.5 md:grid-cols-2">
                <div className="flex flex-col gap-1 rounded-lg bg-background p-2.5">
                  <span className="font-medium text-xs text-success-foreground">润色后</span>
                  <div className="max-h-44 overflow-y-auto font-mono text-xs whitespace-pre-wrap text-foreground">
                    {phase.polished}
                  </div>
                </div>

                <div className="flex flex-col gap-1 rounded-lg bg-background p-2.5">
                  <span className="font-medium text-xs text-muted-foreground">原文</span>
                  <div className="max-h-44 overflow-y-auto font-mono text-xs whitespace-pre-wrap text-muted-foreground">
                    {phase.original}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </CollapsiblePanel>
    </Collapsible>
  );
}
