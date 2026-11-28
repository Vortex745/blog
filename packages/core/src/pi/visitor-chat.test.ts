import assert from "node:assert/strict";
import {
  createAssistantMessageEventStream,
  type AssistantMessageEvent,
} from "@earendil-works/pi-ai";
import { onTestFinished, test, vi } from "vitest";
import { openBlogDatabase } from "../db/sqlite";
import { readVisitorChatHistory } from "../visitor-chat-store";
import { createOpenAiCompatibleRuntime, toPiSimpleMessages } from "./runtime";
import {
  isVisitorSessionActive,
  streamVisitorChat,
  type VisitorChatSseEvent,
} from "./visitor-chat";

const completed = { type: "run.completed", content: "first answer" } satisfies VisitorChatSseEvent;
const failed = {
  type: "run.failed",
  message: "AI 服务暂时不可用，请稍后重试",
} satisfies VisitorChatSseEvent;

test.each([
  { firstTerminal: "done", expected: completed },
  { firstTerminal: "error", expected: failed },
] as const)(
  "stops at the first pi terminal event ($firstTerminal)",
  async ({ firstTerminal, expected }) => {
    const runtime = createOpenAiCompatibleRuntime({
      baseUrl: "http://127.0.0.1:1/v1",
      apiKey: "local-test-key",
      model: "test-model",
    });
    const db = openBlogDatabase({ dbPath: ":memory:" });
    onTestFinished(() => {
      db.close();
    });
    const [answer] = toPiSimpleMessages([{ role: "assistant", content: "first answer" }]);
    assert.equal(answer.role, "assistant");
    const done = { type: "done", reason: "stop", message: answer } satisfies AssistantMessageEvent;
    const error = { type: "error", reason: "error", error: answer } satisfies AssistantMessageEvent;

    let readAfterTerminal = false;
    const upstream = createAssistantMessageEventStream();
    vi.spyOn(upstream, Symbol.asyncIterator).mockImplementation(async function* () {
      if (firstTerminal === "done") yield done;
      else yield error;
      readAfterTerminal = true;
      yield firstTerminal === "done" ? error : done;
    });
    vi.spyOn(runtime.models, "stream").mockReturnValue(upstream);

    const sessionId = "3f2b8c4a-1d2e-4f5a-9b8c-7d6e5f4a3b2c";
    const events: VisitorChatSseEvent[] = [];
    for await (const event of streamVisitorChat({
      sessionId,
      userMessage: "original question",
      composedMessage: "question plus retrieval",
      runtime,
      signal: new AbortController().signal,
      ttlDays: 0,
      storeOptions: { db },
    })) {
      events.push(event);
    }
    assert.equal(readAfterTerminal, false);
    assert.deepEqual(events, [expected]);
    assert.deepEqual(
      readVisitorChatHistory(sessionId, undefined, { db }),
      firstTerminal === "done"
        ? [
            { role: "user", content: "original question" },
            { role: "assistant", content: "first answer" },
          ]
        : [],
    );
    assert.equal(isVisitorSessionActive(sessionId), false);
  },
);
