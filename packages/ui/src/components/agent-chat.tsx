import { useEffect, useRef } from "react";
import "../styles/agent-chat.css";

// 访客侧悬浮 AI 聊天：面板 + 触发按钮（原 agent-chat.astro + agent-chat.ts 的 React 化）。
// 状态机 closed/idle/streaming 与 SSE 消费逻辑保持原实现；组件挂在 outlet 外，
// 跨导航永不卸载（替代 astro transition:persist）。

type ChatPhase = "closed" | "idle" | "streaming";
type ChatMessage = { role: "user" | "assistant"; content: string };
type ChatEvent =
  | { type: "text.delta"; delta: string }
  | { type: "run.completed"; content: string }
  | { type: "run.failed"; message: string };

const SESSION_KEY = "agent-chat-session-id";
const HISTORY_KEY = "agent-chat-history";
const HISTORY_LIMIT = 50;
const SESSION_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FALLBACK_ERROR = "AI 助手暂时不可用，请稍后再试。";
const INTERRUPTED_ERROR = "连接中断，请稍后重试";

let phase: ChatPhase = "closed";
let busy = false;
let controller: AbortController | null = null;
let messages: ChatMessage[] = [];
let els: {
  root: HTMLElement;
  panel: HTMLElement;
  fab: HTMLButtonElement;
  list: HTMLElement;
  error: HTMLElement;
  form: HTMLFormElement;
  input: HTMLInputElement;
  send: HTMLButtonElement;
  sendSwap: HTMLElement | null;
} | null = null;

function ensureSessionId(): string {
  const existing = localStorage.getItem(SESSION_KEY);
  if (existing && SESSION_ID_PATTERN.test(existing)) return existing;
  const id = crypto.randomUUID();
  localStorage.setItem(SESSION_KEY, id);
  return id;
}

// localStorage 是外部数据，只在读取入口校验一次
function loadHistory(): ChatMessage[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid = parsed.filter(
      (item): item is ChatMessage =>
        typeof item === "object" &&
        item !== null &&
        ((item as ChatMessage).role === "user" || (item as ChatMessage).role === "assistant") &&
        typeof (item as ChatMessage).content === "string",
    );
    // 空的助手消息是中断留下的占位，恢复时丢弃
    return valid
      .filter((item) => !(item.role === "assistant" && !item.content))
      .slice(-HISTORY_LIMIT);
  } catch {
    return [];
  }
}

function saveHistory() {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(messages.slice(-HISTORY_LIMIT)));
  } catch {
    // 存储不可用（隐私模式等）时聊天仍可继续
  }
}

function scrollToEnd() {
  if (!els) return;
  els.list.scrollTop = els.list.scrollHeight;
}

function appendBubble(msg: ChatMessage): HTMLElement {
  const bubble = document.createElement("div");
  bubble.className = `agent-chat-msg ${msg.role === "user" ? "agent-chat-msg-user" : "agent-chat-msg-bot"}`;
  bubble.textContent = msg.content;
  els!.list.appendChild(bubble);
  scrollToEnd();
  return bubble;
}

function renderAll() {
  if (!els) return;
  els.list.textContent = "";
  messages.forEach(appendBubble);
}

function showError(text: string) {
  if (!els) return;
  els.error.textContent = text;
  els.error.hidden = false;
}

function clearError() {
  if (!els) return;
  els.error.hidden = true;
  els.error.textContent = "";
}

// 去掉尚未产出内容的助手占位（失败/中断/手动停止时调用）
function dropPlaceholder(bubble: HTMLElement | null) {
  if (!bubble || bubble.textContent) return;
  const last = messages[messages.length - 1];
  if (last && last.role === "assistant" && !last.content) messages.pop();
  bubble.remove();
}

// 状态机：closed（只有按钮）→ idle（面板开，输入可用）→ streaming（输入禁用，发送键变停止）
function setPhase(next: ChatPhase) {
  phase = next;
  if (!els) return;
  const open = next !== "closed";
  els.panel.classList.toggle("is-open", open);
  els.panel.setAttribute("aria-hidden", String(!open));
  els.fab.hidden = open;
  els.input.disabled = next === "streaming";
  els.sendSwap?.setAttribute("data-state", next === "streaming" ? "b" : "a");
}

function openPanel() {
  setPhase(busy ? "streaming" : "idle");
  els?.input.focus();
}

function closePanel() {
  // 流式进行中关闭面板不打断请求，重开时按 busy 恢复 streaming
  setPhase("closed");
  els?.fab.focus();
}

async function sendMessage(text: string) {
  if (!els) return;
  const sessionId = ensureSessionId();
  messages.push({ role: "user", content: text }, { role: "assistant", content: "" });
  appendBubble(messages[messages.length - 2]);
  const assistantMsg = messages[messages.length - 1];
  const assistantBubble = appendBubble(assistantMsg);
  clearError();

  busy = true;
  setPhase("streaming");
  controller = new AbortController();
  let completed = false;
  let failed = false;

  try {
    const response = await fetch("/api/ai/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ sessionId, message: text }),
      signal: controller.signal,
    });

    const contentType = response.headers.get("content-type") || "";
    if (!response.ok || !response.body || !contentType.includes("text/event-stream")) {
      // 未开流的失败：取 JSON 里的 message 展示
      let message = FALLBACK_ERROR;
      try {
        const data: unknown = await response.json();
        const text2 = (data as { message?: unknown })?.message;
        if (typeof text2 === "string" && text2) message = text2;
      } catch {
        // 响应体不是 JSON，用默认文案
      }
      showError(message);
      dropPlaceholder(assistantBubble);
      return;
    }

    // SSE：逐块解码，事件以空行分隔，data: 后为 JSON
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let sep = buffer.indexOf("\n\n");
      while (sep !== -1) {
        const event = buffer.slice(0, sep);
        buffer = buffer.slice(sep + 2);
        sep = buffer.indexOf("\n\n");
        for (const line of event.split("\n")) {
          if (!line.startsWith("data:")) continue;
          let payload: ChatEvent;
          try {
            payload = JSON.parse(line.slice(5).trim()) as ChatEvent;
          } catch {
            continue;
          }
          if (payload.type === "text.delta" && typeof payload.delta === "string") {
            assistantMsg.content += payload.delta;
            assistantBubble.textContent = assistantMsg.content;
            scrollToEnd();
          } else if (payload.type === "run.completed" && typeof payload.content === "string") {
            // 以最终 content 校准累计的 delta，防丢块
            assistantMsg.content = payload.content;
            assistantBubble.textContent = payload.content;
            scrollToEnd();
            completed = true;
          } else if (payload.type === "run.failed" && typeof payload.message === "string") {
            failed = true;
            showError(payload.message || FALLBACK_ERROR);
            dropPlaceholder(assistantBubble);
          }
        }
      }
    }

    if (!completed && !failed) {
      // 流中断：保留已收到的部分文本
      showError(INTERRUPTED_ERROR);
      dropPlaceholder(assistantBubble);
    }
  } catch (error) {
    if ((error as Error)?.name === "AbortError") {
      // 用户点停止：不算错误，保留已有文本
      dropPlaceholder(assistantBubble);
    } else {
      showError(INTERRUPTED_ERROR);
      dropPlaceholder(assistantBubble);
    }
  } finally {
    busy = false;
    controller = null;
    saveHistory();
    if (phase !== "closed") setPhase("idle");
  }
}

function startNewChat() {
  if (busy) controller?.abort();
  localStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(HISTORY_KEY);
  messages = [];
  renderAll();
  clearError();
  ensureSessionId();
  setPhase("idle");
  els?.input.focus();
}

function bindAgentChat(): () => void {
  const root = document.getElementById("agent-chat-root");
  if (!root || root.dataset.agentChatBound) return () => {};

  const panel = document.getElementById("agent-chat-panel");
  const fab = document.getElementById("agent-chat-fab");
  const list = document.getElementById("agent-chat-messages");
  const error = document.getElementById("agent-chat-error");
  const form = document.getElementById("agent-chat-form");
  const input = document.getElementById("agent-chat-input");
  const send = document.getElementById("agent-chat-send");
  if (
    !(panel instanceof HTMLElement) ||
    !(fab instanceof HTMLButtonElement) ||
    !(list instanceof HTMLElement) ||
    !(error instanceof HTMLElement) ||
    !(form instanceof HTMLFormElement) ||
    !(input instanceof HTMLInputElement) ||
    !(send instanceof HTMLButtonElement)
  ) {
    return () => {};
  }

  root.dataset.agentChatBound = "1";
  panel.hidden = false;
  els = {
    root,
    panel,
    fab,
    list,
    error,
    form,
    input,
    send,
    sendSwap: send.querySelector<HTMLElement>(".t-icon-swap"),
  };

  messages = loadHistory();
  renderAll();
  ensureSessionId();
  setPhase("closed");

  const onFabClick = () => openPanel();
  const onCloseClick = () => closePanel();
  const onNewClick = () => startNewChat();
  const onSubmit = (event: Event) => {
    event.preventDefault();
    if (busy) {
      controller?.abort();
      return;
    }
    const text = input.value.trim();
    if (!text) return;
    input.value = "";
    void sendMessage(text);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || phase === "closed") return;
    closePanel();
  };

  fab.addEventListener("click", onFabClick);
  document.getElementById("agent-chat-close")?.addEventListener("click", onCloseClick);
  document.getElementById("agent-chat-new")?.addEventListener("click", onNewClick);
  form.addEventListener("submit", onSubmit);
  document.addEventListener("keydown", onKeyDown);

  return () => {
    fab.removeEventListener("click", onFabClick);
    document.getElementById("agent-chat-close")?.removeEventListener("click", onCloseClick);
    document.getElementById("agent-chat-new")?.removeEventListener("click", onNewClick);
    form.removeEventListener("submit", onSubmit);
    document.removeEventListener("keydown", onKeyDown);
    delete root.dataset.agentChatBound;
    els = null;
  };
}

export function AgentChat() {
  const unbindRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    unbindRef.current = bindAgentChat();
    return () => {
      unbindRef.current?.();
      unbindRef.current = null;
    };
  }, []);

  return (
    <div id="agent-chat-root">
      <div
        id="agent-chat-panel"
        className="agent-chat-panel glass"
        role="dialog"
        aria-label="AI 助手"
        aria-hidden="true"
        hidden
      >
        <header className="agent-chat-head">
          <span className="agent-chat-title">AI 助手</span>
          <button id="agent-chat-new" type="button" className="agent-chat-new">
            新对话
          </button>
          <button
            id="agent-chat-close"
            type="button"
            className="agent-chat-close"
            aria-label="关闭"
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M18 6 6 18"></path>
              <path d="m6 6 12 12"></path>
            </svg>
          </button>
        </header>
        <div id="agent-chat-messages" className="agent-chat-messages" aria-live="polite"></div>
        <p id="agent-chat-error" className="agent-chat-error" role="alert" hidden></p>
        <form id="agent-chat-form" className="agent-chat-form">
          <input
            id="agent-chat-input"
            className="agent-chat-input"
            type="text"
            maxLength={4000}
            placeholder="输入消息…"
            aria-label="输入消息"
            autoComplete="off"
          />
          <button id="agent-chat-send" type="submit" className="agent-chat-send" aria-label="发送">
            <span className="t-icon-swap" data-state="a" aria-hidden="true">
              <span className="t-icon" data-icon="a">
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="m5 12 7-7 7 7"></path>
                  <path d="M12 19V5"></path>
                </svg>
              </span>
              <span className="t-icon" data-icon="b">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                  <rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor"></rect>
                </svg>
              </span>
            </span>
          </button>
        </form>
      </div>
      <button
        id="agent-chat-fab"
        className="agent-chat-fab"
        type="button"
        aria-label="打开 AI 助手"
      >
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path>
        </svg>
      </button>
    </div>
  );
}
