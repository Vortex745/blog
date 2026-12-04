import { useRef, useState, type ChangeEvent, type KeyboardEvent } from "react";

export const UNDO_MAX_DEPTH = 100;
export const UNDO_COALESCE_WINDOW_MS = 400;

export type UndoEditSource = "typing" | "discrete";
export type SelectionRange = { start: number; end: number };

export type DiscreteTextCommit = (
  nextValue: string,
  options?: { previousSelection?: SelectionRange; nextSelection?: SelectionRange },
) => void;

export type UndoSnapshot<T> = {
  value: T;
  selectionStart?: number;
  selectionEnd?: number;
  timestamp: number;
  source: UndoEditSource;
};

export type UndoStack<T> = {
  past: UndoSnapshot<T>[];
  present: UndoSnapshot<T>;
  future: UndoSnapshot<T>[];
};

export type TagInputState = { tags: string[]; draft: string };
export type UndoShortcutIntent = "undo" | "redo" | null;

export type UndoShortcutEvent = {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  isComposing?: boolean;
  keyCode?: number;
};

export type PushUndoOptions = {
  source?: UndoEditSource;
  previousSelection?: SelectionRange;
  selection?: SelectionRange;
  now?: number;
  maxDepth?: number;
};

export type PushTextOptions = PushUndoOptions;
export type PushTagOptions = PushUndoOptions;

export type RevisionedStack<T> = { stack: UndoStack<T>; rev: number };

export function matchUndoShortcut(event: UndoShortcutEvent): UndoShortcutIntent {
  if (event.isComposing || event.keyCode === 229 || event.altKey) return null;
  if (!event.ctrlKey && !event.metaKey) return null;

  const key = event.key.toLowerCase();
  if (key === "z") return event.shiftKey ? "redo" : "undo";
  if (key === "y" && event.ctrlKey && !event.metaKey && !event.shiftKey) return "redo";
  return null;
}

export function createUndoStack<T>(initialValue: T, selection?: SelectionRange): UndoStack<T> {
  return {
    past: [],
    present: {
      value: initialValue,
      selectionStart: selection?.start,
      selectionEnd: selection?.end,
      timestamp: 0,
      source: "discrete",
    },
    future: [],
  };
}

export function resetUndoStack<T>(nextValue: T, selection?: SelectionRange): UndoStack<T> {
  return createUndoStack(nextValue, selection);
}

function countNewlines(text: string): number {
  let count = 0;
  for (let i = 0; i < text.length; i += 1) {
    if (text.charCodeAt(i) === 10) count += 1;
  }
  return count;
}

function isSingleCharTypingDelta(prevText: string, nextText: string): boolean {
  return (
    Math.abs(nextText.length - prevText.length) === 1 &&
    countNewlines(nextText) === countNewlines(prevText)
  );
}

function isContiguousCaretMove(
  prevStart: number | undefined,
  prevEnd: number | undefined,
  nextSelection: SelectionRange | undefined,
  delta: number,
): boolean {
  if (prevStart === undefined || prevEnd === undefined || !nextSelection) return true;
  if (prevStart !== prevEnd || nextSelection.start !== nextSelection.end) return false;
  return nextSelection.start === prevStart + delta;
}

function shouldCoalesceTextBurst(
  prevText: string,
  lastPastText: string | undefined,
  nextText: string,
  prevSnapshot: Pick<
    UndoSnapshot<unknown>,
    "timestamp" | "source" | "selectionStart" | "selectionEnd"
  >,
  nextSelection: SelectionRange | undefined,
  now: number,
): boolean {
  if (prevSnapshot.source !== "typing") return false;
  if (prevSnapshot.timestamp <= 0 || now - prevSnapshot.timestamp > UNDO_COALESCE_WINDOW_MS) {
    return false;
  }
  if (!isSingleCharTypingDelta(prevText, nextText)) return false;

  const nextDelta = nextText.length - prevText.length;
  if (
    !isContiguousCaretMove(
      prevSnapshot.selectionStart,
      prevSnapshot.selectionEnd,
      nextSelection,
      nextDelta,
    )
  ) {
    return false;
  }
  if (lastPastText !== undefined) {
    const prevDelta = prevText.length - lastPastText.length;
    if ((prevDelta > 0 && nextDelta < 0) || (prevDelta < 0 && nextDelta > 0)) return false;
  }
  return true;
}

function inferBaselineSelection(
  prevText: string,
  nextText: string,
  nextSelection: SelectionRange | undefined,
): SelectionRange | undefined {
  if (!nextSelection) return undefined;
  const start = Math.max(
    0,
    Math.min(nextSelection.start - (nextText.length - prevText.length), prevText.length),
  );
  return { start, end: start };
}

function appendBounded<T>(items: UndoSnapshot<T>[], entry: UndoSnapshot<T>, maxDepth: number) {
  const safeMax = Math.max(1, maxDepth);
  return items.length < safeMax
    ? [...items, entry]
    : [...items.slice(items.length - safeMax + 1), entry];
}

function pushUndoEntry<T>(
  stack: UndoStack<T>,
  nextValue: T,
  prevText: string,
  nextText: string,
  lastPastText: string | undefined,
  canCoalesce: boolean,
  requestedSource: UndoEditSource,
  options?: PushUndoOptions,
): UndoStack<T> {
  const now = options?.now ?? Date.now();
  const maxDepth = options?.maxDepth ?? UNDO_MAX_DEPTH;
  const selectionStart = options?.selection?.start;
  const selectionEnd = options?.selection?.end;

  if (
    canCoalesce &&
    requestedSource === "typing" &&
    shouldCoalesceTextBurst(
      prevText,
      lastPastText,
      nextText,
      stack.present,
      options?.selection,
      now,
    )
  ) {
    return {
      past: stack.past,
      present: { value: nextValue, selectionStart, selectionEnd, timestamp: now, source: "typing" },
      future: [],
    };
  }

  const effectiveSource: UndoEditSource =
    canCoalesce && requestedSource === "typing" && isSingleCharTypingDelta(prevText, nextText)
      ? "typing"
      : "discrete";

  const previousSelection =
    options?.previousSelection ??
    (canCoalesce && stack.present.selectionStart === undefined
      ? inferBaselineSelection(prevText, nextText, options?.selection)
      : undefined);

  const archivedPresent = previousSelection
    ? {
        ...stack.present,
        selectionStart: previousSelection.start,
        selectionEnd: previousSelection.end,
      }
    : stack.present;

  return {
    past: appendBounded(stack.past, archivedPresent, maxDepth),
    present: {
      value: nextValue,
      selectionStart,
      selectionEnd,
      timestamp: now,
      source: effectiveSource,
    },
    future: [],
  };
}

export function pushUndoText(
  stack: UndoStack<string>,
  nextValue: string,
  options?: PushTextOptions,
): UndoStack<string> {
  if (nextValue === stack.present.value) return stack;
  const lastPastText = stack.past.at(-1)?.value;
  return pushUndoEntry(
    stack,
    nextValue,
    stack.present.value,
    nextValue,
    lastPastText,
    true,
    options?.source ?? "typing",
    options,
  );
}

function areStringArraysEqual(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((item, i) => item === b[i]);
}

export function pushUndoTagState(
  stack: UndoStack<TagInputState>,
  nextState: TagInputState,
  options?: PushTagOptions,
): UndoStack<TagInputState> {
  const prevState = stack.present.value;
  const sameTags = areStringArraysEqual(prevState.tags, nextState.tags);
  if (sameTags && prevState.draft === nextState.draft) return stack;

  const normalizedNext: TagInputState = { tags: [...nextState.tags], draft: nextState.draft };
  const lastPast = stack.past.at(-1)?.value;
  const lastPastDraft =
    lastPast && areStringArraysEqual(lastPast.tags, prevState.tags) ? lastPast.draft : undefined;

  return pushUndoEntry(
    stack,
    normalizedNext,
    prevState.draft,
    normalizedNext.draft,
    lastPastDraft,
    sameTags,
    options?.source ?? (sameTags ? "typing" : "discrete"),
    options,
  );
}

export function undoStack<T>(stack: UndoStack<T>): UndoStack<T> {
  if (stack.past.length === 0) return stack;
  const previous = stack.past[stack.past.length - 1];
  return {
    past: stack.past.slice(0, -1),
    present: { ...previous, timestamp: 0 },
    future: [stack.present, ...stack.future],
  };
}

export function redoStack<T>(stack: UndoStack<T>): UndoStack<T> {
  if (stack.future.length === 0) return stack;
  const next = stack.future[0];
  return {
    past: [...stack.past, stack.present],
    present: { ...next, timestamp: 0 },
    future: stack.future.slice(1),
  };
}

export function readCurrentRevision<T>(
  latest: RevisionedStack<T> | null,
  state: RevisionedStack<T>,
): RevisionedStack<T> {
  return latest && latest.rev >= state.rev ? latest : state;
}

export function advanceRevision<T>(
  latest: RevisionedStack<T> | null,
  state: RevisionedStack<T>,
  nextStack: UndoStack<T>,
): RevisionedStack<T> {
  return { stack: nextStack, rev: readCurrentRevision(latest, state).rev + 1 };
}

export function readInputSelection(
  target: HTMLInputElement | HTMLTextAreaElement | null | undefined,
): SelectionRange | undefined {
  if (
    !target ||
    typeof target.selectionStart !== "number" ||
    typeof target.selectionEnd !== "number"
  ) {
    return undefined;
  }
  return { start: target.selectionStart, end: target.selectionEnd };
}

function toShortcutEvent(
  event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>,
): UndoShortcutEvent {
  return {
    key: event.key,
    ctrlKey: event.ctrlKey,
    metaKey: event.metaKey,
    shiftKey: event.shiftKey,
    altKey: event.altKey,
    isComposing: event.nativeEvent.isComposing,
    keyCode: event.keyCode,
  };
}

function useUndoableCore<T, El extends HTMLInputElement | HTMLTextAreaElement>(
  createInitial: () => T,
  getSelectionText: (value: T) => string,
) {
  const [state, setState] = useState<RevisionedStack<T>>(() => ({
    stack: createUndoStack(createInitial()),
    rev: 0,
  }));
  const latestRef = useRef<RevisionedStack<T> | null>(null);
  const selectionRafRef = useRef<number | null>(null);

  function cancelPendingSelection() {
    if (selectionRafRef.current !== null) {
      cancelAnimationFrame(selectionRafRef.current);
      selectionRafRef.current = null;
    }
  }

  function scheduleSelectionRestore(
    target: El | null | undefined,
    expectedValue: string,
    start?: number,
    end?: number,
  ) {
    cancelPendingSelection();
    if (!target) return;
    selectionRafRef.current = requestAnimationFrame(() => {
      selectionRafRef.current = null;
      if (!target.isConnected || document.activeElement !== target) return;
      if (target.value !== expectedValue) return;
      try {
        const length = target.value.length;
        const nextStart = start === undefined ? length : Math.max(0, Math.min(start, length));
        const nextEnd = end === undefined ? nextStart : Math.max(nextStart, Math.min(end, length));
        target.setSelectionRange(nextStart, nextEnd);
      } catch {
        return;
      }
    });
  }

  function currentRevision(): RevisionedStack<T> {
    return readCurrentRevision(latestRef.current, state);
  }

  function commit(nextStack: UndoStack<T>): UndoSnapshot<T> {
    const nextState = advanceRevision(latestRef.current, state, nextStack);
    latestRef.current = nextState;
    setState(nextState);
    return nextStack.present;
  }

  function transition(transform: (prev: UndoStack<T>) => UndoStack<T>): UndoSnapshot<T> | null {
    const current = currentRevision();
    const nextStack = transform(current.stack);
    return nextStack === current.stack ? null : commit(nextStack);
  }

  function reset(nextValue: T) {
    cancelPendingSelection();
    commit(resetUndoStack(nextValue));
  }

  function step(transform: (prev: UndoStack<T>) => UndoStack<T>, target?: El | null): T | null {
    const restored = transition(transform);
    if (!restored) return null;
    scheduleSelectionRestore(
      target,
      getSelectionText(restored.value),
      restored.selectionStart,
      restored.selectionEnd,
    );
    return restored.value;
  }

  function undo(target?: El | null): T | null {
    return step(undoStack, target);
  }

  function redo(target?: El | null): T | null {
    return step(redoStack, target);
  }

  function handleKeyDown(event: KeyboardEvent<El>): T | null {
    const intent = matchUndoShortcut(toShortcutEvent(event));
    if (!intent) return null;
    event.preventDefault();
    return intent === "undo" ? undo(event.currentTarget) : redo(event.currentTarget);
  }

  return {
    state,
    currentRevision,
    cancelPendingSelection,
    transition,
    reset,
    undo,
    redo,
    handleKeyDown,
  };
}

export function useUndoableText(initialValue = "", maxDepth = UNDO_MAX_DEPTH) {
  const core = useUndoableCore<string, HTMLInputElement | HTMLTextAreaElement>(
    () => initialValue,
    (value) => value,
  );

  function setTyping(nextValue: string, selection?: SelectionRange) {
    core.cancelPendingSelection();
    core.transition((prev) =>
      pushUndoText(prev, nextValue, { source: "typing", selection, now: Date.now(), maxDepth }),
    );
  }

  const commitDiscrete: DiscreteTextCommit = (nextValue, options) => {
    core.cancelPendingSelection();
    core.transition((prev) =>
      pushUndoText(prev, nextValue, {
        source: "discrete",
        previousSelection: options?.previousSelection,
        selection: options?.nextSelection,
        now: Date.now(),
        maxDepth,
      }),
    );
  };

  function onChange(event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) {
    setTyping(event.target.value, readInputSelection(event.target));
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) {
    core.handleKeyDown(event);
  }

  const value = core.state.stack.present.value;
  return {
    value,
    canUndo: core.state.stack.past.length > 0,
    canRedo: core.state.stack.future.length > 0,
    getValue: () => core.currentRevision().stack.present.value,
    setTyping,
    commitDiscrete,
    reset: core.reset,
    undo: core.undo,
    redo: core.redo,
    onChange,
    handleKeyDown: core.handleKeyDown,
    onKeyDown,
    bind: { value, onChange, onKeyDown },
  };
}

export type UndoableTextController = ReturnType<typeof useUndoableText>;

export function useUndoableTags(initialTags: readonly string[] = [], maxDepth = UNDO_MAX_DEPTH) {
  const core = useUndoableCore<TagInputState, HTMLInputElement>(
    () => ({ tags: [...initialTags], draft: "" }),
    (value) => value.draft,
  );

  function setDraft(nextDraft: string, selection?: SelectionRange) {
    core.cancelPendingSelection();
    core.transition((prev) =>
      pushUndoTagState(
        prev,
        { tags: prev.present.value.tags, draft: nextDraft },
        { source: "typing", selection, now: Date.now(), maxDepth },
      ),
    );
  }

  function commitTags(nextTags: readonly string[], nextDraft?: string) {
    core.cancelPendingSelection();
    core.transition((prev) =>
      pushUndoTagState(
        prev,
        { tags: [...nextTags], draft: nextDraft ?? prev.present.value.draft },
        { source: "discrete", now: Date.now(), maxDepth },
      ),
    );
  }

  return {
    tags: core.state.stack.present.value.tags,
    draft: core.state.stack.present.value.draft,
    canUndo: core.state.stack.past.length > 0,
    canRedo: core.state.stack.future.length > 0,
    getTags: () => core.currentRevision().stack.present.value.tags,
    setDraft,
    commitTags,
    reset: (nextTags: readonly string[] = []) => core.reset({ tags: [...nextTags], draft: "" }),
    undo: core.undo,
    redo: core.redo,
    onDraftChange: (event: ChangeEvent<HTMLInputElement>) => {
      setDraft(event.target.value, readInputSelection(event.target));
    },
    handleKeyDown: core.handleKeyDown,
  };
}

export type UndoableTagsController = ReturnType<typeof useUndoableTags>;
