import assert from "node:assert/strict";
import { describe, test } from "vitest";
import {
  UNDO_COALESCE_WINDOW_MS,
  advanceRevision,
  createUndoStack,
  matchUndoShortcut,
  pushUndoTagState,
  pushUndoText,
  readCurrentRevision,
  redoStack,
  resetUndoStack,
  undoStack,
} from "./admin-undo";

describe("matchUndoShortcut", () => {
  test("matches Ctrl/Cmd+Z for undo and Ctrl/Cmd+Shift+Z or Ctrl+Y for redo regardless of Caps Lock", () => {
    assert.equal(
      matchUndoShortcut({
        key: "z",
        ctrlKey: true,
        metaKey: false,
        shiftKey: false,
        altKey: false,
      }),
      "undo",
    );
    assert.equal(
      matchUndoShortcut({
        key: "Z",
        ctrlKey: false,
        metaKey: true,
        shiftKey: false,
        altKey: false,
      }),
      "undo",
    );
    assert.equal(
      matchUndoShortcut({ key: "Z", ctrlKey: true, metaKey: false, shiftKey: true, altKey: false }),
      "redo",
    );
    assert.equal(
      matchUndoShortcut({ key: "z", ctrlKey: false, metaKey: true, shiftKey: true, altKey: false }),
      "redo",
    );
    assert.equal(
      matchUndoShortcut({
        key: "y",
        ctrlKey: true,
        metaKey: false,
        shiftKey: false,
        altKey: false,
      }),
      "redo",
    );
    assert.equal(
      matchUndoShortcut({
        key: "Y",
        ctrlKey: true,
        metaKey: false,
        shiftKey: false,
        altKey: false,
      }),
      "redo",
    );
  });

  test("ignores macOS Cmd+Y, IME composition, AltGr chords, Shift+Y, and non-modifier keys", () => {
    assert.equal(
      matchUndoShortcut({
        key: "y",
        ctrlKey: false,
        metaKey: true,
        shiftKey: false,
        altKey: false,
      }),
      null,
    );
    assert.equal(
      matchUndoShortcut({
        key: "z",
        ctrlKey: true,
        metaKey: false,
        shiftKey: false,
        altKey: false,
        isComposing: true,
      }),
      null,
    );
    assert.equal(
      matchUndoShortcut({
        key: "z",
        ctrlKey: true,
        metaKey: false,
        shiftKey: false,
        altKey: false,
        keyCode: 229,
      }),
      null,
    );
    assert.equal(
      matchUndoShortcut({ key: "z", ctrlKey: true, metaKey: false, shiftKey: false, altKey: true }),
      null,
    );
    assert.equal(
      matchUndoShortcut({ key: "y", ctrlKey: true, metaKey: false, shiftKey: true, altKey: false }),
      null,
    );
    assert.equal(
      matchUndoShortcut({
        key: "z",
        ctrlKey: false,
        metaKey: false,
        shiftKey: false,
        altKey: false,
      }),
      null,
    );
  });
});

describe("pushUndoText, undoStack, and redoStack", () => {
  test("preserves baseline with inferred caret on first keystroke and coalesces contiguous typing", () => {
    let stack = createUndoStack("hello world");
    stack = pushUndoText(stack, "hello! world", { now: 1000, selection: { start: 6, end: 6 } });
    stack = pushUndoText(stack, "hello!! world", { now: 1120, selection: { start: 7, end: 7 } });

    assert.equal(stack.past.length, 1);
    assert.equal(stack.past[0].value, "hello world");
    assert.equal(stack.past[0].selectionStart, 5);
    assert.equal(stack.past[0].selectionEnd, 5);
    assert.equal(stack.present.value, "hello!! world");

    stack = undoStack(stack);
    assert.equal(stack.present.value, "hello world");
    assert.equal(stack.present.selectionStart, 5);
    assert.equal(stack.future[0].value, "hello!! world");

    stack = redoStack(stack);
    assert.equal(stack.present.value, "hello!! world");
    assert.equal(stack.present.selectionStart, 7);
  });

  test("does not swallow multi-char pastes and splits non-contiguous cursor edits within window", () => {
    let stack = createUndoStack("abcd");
    stack = pushUndoText(stack, "abcdHELLO", { now: 1000, selection: { start: 9, end: 9 } });
    stack = pushUndoText(stack, "abcdHELLO!", { now: 1100, selection: { start: 10, end: 10 } });

    assert.equal(stack.past.length, 2);
    assert.equal(stack.past[0].value, "abcd");
    assert.equal(stack.past[1].value, "abcdHELLO");

    stack = undoStack(stack);
    assert.equal(stack.present.value, "abcdHELLO");

    let cursorStack = createUndoStack("alpha beta");
    cursorStack = pushUndoText(cursorStack, "1alpha beta", {
      now: 2000,
      selection: { start: 1, end: 1 },
    });
    cursorStack = pushUndoText(cursorStack, "1alpha beta2", {
      now: 2100,
      selection: { start: 12, end: 12 },
    });
    assert.equal(cursorStack.past.length, 2);
    assert.equal(cursorStack.past[1].value, "1alpha beta");
  });

  test("breaks coalescing on pause > window, newline insertion, and insert-to-delete switch", () => {
    let stack = createUndoStack("");
    stack = pushUndoText(stack, "a", { now: 1000, selection: { start: 1, end: 1 } });
    stack = pushUndoText(stack, "ab", { now: 1100, selection: { start: 2, end: 2 } });
    stack = pushUndoText(stack, "abc", {
      now: 1100 + UNDO_COALESCE_WINDOW_MS + 50,
      selection: { start: 3, end: 3 },
    });
    assert.equal(stack.past.length, 2);
    assert.equal(stack.past[1].value, "ab");

    stack = pushUndoText(stack, "abc\n", { now: 1600, selection: { start: 4, end: 4 } });
    assert.equal(stack.past.length, 3);
    assert.equal(stack.past[2].value, "abc");

    stack = pushUndoText(stack, "abc\nx", { now: 1650, selection: { start: 5, end: 5 } });
    stack = pushUndoText(stack, "abc\nxy", { now: 1700, selection: { start: 6, end: 6 } });
    stack = pushUndoText(stack, "abc\nx", { now: 1750, selection: { start: 5, end: 5 } });
    assert.equal(stack.past.length, 5);
    assert.equal(stack.past[4].value, "abc\nxy");
  });

  test("commits discrete edits with before/after selection snapshots and clears redo on new edit", () => {
    let stack = createUndoStack("hello world");
    stack = pushUndoText(stack, "**hello** world", {
      source: "discrete",
      previousSelection: { start: 0, end: 5 },
      selection: { start: 2, end: 7 },
      now: 1000,
    });

    assert.equal(stack.past.length, 1);
    assert.equal(stack.past[0].selectionStart, 0);
    assert.equal(stack.past[0].selectionEnd, 5);
    assert.equal(stack.present.selectionStart, 2);
    assert.equal(stack.present.selectionEnd, 7);

    stack = undoStack(stack);
    assert.equal(stack.present.value, "hello world");
    assert.equal(stack.present.selectionStart, 0);
    assert.equal(stack.present.selectionEnd, 5);

    stack = pushUndoText(stack, "hello world!", { now: 1050, selection: { start: 12, end: 12 } });
    assert.equal(stack.future.length, 0);
    assert.equal(stack.past.length, 1);
    assert.equal(stack.past[0].value, "hello world");
  });

  test("caps history at maxDepth, ignores no-op pushes, and resets cleanly", () => {
    let stack = createUndoStack("v0");
    assert.equal(pushUndoText(stack, "v0", { now: 100 }), stack);

    for (let i = 1; i <= 5; i += 1) {
      stack = pushUndoText(stack, `v${i}`, { source: "discrete", now: i * 1000, maxDepth: 3 });
    }
    assert.equal(stack.past.length, 3);
    assert.deepEqual(
      stack.past.map((entry) => entry.value),
      ["v2", "v3", "v4"],
    );
    assert.equal(stack.present.value, "v5");

    const reset = resetUndoStack("clean");
    assert.equal(reset.past.length, 0);
    assert.equal(reset.future.length, 0);
    assert.equal(reset.present.value, "clean");
    assert.equal(undoStack(reset), reset);
    assert.equal(redoStack(reset), reset);
  });
});

describe("pushUndoTagState", () => {
  test("tracks draft typing, tag commit, tag deletion, and external tag fill in one undo stack", () => {
    let stack = createUndoStack({ tags: [] as string[], draft: "" });
    stack = pushUndoTagState(stack, { tags: [], draft: "#" }, { now: 1000 });
    stack = pushUndoTagState(stack, { tags: [], draft: "#R" }, { now: 1100 });
    stack = pushUndoTagState(stack, { tags: ["R"], draft: "" }, { source: "discrete", now: 1200 });
    stack = pushUndoTagState(
      stack,
      { tags: ["R", "TS"], draft: "" },
      { source: "discrete", now: 1300 },
    );
    stack = pushUndoTagState(stack, { tags: ["TS"], draft: "" }, { source: "discrete", now: 1400 });

    assert.deepEqual(stack.present.value, { tags: ["TS"], draft: "" });

    stack = undoStack(stack);
    assert.deepEqual(stack.present.value, { tags: ["R", "TS"], draft: "" });

    stack = undoStack(stack);
    assert.deepEqual(stack.present.value, { tags: ["R"], draft: "" });

    stack = undoStack(stack);
    assert.deepEqual(stack.present.value, { tags: [], draft: "#R" });

    stack = undoStack(stack);
    assert.deepEqual(stack.present.value, { tags: [], draft: "" });

    stack = redoStack(stack);
    stack = redoStack(stack);
    assert.deepEqual(stack.present.value, { tags: ["R"], draft: "" });
  });
});

describe("revision tracking across batched edits and reset", () => {
  test("reset advances past pending latestRef revisions so stale drafts never shadow reset", () => {
    const state = { stack: createUndoStack("initial"), rev: 0 };
    let latest = advanceRevision(null, state, pushUndoText(state.stack, "draft-1", { now: 100 }));
    latest = advanceRevision(latest, state, pushUndoText(latest.stack, "draft-2", { now: 1000 }));
    assert.equal(latest.rev, 2);

    const resetRev = advanceRevision(latest, state, resetUndoStack("fresh"));
    assert.equal(resetRev.rev, 3);
    assert.equal(readCurrentRevision(resetRev, state).stack.present.value, "fresh");
    assert.equal(readCurrentRevision(resetRev, resetRev).stack.past.length, 0);
  });
});
