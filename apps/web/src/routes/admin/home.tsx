import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { confirmDialog, toastManager } from "@blog/ui";
import { Alert, AlertDescription } from "@blog/ui/ui/alert";
import { Badge } from "@blog/ui/ui/badge";
import { Button } from "@blog/ui/ui/button";
import {
  Card,
  CardAction,
  CardDescription,
  CardFooter,
  CardHeader,
  CardPanel,
  CardTitle,
} from "@blog/ui/ui/card";
import { Field, FieldDescription, FieldLabel } from "@blog/ui/ui/field";
import { Frame, FrameHeader, FramePanel, FrameTitle } from "@blog/ui/ui/frame";
import { Separator } from "@blog/ui/ui/separator";
import { Textarea } from "@blog/ui/ui/textarea";
import { SparklesIcon } from "lucide-react";
import { useState } from "react";
import {
  fetchLlmSettings,
  getLlmSettings,
  hasLlmSettings,
  requestLlmChat,
} from "../../scripts/admin-llm";
import { buildHead } from "../../lib/seo";

export const Route = createFileRoute("/admin/home")({
  head: () => buildHead({ title: "子衿的个人博客后台", description: "首页管理" }),
  component: AdminHomePage,
});

type GeneratedHome = {
  generatedDate: string;
  guidance: string;
  heroTitle: string;
  heroLead: string;
  quoteText: string;
  quoteAuthor: string;
};

type StatusState = {
  text: string;
  variant: "info" | "success" | "error";
};

const EMPTY_HOME: GeneratedHome = {
  generatedDate: "",
  guidance: "",
  heroTitle: "",
  heroLead: "",
  quoteText: "",
  quoteAuthor: "",
};

type HomeResponse = { ok: boolean; home?: GeneratedHome };

function todayKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function parseGeneratedJson(content: string) {
  const cleaned = content
    .trim()
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/i, "")
    .trim();
  const jsonStart = cleaned.indexOf("{");
  const jsonEnd = cleaned.lastIndexOf("}");
  const jsonText =
    jsonStart >= 0 && jsonEnd > jsonStart ? cleaned.slice(jsonStart, jsonEnd + 1) : cleaned;
  const data = JSON.parse(jsonText) as Partial<GeneratedHome>;
  return {
    heroTitle: String(data.heroTitle || "").trim(),
    heroLead: String(data.heroLead || "").trim(),
    quoteText: String(data.quoteText || "").trim(),
    quoteAuthor: String(data.quoteAuthor || "").trim(),
  };
}

async function saveHomeData(data: GeneratedHome) {
  // PUT body 为裸对象而非 { home } 包装；会话鉴权由同源 cookie 自动携带。
  const res = await fetch("/api/home", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error("保存失败");
}

function AdminHomePage() {
  const queryClient = useQueryClient();
  const [guidance, setGuidance] = useState("");
  const [generated, setGenerated] = useState<GeneratedHome>(EMPTY_HOME);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<StatusState | null>(null);

  const homeQuery = useQuery({
    queryKey: ["admin-home"],
    queryFn: async (): Promise<GeneratedHome> => {
      const res = await fetch("/api/home");
      if (!res.ok) return EMPTY_HOME;
      const data = (await res.json()) as HomeResponse;
      return data.home ?? EMPTY_HOME;
    },
  });

  // 云端数据到达后同步工作副本：渲染期派生式调整。
  const [lastHomeData, setLastHomeData] = useState(homeQuery.data);
  if (homeQuery.data && homeQuery.data !== lastHomeData) {
    setLastHomeData(homeQuery.data);
    setGenerated(homeQuery.data);
    setGuidance(homeQuery.data.guidance || "");
  }

  function updateStatus(text: string, variant: StatusState["variant"]) {
    setStatus({ text, variant });
  }

  async function generate() {
    let settings = getLlmSettings();
    if (!hasLlmSettings(settings)) {
      settings = await fetchLlmSettings();
    }
    if (!hasLlmSettings(settings)) {
      updateStatus("请先在 API 管理中配置 LLM API", "error");
      return;
    }

    const date = todayKey();
    const nextGuidance = guidance.trim() || "保持克制、真诚、适合个人博客首页的表达。";
    const prompt = `今天日期：${date}
生成方向：${nextGuidance}

请为个人博客首页生成每日前言和引言，要求：
1. heroTitle 为首页主标题，12 个汉字以内，可以包含一次换行。
2. heroLead 为首页描述，60 个汉字以内。
3. quoteText 为引言内容，40 个汉字以内。
4. quoteAuthor 为引言署名，可为“AI”或贴合内容的短署名。
5. 只输出 JSON，不要输出 Markdown 或解释。

JSON 字段：heroTitle, heroLead, quoteText, quoteAuthor。`;

    setGenerating(true);
    updateStatus("正在生成今日内容...", "info");

    try {
      const content = await requestLlmChat({
        messages: [
          { role: "system", content: "你是个人博客首页文案助手，输出必须是可解析的 JSON。" },
          { role: "user", content: prompt },
        ],
        temperature: 0.8,
        onSlow: () => updateStatus("API 响应较慢，请继续等待...", "info"),
      });
      const result = parseGeneratedJson(content);
      const next: GeneratedHome = {
        ...generated,
        ...result,
        guidance: nextGuidance,
        generatedDate: date,
      };
      setGenerated(next);
      setGuidance(nextGuidance);
      await saveHomeData(next);
      await queryClient.invalidateQueries({ queryKey: ["admin-home"] });
      updateStatus("今日内容已生成并保存", "success");
      toastManager.add({ title: "今日内容已生成并保存", type: "success" });
    } catch (err) {
      updateStatus("生成失败: " + (err instanceof Error ? err.message : String(err)), "error");
    } finally {
      setGenerating(false);
    }
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!generated.heroTitle && !generated.heroLead && !generated.quoteText) {
      updateStatus("请先生成今日内容", "error");
      return;
    }
    setSaving(true);
    try {
      const next: GeneratedHome = {
        ...generated,
        guidance: guidance.trim() || generated.guidance || "",
        generatedDate: generated.generatedDate || todayKey(),
      };
      await saveHomeData(next);
      setGenerated(next);
      await queryClient.invalidateQueries({ queryKey: ["admin-home"] });
      updateStatus("已保存今日内容", "success");
      toastManager.add({ title: "已保存今日内容", type: "success" });
    } catch (err) {
      updateStatus("保存失败: " + (err instanceof Error ? err.message : String(err)), "error");
    } finally {
      setSaving(false);
    }
  }

  async function reset() {
    if (!(await confirmDialog("确定要清除今日生成结果吗？"))) return;
    try {
      const next = EMPTY_HOME;
      setGenerated(next);
      setGuidance("");
      await saveHomeData(next);
      await queryClient.invalidateQueries({ queryKey: ["admin-home"] });
      updateStatus("已清除今日结果", "success");
    } catch (err) {
      updateStatus("清除失败: " + (err instanceof Error ? err.message : String(err)), "error");
    }
  }

  const isToday = generated.generatedDate === todayKey();

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="font-heading text-2xl font-semibold tracking-tight text-foreground">
          首页管理
        </h1>
        <p className="text-muted-foreground text-sm">引导 AI 为首页自动生成每日前言和引言。</p>
      </div>

      <form id="home-form" className="flex flex-col gap-6" onSubmit={save}>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">生成方向</CardTitle>
            <CardDescription>
              后台不再手动添加前言和引言，只填写当天想要的表达方向，再由 AI 生成内容。
            </CardDescription>
            <CardAction>
              <Badge id="daily-badge" variant={isToday ? "success" : "secondary"}>
                {isToday ? "今日已生成" : "今日未生成"}
              </Badge>
            </CardAction>
          </CardHeader>

          <CardPanel className="flex flex-col gap-4">
            <Field className="w-full">
              <FieldLabel htmlFor="generation-guidance">修改方向</FieldLabel>
              <Textarea
                id="generation-guidance"
                name="guidance"
                rows={4}
                placeholder="例如：今天更偏技术复盘，语气克制一点，强调设计与工程的连接。"
                value={guidance}
                onChange={(event) => setGuidance(event.target.value)}
              />
              <FieldDescription>
                留空也可以生成，填写后会影响标题、描述和引言的语气与主题。
              </FieldDescription>
            </Field>

            {status && (
              <Alert id="save-status" variant={status.variant}>
                <AlertDescription>{status.text}</AlertDescription>
              </Alert>
            )}
          </CardPanel>

          <CardFooter className="flex flex-wrap items-center gap-2 border-t pt-4">
            <Button
              type="button"
              id="btn-generate-daily"
              loading={generating}
              onClick={() => void generate()}
            >
              <SparklesIcon />
              <span>生成今日内容</span>
            </Button>
            <Button type="submit" variant="outline" loading={saving}>
              保存结果
            </Button>
            <Button
              type="button"
              id="btn-reset"
              variant="destructive-outline"
              onClick={() => void reset()}
            >
              清除今日结果
            </Button>
          </CardFooter>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">今日生成结果</CardTitle>
            <CardAction>
              <Badge id="generated-date" variant="outline">
                {generated.generatedDate || "未保存"}
              </Badge>
            </CardAction>
          </CardHeader>

          <CardPanel>
            <div className="grid gap-4 md:grid-cols-2">
              <Frame>
                <FrameHeader>
                  <FrameTitle>前言</FrameTitle>
                </FrameHeader>
                <FramePanel className="flex flex-col gap-3">
                  <h3
                    id="preview-title"
                    className="font-heading text-xl font-semibold tracking-tight text-foreground whitespace-pre-line"
                  >
                    {generated.heroTitle || "等待生成"}
                  </h3>
                  <p id="preview-lead" className="text-muted-foreground text-sm leading-relaxed">
                    {generated.heroLead || "填写方向后生成今日首页前言。"}
                  </p>
                </FramePanel>
              </Frame>

              <Frame>
                <FrameHeader>
                  <FrameTitle>引言</FrameTitle>
                </FrameHeader>
                <FramePanel className="flex min-w-0 flex-col justify-between gap-4">
                  <blockquote
                    id="preview-quote-text"
                    className="text-sm leading-relaxed text-foreground italic wrap-break-word"
                  >
                    {generated.quoteText || "等待生成"}
                  </blockquote>
                  <div className="flex min-w-0 items-center gap-2 text-muted-foreground text-xs">
                    <Separator className="w-6" />
                    <span id="preview-quote-author" className="min-w-0 wrap-break-word">
                      {generated.quoteAuthor || "AI"}
                    </span>
                  </div>
                </FramePanel>
              </Frame>
            </div>
          </CardPanel>
        </Card>
      </form>
    </div>
  );
}
