import { and, desc, eq, lt, lte, notInArray, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/better-sqlite3";
import type { ContentStoreOptions } from "./content-store";
import { visitorChatMessages as messages, visitorChatSessions as sessions } from "./db/schema";
import { getSharedDatabase } from "./db/sqlite";

export const DEFAULT_VISITOR_SESSION_TTL_DAYS = 7;
export const DEFAULT_VISITOR_HISTORY_LIMIT = 20;
export const MAX_STORED_MESSAGES_PER_SESSION = 40;
export const PRUNE_INTERVAL_MS = 60 * 60 * 1000;

function visitorDatabase(options?: ContentStoreOptions) {
  return drizzle(options?.db ?? getSharedDatabase({ dbPath: options?.dbPath }));
}

export function readVisitorChatHistory(
  sessionId: string,
  limit = DEFAULT_VISITOR_HISTORY_LIMIT,
  options?: ContentStoreOptions,
) {
  return visitorDatabase(options)
    .select({ role: messages.role, content: messages.content })
    .from(messages)
    .where(eq(messages.sessionId, sessionId))
    .orderBy(desc(messages.id))
    .limit(Math.min(Math.max(0, Math.floor(limit) || 0), DEFAULT_VISITOR_HISTORY_LIMIT))
    .all()
    .reverse();
}

export function appendVisitorChatTurn(
  sessionId: string,
  userMessage: string,
  assistantMessage: string,
  nowMs = Date.now(),
  options?: ContentStoreOptions,
): void {
  visitorDatabase(options).transaction((tx) => {
    tx.insert(sessions)
      .values({ id: sessionId, createdAt: nowMs, updatedAt: nowMs })
      .onConflictDoUpdate({ target: sessions.id, set: { updatedAt: nowMs } })
      .run();

    tx.insert(messages)
      .values([
        { sessionId, role: "user", content: userMessage, createdAt: nowMs },
        { sessionId, role: "assistant", content: assistantMessage, createdAt: nowMs },
      ])
      .run();

    const firstDiscarded = tx
      .select({ id: messages.id })
      .from(messages)
      .where(eq(messages.sessionId, sessionId))
      .orderBy(desc(messages.id))
      .limit(1)
      .offset(MAX_STORED_MESSAGES_PER_SESSION);
    tx.delete(messages)
      .where(and(eq(messages.sessionId, sessionId), lte(messages.id, sql`(${firstDiscarded})`)))
      .run();
  });
}

export function pruneExpiredVisitorSessions(
  ttlDays: number,
  activeSessionIds: ReadonlySet<string>,
  nowMs = Date.now(),
  options?: ContentStoreOptions,
): number {
  if (!(ttlDays > 0)) return 0;

  return visitorDatabase(options)
    .delete(sessions)
    .where(
      and(
        lt(sessions.updatedAt, nowMs - ttlDays * 86_400_000),
        activeSessionIds.size ? notInArray(sessions.id, [...activeSessionIds]) : undefined,
      ),
    )
    .run().changes;
}

let lastPrunedAt = -Infinity;

export function maybePruneExpiredVisitorSessions(
  ttlDays: number,
  activeSessionIds: ReadonlySet<string>,
  nowMs = Date.now(),
  options?: ContentStoreOptions,
): number {
  if (!(ttlDays > 0) || nowMs - lastPrunedAt < PRUNE_INTERVAL_MS) return 0;
  const removed = pruneExpiredVisitorSessions(ttlDays, activeSessionIds, nowMs, options);
  lastPrunedAt = nowMs;
  return removed;
}

export function resetVisitorPruneThrottleForTest(): void {
  lastPrunedAt = -Infinity;
}
