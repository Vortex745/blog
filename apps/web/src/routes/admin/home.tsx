import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import {
  fetchLlmSettings,
  getLlmSettings,
  hasLlmSettings,
  requestLlmChat,
} from "../../scripts/admin-llm";
import { showElementStatus } from "../../scripts/admin-status";
import { buildHead } from "../../lib/seo";
import "../../styles/pages/admin-home.css";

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
  const statusRef = useRef<HTMLElement | null>(null);

  const homeQuery = useQuery({
    queryKey: ["admin-home"],
    queryFn: async (): Promise<GeneratedHome> => {
      const res = await fetch("/api/home");
      if (!res.ok) return EMPTY_HOME;
      const data = (await res.json()) as HomeResponse;
      return data.home ?? EMPTY_HOME;
    },
  });

  // 云端数据到达后同步工作副本：渲染期派生式调整（React 官方推荐替代 effect 同步）。
  const [lastHomeData, setLastHomeData] = useState(homeQuery.data);
  if (homeQuery.data && homeQuery.data !== lastHomeData) {
    setLastHomeData(homeQuery.data);
    setGenerated(homeQuery.data);
    setGuidance(homeQuery.data.guidance || "");
  }

  function showStatus(text: string, type: string) {
    showElementStatus(statusRef.current, text, type, { keepInfo: true });
  }

  async function generate() {
    let settings = getLlmSettings();
    if (!hasLlmSettings(settings)) {
      settings = await fetchLlmSettings();
    }
    if (!hasLlmSettings(settings)) {
      showStatus("请先在 API 管理中配置 LLM API", "error");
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
    showStatus("正在生成今日内容...", "info");

    try {
      const content = await requestLlmChat({
        messages: [
          { role: "system", content: "你是个人博客首页文案助手，输出必须是可解析的 JSON。" },
          { role: "user", content: prompt },
        ],
        temperature: 0.8,
        onSlow: () => showStatus("API 响应较慢，请继续等待...", "info"),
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
      showStatus("今日内容已生成并保存", "success");
    } catch (err) {
      showStatus("生成失败: " + (err instanceof Error ? err.message : String(err)), "error");
    } finally {
      setGenerating(false);
    }
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!generated.heroTitle && !generated.heroLead && !generated.quoteText) {
      showStatus("请先生成今日内容", "error");
      return;
    }
    const next: GeneratedHome = {
      ...generated,
      guidance: guidance.trim() || generated.guidance || "",
      generatedDate: generated.generatedDate || todayKey(),
    };
    await saveHomeData(next);
    setGenerated(next);
    await queryClient.invalidateQueries({ queryKey: ["admin-home"] });
    showStatus("已保存今日内容", "success");
  }

  async function reset() {
    if (!(await window.showConfirmDialog("确定要清除今日生成结果吗？"))) return;
    const next = EMPTY_HOME;
    setGenerated(next);
    setGuidance("");
    await saveHomeData(next);
    await queryClient.invalidateQueries({ queryKey: ["admin-home"] });
    showStatus("已清除今日结果", "success");
  }

  const isToday = generated.generatedDate === todayKey();

  return (
    <div>
      <div className="admin-page-header">
        <h1 className="admin-page-title">首页管理</h1>
        <p className="admin-page-desc">引导 AI 为首页自动生成每日前言和引言。</p>
      </div>

      <form id="home-form" className="admin-form" onSubmit={save}>
        <section className="form-section">
          <div className="section-header">
            <h2 className="section-title">生成方向</h2>
            <span id="daily-badge" className={isToday ? "section-badge is-ok" : "section-badge"}>
              {isToday ? "今日已生成" : "今日未生成"}
            </span>
          </div>
          <p className="section-desc">
            后台不再手动添加前言和引言，只填写当天想要的表达方向，再由 AI 生成内容。
          </p>

          <div className="field-group">
            <label htmlFor="generation-guidance" className="field-label">
              修改方向
            </label>
            <textarea
              id="generation-guidance"
              name="guidance"
              className="field-input field-textarea"
              rows={4}
              placeholder="例如：今天更偏技术复盘，语气克制一点，强调设计与工程的连接。"
              value={guidance}
              onChange={(event) => setGuidance(event.target.value)}
            />
            <span className="field-hint">
              留空也可以生成，填写后会影响标题、描述和引言的语气与主题。
            </span>
          </div>

          <div className="form-actions">
            <button
              type="button"
              id="btn-generate-daily"
              className="btn-primary"
              disabled={generating}
              onClick={generate}
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z" />
              </svg>
              生成今日内容
            </button>
            <button type="submit" className="btn-secondary">
              保存结果
            </button>
            <button type="button" id="btn-reset" className="btn-secondary" onClick={reset}>
              清除今日结果
            </button>
            <span id="save-status" className="save-status" ref={statusRef}></span>
          </div>
        </section>

        <section className="form-section">
          <div className="section-header">
            <h2 className="section-title">今日生成结果</h2>
            <span id="generated-date" className="section-badge">
              {generated.generatedDate || "未保存"}
            </span>
          </div>

          <div className="preview-grid">
            <div className="preview-box">
              <span className="preview-label">前言</span>
              <div className="preview-hero">
                <h3 id="preview-title" className="preview-title" style={{ whiteSpace: "pre-line" }}>
                  {generated.heroTitle || "等待生成"}
                </h3>
                <p id="preview-lead" className="preview-lead">
                  {generated.heroLead || "填写方向后生成今日首页前言。"}
                </p>
              </div>
            </div>

            <div className="preview-box">
              <span className="preview-label">引言</span>
              <div className="preview-quote">
                <span className="preview-quote-tag">引言</span>
                <blockquote id="preview-quote-text" className="preview-quote-body">
                  {generated.quoteText || "等待生成"}
                </blockquote>
                <div className="preview-quote-author">
                  <span className="preview-quote-line"></span>
                  <span id="preview-quote-author">{generated.quoteAuthor || "AI"}</span>
                </div>
              </div>
            </div>
          </div>
        </section>
      </form>
    </div>
  );
}
