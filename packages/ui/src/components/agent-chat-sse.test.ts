import assert from "node:assert/strict";
import { test } from "vitest";
import {
  applyAgentChatEvent,
  parseAgentChatSseChunk,
  type AgentChatStream,
} from "./agent-chat-sse";

const initial: AgentChatStream = { status: "streaming", content: "", reasoning: "" };

const events = [
  { type: "reasoning.delta", delta: "思考" },
  { type: "text.delta", delta: "初稿" },
  { type: "run.completed", content: "最终答复" },
  { type: "text.delta", delta: "迟到" },
  { type: "run.failed", message: "迟到的错误" },
] as const;

test("assembles SSE across every byte split, including CRLF and multibyte text", () => {
  const wire = `: heartbeat\r\n\r\n${events
    .map((event) => `data: ${JSON.stringify(event)}\r\n\r\n`)
    .join("")}`;
  const bytes = new TextEncoder().encode(wire);
  for (let split = 0; split <= bytes.length; split++) {
    const decoder = new TextDecoder();
    const first = parseAgentChatSseChunk(decoder.decode(bytes.slice(0, split), { stream: true }));
    const last = parseAgentChatSseChunk(first.remainder + decoder.decode(bytes.slice(split)));
    assert.deepEqual([...first.events, ...last.events], events, `byte ${split}`);
    assert.equal(last.remainder, "");
  }
});

test("ignores malformed data and preserves a terminal frame without a trailing separator", () => {
  const wire = [
    "data: null",
    "data: {bad JSON}",
    'data: {"type":"text.delta","delta":23}',
    'data: {"type":"unknown"}',
    'event: message\ndata: {"type":"run.failed",\ndata: "message":"失败"}',
  ].join("\n\n");
  const { events, remainder } = parseAgentChatSseChunk(wire);
  assert.deepEqual(events, []);
  assert.deepEqual(parseAgentChatSseChunk(remainder, true), {
    events: [{ type: "run.failed", message: "失败" }],
    remainder: "",
  });
});

test("the first terminal event wins and supplies the final reply", () => {
  const state = events.reduce(applyAgentChatEvent, initial);
  assert.deepEqual(state, { status: "completed", content: "最终答复", reasoning: "思考" });
  assert.equal(applyAgentChatEvent(state, events[3]), state);
  assert.equal(applyAgentChatEvent(state, events[4]), state);
});

test("failure preserves the partial reply and ignores a late completion", () => {
  const partial = applyAgentChatEvent(initial, events[1]);
  const failure = applyAgentChatEvent(partial, events[4]);
  assert.deepEqual(failure, {
    status: "failed",
    content: "初稿",
    reasoning: "",
    message: "迟到的错误",
  });
  assert.equal(applyAgentChatEvent(failure, events[2]), failure);
});

test("reasoning remains capped without truncating the visible reply", () => {
  const delta = "x".repeat(900);
  const reasoning = applyAgentChatEvent(initial, { type: "reasoning.delta", delta });
  assert.equal(reasoning.reasoning.length, 800);
  assert.equal(applyAgentChatEvent(reasoning, { type: "reasoning.delta", delta }), reasoning);
  assert.equal(applyAgentChatEvent(reasoning, { type: "text.delta", delta }).content, delta);
});
