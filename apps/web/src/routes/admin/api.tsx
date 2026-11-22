import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import { requestLlmChat } from "../../scripts/admin-llm";
import { buildHead } from "../../lib/seo";
import "../../styles/pages/admin-api.css";

export const Route = createFileRoute("/admin/api")({
  head: () => buildHead({ title: "子衿的个人博客后台", description: "API 管理" }),
  component: AdminApiPage,
});

type ConfigResponse = {
  ok: boolean;
  config?: Record<string, string>;
  message?: string;
};

function AdminApiPage() {
  useEffect(() => {
    const statusEl = document.getElementById("status-llm");

    async function fetchConfig() {
      try {
        const res = await fetch("/api/env-config");
        const data = (await res.json()) as ConfigResponse;
        if (data.ok && data.config) {
          const conf = data.config;

          (document.getElementById("llm-base-url") as HTMLInputElement).value =
            conf.LLM_BASE_URL || "";
          (document.getElementById("llm-model") as HTMLInputElement).value = conf.LLM_MODEL || "";
          if (conf.LLM_API_KEY === "true") {
            (document.getElementById("llm-api-key") as HTMLInputElement).value = "********";
          }
          updateBadge(
            "llm",
            conf.LLM_API_KEY === "true" && !!conf.LLM_BASE_URL && !!conf.LLM_MODEL,
          );
        }
      } catch (err) {
        console.error("Failed to load env config", err);
      }
    }

    function updateBadge(prefix: string, isOk: boolean) {
      const badge = document.getElementById(`badge-${prefix}`);
      if (badge) {
        badge.textContent = isOk ? "已配置" : "未配置";
        badge.className = isOk ? "section-badge is-ok" : "section-badge";
      }
    }

    async function saveConfig() {
      if (statusEl) {
        statusEl.textContent = "保存中...";
        statusEl.className = "save-status is-info";
      }

      const baseUrl = (document.getElementById("llm-base-url") as HTMLInputElement).value.trim();
      const apiKey = (document.getElementById("llm-api-key") as HTMLInputElement).value.trim();
      const model = (document.getElementById("llm-model") as HTMLInputElement).value.trim();

      const updates: Record<string, string> = {
        LLM_BASE_URL: baseUrl,
        LLM_MODEL: model,
      };
      if (apiKey && apiKey !== "********") {
        updates.LLM_API_KEY = apiKey;
      }

      try {
        const res = await fetch("/api/env-config", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(updates),
        });
        const data = (await res.json()) as ConfigResponse;

        if (data.ok) {
          if (statusEl) {
            statusEl.textContent = "保存成功，正在测试连接...";
            statusEl.className = "save-status is-info";
          }
          const conf = data.config;
          if (conf) {
            updateBadge(
              "llm",
              conf.LLM_API_KEY === "true" && !!conf.LLM_BASE_URL && !!conf.LLM_MODEL,
            );
          }

          if (apiKey && apiKey !== "********") {
            (document.getElementById("llm-api-key") as HTMLInputElement).value = "********";
          }

          try {
            const reply = await requestLlmChat({
              baseUrl,
              model,
              apiKey: apiKey === "********" ? "" : apiKey,
              messages: [{ role: "user", content: "Hello, reply with OK only." }],
              maxTokens: 100,
            });
            if (statusEl) {
              statusEl.textContent = `保存并连接成功: ${reply.trim().substring(0, 50)}`;
              statusEl.className = "save-status is-success";
            }
          } catch (testErr) {
            if (statusEl) {
              statusEl.textContent =
                "保存成功，但连接失败: " +
                (testErr instanceof Error ? testErr.message : String(testErr));
              statusEl.className = "save-status is-error";
            }
          }
        } else {
          throw new Error(data.message || "保存失败");
        }
      } catch (err) {
        if (statusEl) {
          statusEl.textContent = String(err);
          statusEl.className = "save-status is-error";
        }
      }
      setTimeout(() => {
        if (statusEl) statusEl.textContent = "";
      }, 5000);
    }

    document.getElementById("btn-save-llm")?.addEventListener("click", saveConfig);

    let detectTimeout: number | undefined;

    async function detectModels(prefix: string) {
      const baseUrl = (
        document.getElementById(`${prefix}-base-url`) as HTMLInputElement
      ).value.trim();
      let apiKey = (document.getElementById(`${prefix}-api-key`) as HTMLInputElement).value.trim();
      if (apiKey === "********") apiKey = "";

      const badge = document.getElementById(`badge-${prefix}`);
      if (!baseUrl) {
        if (badge && badge.textContent !== "已配置") badge.textContent = "未配置";
        return;
      }

      if (badge) {
        badge.textContent = "检测中...";
        badge.className = "section-badge";
      }

      try {
        const res = await fetch("/api/llm-models", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ baseUrl, apiKey, type: prefix }),
        });
        const data = (await res.json()) as { ok: boolean; models?: Array<{ id: string }> };

        if (data.ok && data.models) {
          const listId = `${prefix}-model-list`;
          const list = document.getElementById(listId);
          if (list) {
            list.innerHTML = data.models
              .map((m) => `<li class="combobox-item">${m.id}</li>`)
              .join("");
          }

          // Auto-select first model if empty
          const input = document.getElementById(`${prefix}-model`) as HTMLInputElement;
          if (input && !input.value && data.models.length > 0) {
            input.value = data.models[0].id;
          }

          if (badge) {
            badge.textContent = `已检测到 ${data.models.length} 个模型`;
            badge.className = "section-badge is-ok";
          }
        } else {
          if (badge) {
            badge.textContent = "获取模型失败";
            badge.className = "section-badge is-error";
          }
        }
      } catch {
        if (badge) {
          badge.textContent = "获取模型失败";
          badge.className = "section-badge is-error";
        }
      }
    }

    const triggerDetect = () => {
      clearTimeout(detectTimeout);
      detectTimeout = window.setTimeout(() => detectModels("llm"), 800);
    };
    const baseUrlInput = document.getElementById("llm-base-url");
    const apiKeyInput = document.getElementById("llm-api-key");
    baseUrlInput?.addEventListener("input", triggerDetect);
    apiKeyInput?.addEventListener("input", triggerDetect);

    // Custom Combobox Logic
    let documentClickListener: ((e: MouseEvent) => void) | null = null;
    function setupCombobox() {
      const input = document.getElementById("llm-model") as HTMLInputElement;
      const toggle = input?.nextElementSibling as HTMLButtonElement;
      const list = document.getElementById("llm-model-list") as HTMLUListElement;

      if (!input || !toggle || !list) return;

      let selecting = false;

      // Toggle list
      const onToggle = (e: MouseEvent) => {
        e.stopPropagation();
        const isShowing = list.classList.contains("show");
        document.querySelectorAll(".combobox-list").forEach((el) => el.classList.remove("show"));
        if (!isShowing && list.children.length > 0) {
          list
            .querySelectorAll(".combobox-item")
            .forEach((item) => ((item as HTMLElement).style.display = "block"));
          list.classList.add("show");
        }
      };
      toggle.addEventListener("click", onToggle);

      // Select item
      const onListClick = (e: MouseEvent) => {
        const item = (e.target as HTMLElement).closest(".combobox-item");
        if (item) {
          selecting = true;
          input.value = item.textContent || "";
          list.classList.remove("show");
          // Allow other listeners (e.g. outside change handlers) to react,
          // but suppress the filter handler from re-opening the list.
          setTimeout(() => {
            selecting = false;
          }, 0);
        }
      };
      list.addEventListener("click", onListClick);

      // Close on outside click
      documentClickListener = (e: MouseEvent) => {
        const wrapper = input.closest(".model-combobox");
        if (wrapper && !wrapper.contains(e.target as Node)) {
          list.classList.remove("show");
        }
      };
      document.addEventListener("click", documentClickListener);

      // Filter on typing (user-initiated only)
      const onInput = () => {
        if (selecting) return;
        const val = input.value.toLowerCase();
        const items = list.querySelectorAll(".combobox-item");
        let hasVisible = false;
        items.forEach((item) => {
          const match = (item.textContent || "").toLowerCase().includes(val);
          (item as HTMLElement).style.display = match ? "block" : "none";
          if (match) hasVisible = true;
        });
        if (hasVisible) {
          list.classList.add("show");
        } else {
          list.classList.remove("show");
        }
      };
      input.addEventListener("input", onInput);

      // Show full list on focus (only if items exist)
      const onFocus = () => {
        if (list.children.length > 0) {
          list
            .querySelectorAll(".combobox-item")
            .forEach((item) => ((item as HTMLElement).style.display = "block"));
          list.classList.add("show");
        }
      };
      input.addEventListener("focus", onFocus);
    }

    setupCombobox();

    // Password toggle
    const toggleButtons = Array.from(
      document.querySelectorAll<HTMLElement>(".btn-toggle-password"),
    );
    const onTogglePassword = (btn: HTMLElement) => {
      const input = btn.previousElementSibling as HTMLInputElement;
      if (input.type === "password") {
        input.type = "text";
      } else {
        input.type = "password";
      }
    };
    const toggleListeners: Array<() => void> = [];
    toggleButtons.forEach((btn) => {
      const listener = () => onTogglePassword(btn);
      btn.addEventListener("click", listener);
      toggleListeners.push(() => btn.removeEventListener("click", listener));
    });

    // Initial load
    void fetchConfig();

    return () => {
      document.getElementById("btn-save-llm")?.removeEventListener("click", saveConfig);
      baseUrlInput?.removeEventListener("input", triggerDetect);
      apiKeyInput?.removeEventListener("input", triggerDetect);
      if (documentClickListener) document.removeEventListener("click", documentClickListener);
      toggleListeners.forEach((off) => off());
    };
  }, []);

  return (
    <div>
      <div className="admin-page-header">
        <h1 className="admin-page-title">API 管理</h1>
        <p className="admin-page-desc">配置 LLM API 连接信息，供后台 AI 功能调用。</p>
      </div>

      <section className="form-section" id="card-llm">
        <div className="section-header">
          <h2 className="section-title">LLM API 设置</h2>
          <span className="section-badge" id="badge-llm">
            检测中
          </span>
        </div>
        <div className="llm-fields">
          <div className="field-group">
            <label htmlFor="llm-base-url" className="field-label">
              Base URL
            </label>
            <input
              id="llm-base-url"
              type="url"
              className="field-input"
              placeholder="https://api.openai.com/v1"
            />
          </div>
          <div className="field-group">
            <label htmlFor="llm-api-key" className="field-label">
              API Key
            </label>
            <div className="password-input-wrapper">
              <input
                id="llm-api-key"
                type="password"
                className="field-input"
                placeholder="输入 API Key (留空表示不修改)"
              />
              <button type="button" className="btn-toggle-password" tabIndex={-1}>
                <svg
                  className="icon-eye"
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
                  <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
              </button>
            </div>
          </div>
          <div className="field-group">
            <label htmlFor="llm-model" className="field-label">
              模型名称
            </label>
            <div className="model-combobox">
              <input
                id="llm-model"
                type="text"
                className="field-input"
                placeholder="gpt-4o-mini"
                autoComplete="off"
              />
              <button type="button" className="combobox-toggle" tabIndex={-1}>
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
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </button>
              <ul id="llm-model-list" className="combobox-list"></ul>
            </div>
          </div>
          <div className="llm-actions">
            <button type="button" id="btn-save-llm" className="btn-primary btn-small">
              保存并测试
            </button>
            <span id="status-llm" className="save-status"></span>
          </div>
        </div>
      </section>
    </div>
  );
}
