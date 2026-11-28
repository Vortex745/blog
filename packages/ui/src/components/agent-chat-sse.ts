export const MAX_REASONING_CHARS = 800;

type AgentChatEvent =
  | { type: "reasoning.delta" | "text.delta"; delta: string }
  | { type: "run.completed"; content: string }
  | { type: "run.failed"; message: string };

type StreamText = { content: string; reasoning: string };

export type AgentChatStream = StreamText &
  ({ status: "streaming" | "completed" } | { status: "failed"; message: string });

export function parseAgentChatSseChunk(buffer: string, endOfStream = false) {
  const events: AgentChatEvent[] = [];
  let offset = 0;

  function parseFrame(frame: string) {
    const data = frame
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5))
      .join("\n");
    if (!data) return;

    let payload: unknown;
    try {
      payload = JSON.parse(data);
    } catch {
      return;
    }
    if (typeof payload !== "object" || payload === null || !("type" in payload)) return;

    const { type } = payload;
    if ((type === "reasoning.delta" || type === "text.delta") && "delta" in payload) {
      if (typeof payload.delta === "string" && payload.delta) {
        events.push({ type, delta: payload.delta });
      }
    } else if (type === "run.completed" && "content" in payload) {
      if (typeof payload.content === "string") events.push({ type, content: payload.content });
    } else if (type === "run.failed" && "message" in payload) {
      if (typeof payload.message === "string") events.push({ type, message: payload.message });
    }
  }

  for (const separator of buffer.matchAll(/\r?\n\r?\n/g)) {
    parseFrame(buffer.slice(offset, separator.index));
    offset = separator.index + separator[0].length;
  }
  const remainder = buffer.slice(offset);
  if (endOfStream) parseFrame(remainder);
  return { events, remainder: endOfStream ? "" : remainder };
}

export function applyAgentChatEvent(
  state: AgentChatStream,
  event: AgentChatEvent,
): AgentChatStream {
  if (state.status !== "streaming") return state;
  switch (event.type) {
    case "reasoning.delta": {
      if (state.reasoning.length >= MAX_REASONING_CHARS) return state;
      const reasoning = (state.reasoning + event.delta).slice(0, MAX_REASONING_CHARS);
      return { ...state, reasoning };
    }
    case "text.delta":
      return { ...state, content: state.content + event.delta };
    case "run.completed":
      return { ...state, status: "completed", content: event.content };
    case "run.failed":
      return { ...state, status: "failed", message: event.message };
  }
}
