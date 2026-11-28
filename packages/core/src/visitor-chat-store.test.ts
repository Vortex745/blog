import assert from "node:assert/strict";
import { onTestFinished, test } from "vitest";
import { ensureBlogSchema } from "./db/ensure-schema";
import { openBlogDatabase } from "./db/sqlite";
import {
  appendVisitorChatTurn,
  maybePruneExpiredVisitorSessions,
  PRUNE_INTERVAL_MS,
  pruneExpiredVisitorSessions,
  readVisitorChatHistory,
  resetVisitorPruneThrottleForTest,
} from "./visitor-chat-store";

function openTestStore() {
  const db = openBlogDatabase({ dbPath: ":memory:" });
  onTestFinished(() => {
    db.close();
    resetVisitorPruneThrottleForTest();
  });
  return { db };
}

test("keeps 40 messages per session and reads the latest 20 in chronological write order", () => {
  const options = openTestStore();
  ensureBlogSchema(options.db);
  appendVisitorChatTurn("other", "other user", "other answer", 100, options);
  for (let turn = 1; turn <= 23; turn++) {
    appendVisitorChatTurn("visitor", `user ${turn}`, `assistant ${turn}`, 100, options);
  }

  const stored = options.db
    .prepare("select role, content from visitor_chat_messages where session_id = ? order by id")
    .all("visitor");
  assert.equal(stored.length, 40);
  assert.deepEqual(stored[0], { role: "user", content: "user 4" });
  assert.deepEqual(readVisitorChatHistory("visitor", 1_000, options), stored.slice(-20));
  assert.deepEqual(readVisitorChatHistory("visitor", undefined, options), stored.slice(-20));
  assert.deepEqual(readVisitorChatHistory("visitor", 2, options), [
    { role: "user", content: "user 23" },
    { role: "assistant", content: "assistant 23" },
  ]);
  assert.deepEqual(readVisitorChatHistory("other", 20, options), [
    { role: "user", content: "other user" },
    { role: "assistant", content: "other answer" },
  ]);
});

test("rolls back both messages and the session refresh if the assistant insert fails", () => {
  const options = openTestStore();
  appendVisitorChatTurn("visitor", "first user", "first answer", 100, options);
  options.db.exec(`
    create trigger fail_assistant before insert on visitor_chat_messages
    when new.role = 'assistant' begin select raise(abort, 'test write failure'); end;
  `);

  assert.throws(() => appendVisitorChatTurn("visitor", "next user", "next answer", 200, options));
  assert.throws(() => appendVisitorChatTurn("new visitor", "user", "answer", 300, options));
  assert.deepEqual(
    options.db.prepare("select id, created_at, updated_at from visitor_chat_sessions").all(),
    [{ id: "visitor", created_at: 100, updated_at: 100 }],
  );
  assert.deepEqual(readVisitorChatHistory("visitor", undefined, options), [
    { role: "user", content: "first user" },
    { role: "assistant", content: "first answer" },
  ]);
});

test("TTL cascades messages, uses last update, and spares active and cutoff-boundary sessions", () => {
  const options = openTestStore();
  const day = 86_400_000;
  for (const id of ["expired", "active", "refreshed"]) {
    appendVisitorChatTurn(id, "user", "answer", 0, options);
  }
  appendVisitorChatTurn("boundary", "user", "answer", day, options);
  appendVisitorChatTurn("refreshed", "new user", "new answer", day + 1, options);
  const active = new Set(["active"]);
  for (const disabled of [0, -1, Number.NaN]) {
    assert.equal(pruneExpiredVisitorSessions(disabled, active, 2 * day, options), 0);
  }
  assert.equal(pruneExpiredVisitorSessions(1, active, 2 * day, options), 1);
  assert.deepEqual(readVisitorChatHistory("expired", 20, options), []);
  assert.deepEqual(
    options.db.prepare("select id from visitor_chat_sessions order by id").pluck().all(),
    ["active", "boundary", "refreshed"],
  );
  assert.deepEqual(readVisitorChatHistory("active", 20, options), [
    { role: "user", content: "user" },
    { role: "assistant", content: "answer" },
  ]);
});

test("prune runs at most once per hour and disabled pruning does not consume the window", () => {
  const options = openTestStore();
  resetVisitorPruneThrottleForTest();
  const now = 2 * 86_400_000;
  const active = new Set(["visitor"]);
  appendVisitorChatTurn("visitor", "user", "answer", 0, options);
  appendVisitorChatTurn("other", "user", "answer", 0, options);

  assert.equal(maybePruneExpiredVisitorSessions(0, active, now, options), 0);
  assert.equal(maybePruneExpiredVisitorSessions(1, active, now, options), 1);
  active.clear();
  assert.equal(
    maybePruneExpiredVisitorSessions(1, active, now + PRUNE_INTERVAL_MS - 1, options),
    0,
  );
  assert.equal(maybePruneExpiredVisitorSessions(1, active, now + PRUNE_INTERVAL_MS, options), 1);
});
