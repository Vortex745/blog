import { useRef, useState, type ChangeEvent, type KeyboardEvent } from "react";

export const UNDO_MAX_DEPTH = 100;
export const UNDO_COALESCE_WINDOW_MS = 400;

export type UndoEditSource = "typing" | "discrete";

export type SelectionRange = {
  start: number;
  end: number;
};

export type DiscreteTextCommit = (
  nextValue: string,
  options?: {
    previousSelection?: SelectionRange;
    nextSelection?: SelectionRange;
  },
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

export type TagInputState = {
  tags: string[];
  draft: string;
};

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

export type PushTextOptions = {
  source?: UndoEditSource;
  previousSelection?: SelectionRange;
  selection?: SelectionRange;
  now?: number;
  maxDepth?: number;
};

export type PushTagOptions = {
  source?: UndoEditSource;
  previousSelection?: SelectionRange;
  selection?: SelectionRange;
  now?: number;
  maxDepth?: number;
};

export function matchUndoShortcut(event: UndoShortcutEvent): UndoShortcutIntent {
  if (event.isComposing || event.keyCode === 229) return null;
  if (event.altKey) return null;
  if (!event.ctrlKey && !event.metaKey) return null;

  const key = event.key.toLowerCase();
  if (key === "z") {
    return event.shiftKey ? "redo" : "undo";
  }
  if (key === "y" && event.ctrlKey && !event.metaKey && !event.shiftKey) {
    return "redo";
  }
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
  if (prevStart === undefined || prevEnd === undefined || !nextSelection) {
    return true;
  }
  if (prevStart !== prevEnd || nextSelection.start !== nextSelection.end) {
    return false;
  }
  return nextSelection.start === prevStart + delta;
}

function shouldCoalesceTextBurst(
  prevText: string,
  lastPastText: string | undefined,
  nextText: string,
  prevSnapshot: {
    timestamp: number;
    source: UndoEditSource;
    selectionStart?: number;
    selectionEnd?: number;
  },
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
    if ((prevDelta > 0 && nextDelta < 0) || (prevDelta < 0 && nextDelta > 0)) {
      return false;
    }
  }
  return true;
}

function inferBaselineSelection(
  prevText: string,
  nextText: string,
  nextSelection: SelectionRange | undefined,
): SelectionRange | undefined {
  if (!nextSelection) return undefined;
  const delta = nextText.length - prevText.length;
  const start = Math.max(0, Math.min(nextSelection.start - delta, prevText.length));
  return { start, end: start };
}

function appendBounded<T>(items: UndoSnapshot<T>[], entry: UndoSnapshot<T>, maxDepth: number) {
  const safeMax = Math.max(1, maxDepth);
  if (items.length < safeMax) {
    return [...items, entry];
  }
  return [...items.slice(items.length - safeMax + 1), entry];
}

export function pushUndoText(
  stack: UndoStack<string>,
  nextValue: string,
  options?: PushTextOptions,
): UndoStack<string> {
  if (nextValue === stack.present.value) return stack;

  const requestedSource = options?.source ?? "typing";
  const now = options?.now ?? Date.now();
  const maxDepth = options?.maxDepth ?? UNDO_MAX_DEPTH;
  const lastPastValue = stack.past.length > 0 ? stack.past[stack.past.length - 1].value : undefined;

  if (
    requestedSource === "typing" &&
    shouldCoalesceTextBurst(
      stack.present.value,
      lastPastValue,
      nextValue,
      stack.present,
      options?.selection,
      now,
    )
  ) {
    return {
      past: stack.past,
      present: {
        value: nextValue,
        selectionStart: options?.selection?.start,
        selectionEnd: options?.selection?.end,
        timestamp: now,
        source: "typing",
      },
      future: [],
    };
  }

  const effectiveSource: UndoEditSource =
    requestedSource === "typing" && isSingleCharTypingDelta(stack.present.value, nextValue)
      ? "typing"
      : "discrete";

  const previousSelection =
    options?.previousSelection ??
    (stack.present.selectionStart === undefined
      ? inferBaselineSelection(stack.present.value, nextValue, options?.selection)
      : undefined);

  const archivedPresent: UndoSnapshot<string> = previousSelection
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
      selectionStart: options?.selection?.start,
      selectionEnd: options?.selection?.end,
      timestamp: now,
      source: effectiveSource,
    },
    future: [],
  };
}

function areStringArraysEqual(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function pushUndoTagState(
  stack: UndoStack<TagInputState>,
  nextState: TagInputState,
  options?: PushTagOptions,
): UndoStack<TagInputState> {
  const prevState = stack.present.value;
  const sameTags = areStringArraysEqual(prevState.tags, nextState.tags);
  if (sameTags && prevState.draft === nextState.draft) {
    return stack;
  }

  const normalizedNext: TagInputState = {
    tags: [...nextState.tags],
    draft: nextState.draft,
  };
  const requestedSource = options?.source ?? (sameTags ? "typing" : "discrete");
  const now = options?.now ?? Date.now();
  const maxDepth = options?.maxDepth ?? UNDO_MAX_DEPTH;
  const lastPast = stack.past.length > 0 ? stack.past[stack.past.length - 1].value : undefined;
  const lastPastDraft =
    lastPast && areStringArraysEqual(lastPast.tags, prevState.tags) ? lastPast.draft : undefined;

  if (
    sameTags &&
    requestedSource === "typing" &&
    shouldCoalesceTextBurst(
      prevState.draft,
      lastPastDraft,
      normalizedNext.draft,
      stack.present,
      options?.selection,
      now,
    )
  ) {
    return {
      past: stack.past,
      present: {
        value: normalizedNext,
        selectionStart: options?.selection?.start,
        selectionEnd: options?.selection?.end,
        timestamp: now,
        source: "typing",
      },
      future: [],
    };
  }

  const effectiveSource: UndoEditSource =
    sameTags &&
    requestedSource === "typing" &&
    isSingleCharTypingDelta(prevState.draft, normalizedNext.draft)
      ? "typing"
      : "discrete";

  const previousSelection =
    options?.previousSelection ??
    (sameTags && stack.present.selectionStart === undefined
      ? inferBaselineSelection(prevState.draft, normalizedNext.draft, options?.selection)
      : undefined);

  const archivedPresent: UndoSnapshot<TagInputState> = previousSelection
    ? {
        ...stack.present,
        selectionStart: previousSelection.start,
        selectionEnd: previousSelection.end,
      }
    : stack.present;

  return {
    past: appendBounded(stack.past, archivedPresent, maxDepth),
    present: {
      value: normalizedNext,
      selectionStart: options?.selection?.start,
      selectionEnd: options?.selection?.end,
      timestamp: now,
      source: effectiveSource,
    },
    future: [],
  };
}

export function undoStack<T>(stack: UndoStack<T>): UndoStack<T> {
  if (stack.past.length === 0) return stack;
  const previous = stack.past[stack.past.length - 1];
  return {
    past: stack.past.slice(0, -1),
    present: {
      ...previous,
      timestamp: 0,
    },
    future: [stack.present, ...stack.future],
  };
}

export function redoStack<T>(stack: UndoStack<T>): UndoStack<T> {
  if (stack.future.length === 0) return stack;
  const next = stack.future[0];
  return {
    past: [...stack.past, stack.present],
    present: {
      ...next,
      timestamp: 0,
    },
    future: stack.future.slice(1),
  };
}

export function readInputSelection(
  target: HTMLInputElement | HTMLTextAreaElement | null | undefined,
): SelectionRange | undefined {
  if (!target) return undefined;
  if (typeof target.selectionStart !== "number" || typeof target.selectionEnd !== "number") {
    return undefined;
  }
  return {
    start: target.selectionStart,
    end: target.selectionEnd,
  };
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

type RevisionedStack<T> = {
  stack: UndoStack<T>;
  rev: number;
};

export function useUndoableText(initialValue = "", maxDepth = UNDO_MAX_DEPTH) {
  const [state, setState] = useState<RevisionedStack<string>>(() => ({
    stack: createUndoStack(initialValue),
    rev: 0,
  }));
  const latestRef = useRef<RevisionedStack<string> | null>(null);
  const selectionRafRef = useRef<number | null>(null);

  function cancelPendingSelection() {
    if (selectionRafRef.current !== null) {
      cancelAnimationFrame(selectionRafRef.current);
      selectionRafRef.current = null;
    }
  }

  function scheduleSelectionRestore(
    target: HTMLInputElement | HTMLTextAreaElement | null | undefined,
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

  function currentRevision(): RevisionedStack<string> {
    return latestRef.current && latestRef.current.rev >= state.rev ? latestRef.current : state;
  }

  function transition(
    transform: (prev: UndoStack<string>) => UndoStack<string>,
  ): UndoSnapshot<string> | null {
    const current = currentRevision();
    const nextStack = transform(current.stack);
    if (nextStack === current.stack) return null;
    const nextState = { stack: nextStack, rev: current.rev + 1 };
    latestRef.current = nextState;
    setState(nextState);
    return nextStack.present;
  }

  function getValue(): string {
    return currentRevision().stack.present.value;
  }

  function setTyping(nextValue: string, selection?: SelectionRange) {
    cancelPendingSelection();
    transition((prev) =>
      pushUndoText(prev, nextValue, {
        source: "typing",
        selection,
        now: Date.now(),
        maxDepth,
      }),
    );
  }

  const commitDiscrete: DiscreteTextCommit = (nextValue, options) => {
    cancelPendingSelection();
    transition((prev) =>
      pushUndoText(prev, nextValue, {
        source: "discrete",
        previousSelection: options?.previousSelection,
        selection: options?.nextSelection,
        now: Date.now(),
        maxDepth,
      }),
    );
  };

  function reset(nextValue: string) {
    setState((prev) => ({
      stack: resetUndoStack(nextValue),
      rev: prev.rev + 1,
    }));
  }

  function undo(target?: HTMLInputElement | HTMLTextAreaElement | null): string | null {
    const restored = transition(undoStack);
    if (!restored) return null;
    scheduleSelectionRestore(
      target,
      restored.value,
      restored.selectionStart,
      restored.selectionEnd,
    );
    return restored.value;
  }

  function redo(target?: HTMLInputElement | HTMLTextAreaElement | null): string | null {
    const restored = transition(redoStack);
    if (!restored) return null;
    scheduleSelectionRestore(
      target,
      restored.value,
      restored.selectionStart,
      restored.selectionEnd,
    );
    return restored.value;
  }

  function onChange(event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) {
    setTyping(event.target.value, readInputSelection(event.target));
  }

  function handleKeyDown(
    event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>,
  ): string | null {
    const intent = matchUndoShortcut(toShortcutEvent(event));
    if (!intent) return null;
    event.preventDefault();
    return intent === "undo" ? undo(event.currentTarget) : redo(event.currentTarget);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) {
    handleKeyDown(event);
  }

  return {
    value: state.stack.present.value,
    canUndo: state.stack.past.length > 0,
    canRedo: state.stack.future.length > 0,
    getValue,
    setTyping,
    commitDiscrete,
    reset,
    undo,
    redo,
    onChange,
    handleKeyDown,
    onKeyDown,
    bind: {
      value: state.stack.present.value,
      onChange,
      onKeyDown,
    },
  };
}

export type UndoableTextController = ReturnType<typeof useUndoableText>;

export function useUndoableTags(initialTags: readonly string[] = [], maxDepth = UNDO_MAX_DEPTH) {
  const [state, setState] = useState<RevisionedStack<TagInputState>>(() => ({
    stack: createUndoStack({ tags: [...initialTags], draft: "" }),
    rev: 0,
  }));
  const latestRef = useRef<RevisionedStack<TagInputState> | null>(null);
  const selectionRafRef = useRef<number | null>(null);

  function cancelPendingSelection() {
    if (selectionRafRef.current !== null) {
      cancelAnimationFrame(selectionRafRef.current);
      selectionRafRef.current = null;
    }
  }

  function scheduleSelectionRestore(
    target: HTMLInputElement | null | undefined,
    expectedDraft: string,
    start?: number,
    end?: number,
  ) {
    cancelPendingSelection();
    if (!target) return;
    selectionRafRef.current = requestAnimationFrame(() => {
      selectionRafRef.current = null;
      if (!target.isConnected || document.activeElement !== target) return;
      if (target.value !== expectedDraft) return;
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

  function currentRevision(): RevisionedStack<TagInputState> {
    return latestRef.current && latestRef.current.rev >= state.rev ? latestRef.current : state;
  }

  function transition(
    transform: (prev: UndoStack<TagInputState>) => UndoStack<TagInputState>,
  ): UndoSnapshot<TagInputState> | null {
    const current = currentRevision();
    const nextStack = transform(current.stack);
    if (nextStack === current.stack) return null;
    const nextState = { stack: nextStack, rev: current.rev + 1 };
    latestRef.current = nextState;
    setState(nextState);
    return nextStack.present;
  }

  function getTags(): string[] {
    return currentRevision().stack.present.value.tags;
  }

  function setDraft(nextDraft: string, selection?: SelectionRange) {
    cancelPendingSelection();
    transition((prev) =>
      pushUndoTagState(
        prev,
        { tags: prev.present.value.tags, draft: nextDraft },
        {
          source: "typing",
          selection,
          now: Date.now(),
          maxDepth,
        },
      ),
    );
  }

  function commitTags(nextTags: readonly string[], nextDraft?: string) {
    cancelPendingSelection();
    transition((prev) =>
      pushUndoTagState(
        prev,
        {
          tags: [...nextTags],
          draft: nextDraft ?? prev.present.value.draft,
        },
        {
          source: "discrete",
          now: Date.now(),
          maxDepth,
        },
      ),
    );
  }

  function reset(nextTags: readonly string[] = []) {
    setState((prev) => ({
      stack: resetUndoStack({ tags: [...nextTags], draft: "" }),
      rev: prev.rev + 1,
    }));
  }

  function undo(target?: HTMLInputElement | null): TagInputState | null {
    const restored = transition(undoStack);
    if (!restored) return null;
    scheduleSelectionRestore(
      target,
      restored.value.draft,
      restored.selectionStart,
      restored.selectionEnd,
    );
    return restored.value;
  }

  function redo(target?: HTMLInputElement | null): TagInputState | null {
    const restored = transition(redoStack);
    if (!restored) return null;
    scheduleSelectionRestore(
      target,
      restored.value.draft,
      restored.selectionStart,
      restored.selectionEnd,
    );
    return restored.value;
  }

  function onDraftChange(event: ChangeEvent<HTMLInputElement>) {
    setDraft(event.target.value, readInputSelection(event.target));
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>): TagInputState | null {
    const intent = matchUndoShortcut(toShortcutEvent(event));
    if (!intent) return null;
    event.preventDefault();
    return intent === "undo" ? undo(event.currentTarget) : redo(event.currentTarget);
  }

  return {
    tags: state.stack.present.value.tags,
    draft: state.stack.present.value.draft,
    canUndo: state.stack.past.length > 0,
    canRedo: state.stack.future.length > 0,
    getTags,
    setDraft,
    commitTags,
    reset,
    undo,
    redo,
    onDraftChange,
    handleKeyDown,
  };
}

export type UndoableTagsController = ReturnType<typeof useUndoableTags>;
