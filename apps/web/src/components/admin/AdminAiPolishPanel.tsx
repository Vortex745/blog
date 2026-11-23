import { Alert, AlertDescription } from "@blog/ui/ui/alert";
import { Button } from "@blog/ui/ui/button";
import { Card, CardHeader, CardPanel, CardTitle } from "@blog/ui/ui/card";
import { Collapsible, CollapsiblePanel } from "@blog/ui/ui/collapsible";
import { Frame, FramePanel } from "@blog/ui/ui/frame";
import { Input } from "@blog/ui/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@blog/ui/ui/toggle-group";
import { SparklesIcon } from "lucide-react";
import { useState } from "react";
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
  const [customPrompt, setCustomPrompt] = useState("");
  const [phase, setPhase] = useState<PolishPhase>({ kind: "idle" });

  function resetAndClose() {
    setPhase({ kind: "idle" });
    onOpenChange(false);
  }

  async function handleRun() {
    const content = sourceContent.trim();
    if (!content) {
      setPhase({ kind: "error", message: "没有可润色的内容" });
      return;
    }
    if (!(await ensureLlmSettings())) {
      setPhase({ kind: "error", message: "LLM API 未配置，请前往 API 管理页面配置" });
      return;
    }

    const activePreset = presets.find((p) => p.key === selectedPreset) ?? presets[0];
    const systemPrompt = customPrompt.trim() || activePreset?.systemPrompt || "";

    setPhase({ kind: "running", statusText: "正在润色中，请稍候..." });

    try {
      const polished = await runAiPolish({
        content,
        systemPrompt,
        onSlow: () => setPhase({ kind: "running", statusText: "API 响应较慢，请继续等待..." }),
      });
      setPhase({
        kind: "preview",
        original: content,
        polished,
        statusText: "润色完成，请预览对比",
      });
    } catch (err) {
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
    setPhase({ kind: "idle" });
  }

  return (
    <Collapsible open={open} onOpenChange={onOpenChange}>
      <CollapsiblePanel id={ids?.panel}>
        <Frame className="mt-2">
          <FramePanel className="flex flex-col gap-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-sm text-foreground">AI 润色</span>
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
              </div>

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  id={ids?.run}
                  size="sm"
                  loading={phase.kind === "running"}
                  onClick={() => void handleRun()}
                >
                  <SparklesIcon className="size-3.5" />
                  <span>执行润色</span>
                </Button>
                <Button
                  type="button"
                  id={ids?.cancel}
                  size="sm"
                  variant="outline"
                  onClick={resetAndClose}
                >
                  取消
                </Button>
              </div>
            </div>

            <Input
              id={ids?.custom}
              type="text"
              placeholder={customPlaceholder}
              value={customPrompt}
              onChange={(event) => setCustomPrompt(event.target.value)}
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
              <div id={ids?.diff} className="flex flex-col gap-3 rounded-xl border bg-muted/30 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-xs text-muted-foreground">润色结果预览</span>
                  <div className="flex items-center gap-2">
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

                <div className="grid gap-3 md:grid-cols-2">
                  <Card>
                    <CardHeader className="px-3 py-2">
                      <CardTitle className="text-xs text-success-foreground">润色后</CardTitle>
                    </CardHeader>
                    <CardPanel className="max-h-56 overflow-y-auto px-3 pb-3 font-mono text-xs whitespace-pre-wrap text-foreground">
                      {phase.polished}
                    </CardPanel>
                  </Card>

                  <Card>
                    <CardHeader className="px-3 py-2">
                      <CardTitle className="text-xs text-muted-foreground">原始内容</CardTitle>
                    </CardHeader>
                    <CardPanel className="max-h-56 overflow-y-auto px-3 pb-3 font-mono text-xs whitespace-pre-wrap text-muted-foreground">
                      {phase.original}
                    </CardPanel>
                  </Card>
                </div>
              </div>
            )}
          </FramePanel>
        </Frame>
      </CollapsiblePanel>
    </Collapsible>
  );
}
