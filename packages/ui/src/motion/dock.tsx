"use client";

import {
  cancelFrame,
  frame,
  type HTMLMotionProps,
  motion,
  useReducedMotion,
  useSpring,
} from "motion/react";
import {
  createContext,
  type ComponentProps,
  type FocusEvent,
  type FormEvent,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from "react";
import { cn } from "../lib/utils";
import { EASE_OUT, SPRING_DOCK } from "./ease";

const DOCK_PILL_SPRING = {
  stiffness: SPRING_DOCK.stiffness,
  damping: SPRING_DOCK.damping,
  mass: SPRING_DOCK.mass,
} as const;
const DOCK_LABEL_REDUCED = {
  width: { duration: 0 },
  opacity: { duration: 0.12, ease: EASE_OUT },
} as const;

const HOVER_COLLAPSE_DELAY_MS = 80;
const SEARCH_COLLAPSE_DELAY_MS = 120;

function matchesFocusVisible(el: HTMLElement): boolean {
  try {
    return el.matches(":focus-visible");
  } catch {
    return true;
  }
}

function useDelayedCollapse(delayMs: number, onCollapse: () => void) {
  const timerRef = useRef<number | null>(null);

  const clear = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const schedule = useCallback(() => {
    clear();
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      onCollapse();
    }, delayMs);
  }, [clear, delayMs, onCollapse]);

  return useMemo(() => ({ clear, schedule }), [clear, schedule]);
}

export interface DockProps extends HTMLMotionProps<"div"> {
  children?: ReactNode;
}

export function Dock({ className, children, ...props }: DockProps) {
  return (
    <motion.div
      layoutRoot
      data-slot="dock"
      className={cn(
        "rounded-full border border-border bg-card/92 px-2 py-1.5 shadow-[0_8px_24px_-8px_rgb(0_0_0/0.16)] backdrop-blur-sm",
        className,
      )}
      {...props}
    >
      {children}
    </motion.div>
  );
}

export function DockSeparator({ className, ...props }: ComponentProps<"span">) {
  return (
    <span
      aria-hidden="true"
      data-slot="dock-separator"
      className={cn("mx-1 h-5 w-px shrink-0 self-center bg-foreground/12", className)}
      {...props}
    />
  );
}

interface DockNavTabsContextValue {
  reduce: boolean;
  hoveredValue: string | null;
  focusedValue: string | null;
  labelWidths: Readonly<Record<string, number>>;
  onTabHoverStart: (value: string) => void;
  onTabFocus: (value: string) => void;
  onTabBlur: (value: string) => void;
}

const DockNavTabsContext = createContext<DockNavTabsContextValue | null>(null);

function useDockNavTabsContext(): DockNavTabsContextValue {
  const ctx = useContext(DockNavTabsContext);
  if (!ctx) throw new Error("DockNavTab must be used within DockNavTabs");
  return ctx;
}

function measureLabelWidths(list: HTMLElement): Record<string, number> {
  const next: Record<string, number> = {};
  for (const tab of list.querySelectorAll<HTMLElement>('[data-slot="dock-nav-tab"]')) {
    const key = tab.dataset.tabValue;
    const measure = tab.querySelector<HTMLElement>("[data-tabs-label-measure]");
    if (!key || !measure) continue;
    const width = measure.getBoundingClientRect().width;
    if (width > 0) next[key] = width;
  }
  return next;
}

function labelWidthsChanged(
  prev: Readonly<Record<string, number>>,
  next: Readonly<Record<string, number>>,
): boolean {
  const nextKeys = Object.keys(next);
  if (Object.keys(prev).length !== nextKeys.length) return true;
  return nextKeys.some((key) => Math.abs((prev[key] ?? 0) - (next[key] ?? 0)) > 0.25);
}

function computeSettledActiveBox(
  list: HTMLElement,
  activeValue: string,
  hoveredValue: string | null,
  focusedValue: string | null,
): { x: number; width: number } | null {
  if (!activeValue) return null;
  const tabs = list.querySelectorAll<HTMLElement>('[data-slot="dock-nav-tab"]');
  if (tabs.length === 0) return null;

  const listStyle = getComputedStyle(list);
  const gap = Number.parseFloat(listStyle.columnGap) || 2;
  let cursorX = Number.parseFloat(listStyle.paddingLeft) || 0;

  for (const tab of tabs) {
    const key = tab.dataset.tabValue ?? "";
    const link = tab.querySelector<HTMLElement>("a, button");
    const iconSlot = tab.querySelector<HTMLElement>("[data-tabs-icon]");
    const labelMeasure = tab.querySelector<HTMLElement>("[data-tabs-label-measure]");

    const linkStyle = link ? getComputedStyle(link) : null;
    const padX = linkStyle
      ? (Number.parseFloat(linkStyle.paddingLeft) || 0) +
        (Number.parseFloat(linkStyle.paddingRight) || 0)
      : 20;
    const iconW = iconSlot ? iconSlot.getBoundingClientRect().width : 0;
    const labelW = labelMeasure ? labelMeasure.getBoundingClientRect().width : 0;
    const willExpand = key === activeValue || key === hoveredValue || key === focusedValue;
    const settledW = padX + iconW + (willExpand ? labelW : 0);

    if (key === activeValue) return { x: cursorX, width: settledW };
    cursorX += settledW + gap;
  }

  return null;
}

function applyStaticClipPaths(list: HTMLElement): void {
  for (const label of list.querySelectorAll<HTMLElement>("[data-tabs-label]")) {
    label.style.clipPath =
      label.closest("[data-active]") !== null ? "inset(0)" : "inset(0 100% 0 0)";
  }
}

function syncDynamicClipPaths(list: HTMLElement, indicator: HTMLElement | null): string | null {
  const labels = list.querySelectorAll<HTMLElement>("[data-tabs-label]");
  if (!indicator || indicator.style.opacity === "0") {
    for (const label of labels) label.style.clipPath = "inset(0 100% 0 0)";
    return null;
  }

  const indRect = indicator.getBoundingClientRect();
  if (indRect.width <= 0.5 || indRect.height <= 0.5) {
    applyStaticClipPaths(list);
    return null;
  }

  const clips: string[] = [];
  let keyParts = `${indRect.left.toFixed(1)},${indRect.right.toFixed(1)}`;
  for (const label of labels) {
    const rect = label.getBoundingClientRect();
    if (rect.width <= 0.5 || rect.height <= 0.5) {
      clips.push("inset(0 100% 0 0)");
      continue;
    }
    keyParts += `|${rect.left.toFixed(1)},${rect.width.toFixed(1)}`;
    const left = Math.max(0, indRect.left - rect.left);
    const right = Math.max(0, rect.right - indRect.right);
    const top = Math.max(0, indRect.top - rect.top);
    const bottom = Math.max(0, rect.bottom - indRect.bottom);
    clips.push(
      left + right >= rect.width - 0.5 || top + bottom >= rect.height - 0.5
        ? "inset(0 100% 0 0)"
        : `inset(${top}px ${right}px ${bottom}px ${left}px)`,
    );
  }

  labels.forEach((label, index) => {
    const nextClip = clips[index];
    if (nextClip && label.style.clipPath !== nextClip) label.style.clipPath = nextClip;
  });

  return keyParts;
}

export interface DockNavTabsProps {
  activeValue: string;
  className?: string;
  children: ReactNode;
}

export function DockNavTabs({ activeValue, className, children }: DockNavTabsProps) {
  const reduce = useReducedMotion() ?? false;
  const [hoveredValue, setHoveredValue] = useState<string | null>(null);
  const [focusedValue, setFocusedValue] = useState<string | null>(null);
  const [labelWidths, setLabelWidths] = useState<Record<string, number>>({});

  const pillX = useSpring(0, DOCK_PILL_SPRING);
  const pillW = useSpring(0, DOCK_PILL_SPRING);

  const listElRef = useRef<HTMLDivElement | null>(null);
  const indicatorElRef = useRef<HTMLSpanElement | null>(null);
  const hasPlacedRef = useRef(false);
  const labelWidthsRef = useRef<Record<string, number>>({});
  const stateRef = useRef({ activeValue, hoveredValue, focusedValue, reduce });

  const clearHover = useCallback(() => setHoveredValue(null), []);
  const hoverCollapse = useDelayedCollapse(HOVER_COLLAPSE_DELAY_MS, clearHover);

  const onTabHoverStart = useCallback(
    (value: string) => {
      hoverCollapse.clear();
      setHoveredValue(value);
    },
    [hoverCollapse],
  );

  const onListPointerLeave = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      if (event.pointerType === "mouse") hoverCollapse.schedule();
    },
    [hoverCollapse],
  );

  const onTabFocus = useCallback((value: string) => setFocusedValue(value), []);
  const onTabBlur = useCallback((value: string) => {
    setFocusedValue((current) => (current === value ? null : current));
  }, []);

  const refreshLabelMeasurements = useCallback((list: HTMLElement): boolean => {
    const measured = measureLabelWidths(list);
    if (Object.keys(measured).length === 0) return false;
    if (!labelWidthsChanged(labelWidthsRef.current, measured)) return false;
    labelWidthsRef.current = measured;
    setLabelWidths(measured);
    return true;
  }, []);

  const snapPillToCurrent = useCallback(
    (list: HTMLElement) => {
      const indicator = indicatorElRef.current;
      const {
        activeValue: curActive,
        hoveredValue: curHover,
        focusedValue: curFocus,
      } = stateRef.current;
      const box = computeSettledActiveBox(list, curActive, curHover, curFocus);
      if (!box || !indicator) return;
      pillX.jump(box.x);
      pillW.jump(box.width);
      indicator.style.opacity = "1";
      list.dataset.pillReady = "";
      hasPlacedRef.current = true;
      syncDynamicClipPaths(list, indicator);
    },
    [pillW, pillX],
  );

  const attachObserverRef = useCallback(
    (wrapper: HTMLDivElement | null) => {
      if (!wrapper) return;

      let cancelled = false;
      if (typeof document !== "undefined" && document.fonts?.ready) {
        void document.fonts.ready.then(() => {
          if (cancelled || !listElRef.current) return;
          const widthsChanged = refreshLabelMeasurements(listElRef.current);
          if (widthsChanged || !hasPlacedRef.current || stateRef.current.reduce) {
            snapPillToCurrent(listElRef.current);
          }
        });
      }

      let observer: ResizeObserver | null = null;
      let isFirstObserve = true;
      if (typeof ResizeObserver !== "undefined") {
        observer = new ResizeObserver(() => {
          if (isFirstObserve) {
            isFirstObserve = false;
            return;
          }
          if (!listElRef.current) return;
          const widthsChanged = refreshLabelMeasurements(listElRef.current);
          if (widthsChanged || !hasPlacedRef.current || stateRef.current.reduce) {
            snapPillToCurrent(listElRef.current);
          }
        });
        observer.observe(wrapper);
      }

      return () => {
        cancelled = true;
        hoverCollapse.clear();
        observer?.disconnect();
        hasPlacedRef.current = false;
      };
    },
    [hoverCollapse, refreshLabelMeasurements, snapPillToCurrent],
  );

  const syncIndicatorRef = useCallback(
    (list: HTMLDivElement | null) => {
      listElRef.current = list;
      stateRef.current = { activeValue, hoveredValue, focusedValue, reduce };
      const indicator = indicatorElRef.current;
      if (!list || !indicator) return;

      refreshLabelMeasurements(list);
      const box = computeSettledActiveBox(list, activeValue, hoveredValue, focusedValue);

      if (!box) {
        indicator.style.opacity = "0";
        delete list.dataset.pillReady;
        hasPlacedRef.current = false;
        syncDynamicClipPaths(list, indicator);
        return;
      }

      const instant = reduce || !hasPlacedRef.current;
      indicator.style.opacity = "1";
      list.dataset.pillReady = "";

      if (instant) {
        pillX.jump(box.x);
        pillW.jump(box.width);
        hasPlacedRef.current = true;
        applyStaticClipPaths(list);
        return;
      }

      pillX.set(box.x);
      pillW.set(box.width);

      let lastKey: string | null = null;
      let stableFrames = 0;
      const startedAt = typeof performance !== "undefined" ? performance.now() : Date.now();

      const tick = () => {
        const key = syncDynamicClipPaths(list, indicator);
        const now = typeof performance !== "undefined" ? performance.now() : Date.now();
        const elapsed = now - startedAt;

        if (key === lastKey) stableFrames += 1;
        else {
          lastKey = key;
          stableFrames = 0;
        }

        if ((elapsed >= 120 && stableFrames >= 4) || elapsed >= 1200) cancelFrame(tick);
      };

      syncDynamicClipPaths(list, indicator);
      frame.postRender(tick, true);
      return () => cancelFrame(tick);
    },
    [activeValue, focusedValue, hoveredValue, pillW, pillX, reduce, refreshLabelMeasurements],
  );

  const contextValue = useMemo<DockNavTabsContextValue>(
    () => ({
      reduce,
      hoveredValue,
      focusedValue,
      labelWidths,
      onTabHoverStart,
      onTabFocus,
      onTabBlur,
    }),
    [focusedValue, hoveredValue, labelWidths, onTabBlur, onTabFocus, onTabHoverStart, reduce],
  );

  return (
    <DockNavTabsContext.Provider value={contextValue}>
      <div ref={attachObserverRef} className="inline-flex">
        <div
          ref={syncIndicatorRef}
          data-slot="dock-nav-tabs"
          data-active-value={activeValue}
          onPointerLeave={onListPointerLeave}
          className={cn("group/dock-tabs relative flex items-center gap-0.5", className)}
        >
          <motion.span
            ref={indicatorElRef}
            aria-hidden="true"
            data-tabs-indicator=""
            style={{ x: pillX, width: pillW, opacity: 0, borderRadius: 9999 }}
            className="pointer-events-none absolute top-0 left-0 z-[15] h-9 rounded-full bg-primary"
          />
          {children}
        </div>
      </div>
    </DockNavTabsContext.Provider>
  );
}

export interface DockNavTabRenderLinkProps {
  className: string;
  "aria-current": "page" | undefined;
  "data-expanded": "" | undefined;
  onFocus: (event: FocusEvent<HTMLElement>) => void;
  onBlur: () => void;
  children: ReactNode;
}

export interface DockNavTabProps {
  value?: string;
  active: boolean;
  icon: ReactNode;
  label: string;
  renderLink: (props: DockNavTabRenderLinkProps) => ReactNode;
  className?: string;
}

export function DockNavTab({ value, active, icon, label, renderLink, className }: DockNavTabProps) {
  const {
    reduce,
    hoveredValue,
    focusedValue,
    labelWidths,
    onTabHoverStart,
    onTabFocus,
    onTabBlur,
  } = useDockNavTabsContext();
  const tabKey = value ?? label;
  const isExpanded = active || hoveredValue === tabKey || focusedValue === tabKey;
  const labelAnimate = {
    width: isExpanded ? (labelWidths[tabKey] ?? "auto") : 0,
    opacity: isExpanded ? 1 : 0,
    x: reduce || isExpanded ? 0 : -4,
  };
  const labelTransition = reduce ? DOCK_LABEL_REDUCED : SPRING_DOCK;

  const renderContent = (measured: boolean) => (
    <>
      <span
        data-tabs-icon={measured ? "" : undefined}
        className="inline-flex size-4 shrink-0 items-center justify-center"
      >
        {icon}
      </span>
      <motion.span
        data-tabs-text={measured ? "" : undefined}
        initial={false}
        animate={labelAnimate}
        transition={labelTransition}
        className="inline-flex overflow-hidden whitespace-nowrap"
      >
        <span
          data-tabs-label-measure={measured ? "" : undefined}
          className="inline-block shrink-0 pl-1.5 pr-1"
        >
          {label}
        </span>
      </motion.span>
    </>
  );

  return (
    <div
      data-slot="dock-nav-tab"
      data-tab-value={tabKey}
      data-active={active ? "" : undefined}
      data-expanded={isExpanded ? "" : undefined}
      onPointerEnter={(event: PointerEvent<HTMLDivElement>) => {
        if (event.pointerType === "mouse") onTabHoverStart(tabKey);
      }}
      className={cn("relative shrink-0", className)}
    >
      {renderLink({
        className: cn(
          "relative z-10 inline-flex h-9 items-center justify-center rounded-full px-2.5 text-sm font-medium whitespace-nowrap transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-4 [&_svg]:shrink-0",
          active
            ? "text-muted-foreground group-not-data-[pill-ready]/dock-tabs:bg-primary group-not-data-[pill-ready]/dock-tabs:text-primary-foreground"
            : isExpanded
              ? "bg-[var(--public-accent-soft)] text-foreground"
              : "text-muted-foreground hover:text-foreground",
        ),
        "aria-current": active ? "page" : undefined,
        "data-expanded": isExpanded ? "" : undefined,
        onFocus: (event) => {
          if (matchesFocusVisible(event.currentTarget)) onTabFocus(tabKey);
        },
        onBlur: () => onTabBlur(tabKey),
        children: renderContent(true),
      })}

      <span
        data-tabs-label=""
        aria-hidden="true"
        inert
        className="pointer-events-none absolute inset-0 z-20 inline-flex items-center justify-center px-2.5 text-sm font-medium whitespace-nowrap text-primary-foreground [&_svg]:size-4 [&_svg]:shrink-0"
        style={{ clipPath: active ? "inset(0)" : "inset(0 100% 0 0)" }}
      >
        {renderContent(false)}
      </span>
    </div>
  );
}

export interface DockSearchProps {
  active?: boolean;
  action?: string;
  name?: string;
  placeholder?: string;
  ariaLabel?: string;
  submitLabel?: string;
  icon: ReactNode;
  onSearch?: (query: string) => void;
  className?: string;
}

export function DockSearch({
  active = false,
  action = "/search",
  name = "q",
  placeholder = "搜索…",
  ariaLabel = "搜索内容",
  submitLabel = "搜索",
  icon,
  onSearch,
  className,
}: DockSearchProps) {
  const reduce = useReducedMotion() ?? false;
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);

  const isExpanded = hovered || focused || pinned || query.trim().length > 0;
  const clearHover = useCallback(() => setHovered(false), []);
  const searchCollapse = useDelayedCollapse(SEARCH_COLLAPSE_DELAY_MS, clearHover);

  const attachFormRef = useCallback(
    (node: HTMLFormElement | null) => {
      if (!node) return;
      return () => searchCollapse.clear();
    },
    [searchCollapse],
  );

  const handleFocus = (event: FocusEvent<HTMLFormElement>) => {
    searchCollapse.clear();
    const target: EventTarget = event.target;
    if (
      target === inputRef.current ||
      (target instanceof HTMLElement && matchesFocusVisible(target))
    ) {
      setFocused(true);
    }
  };

  const handleBlur = (event: FocusEvent<HTMLFormElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setFocused(false);
      setPinned(false);
    }
  };

  const handleButtonClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (!isExpanded || query.trim().length === 0) {
      event.preventDefault();
      searchCollapse.clear();
      setPinned(true);
      setFocused(true);
      inputRef.current?.focus();
    }
  };

  const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      searchCollapse.clear();
      setQuery("");
      setPinned(false);
      setFocused(false);
      setHovered(false);
      event.currentTarget.blur();
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    if (!onSearch) return;
    event.preventDefault();
    const trimmed = query.trim();
    searchCollapse.clear();
    setQuery("");
    setPinned(false);
    setFocused(false);
    setHovered(false);
    inputRef.current?.blur();
    onSearch(trimmed);
  };

  return (
    <form
      ref={attachFormRef}
      action={action}
      method="get"
      role="search"
      data-slot="dock-search"
      data-expanded={isExpanded ? "" : undefined}
      onSubmit={handleSubmit}
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") {
          searchCollapse.clear();
          setHovered(true);
        }
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === "mouse") searchCollapse.schedule();
      }}
      onFocus={handleFocus}
      onBlur={handleBlur}
      className={cn("shrink-0", className)}
    >
      <div
        className={cn(
          "inline-flex h-8 items-center rounded-full border transition-[background-color,border-color,box-shadow] duration-150 sm:h-9",
          isExpanded
            ? "border-input bg-background/85 focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/20"
            : active
              ? "border-transparent bg-primary"
              : "border-transparent bg-transparent hover:bg-[var(--public-accent-soft)]",
        )}
      >
        <button
          type="submit"
          aria-label={submitLabel}
          aria-expanded={isExpanded}
          onClick={handleButtonClick}
          className={cn(
            "inline-flex size-[30px] shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring sm:size-[34px] [&_svg]:size-4 [&_svg]:shrink-0",
            active && !isExpanded
              ? "text-primary-foreground"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {icon}
        </button>

        <motion.div
          data-slot="dock-search-field"
          initial={false}
          animate={{
            width: isExpanded ? "auto" : 0,
            opacity: isExpanded ? 1 : 0,
            x: reduce || isExpanded ? 0 : -4,
          }}
          transition={reduce ? DOCK_LABEL_REDUCED : SPRING_DOCK}
          className="inline-flex overflow-hidden"
        >
          <div className="flex w-32 items-center pr-3 sm:w-36 lg:w-40">
            <input
              ref={inputRef}
              type="search"
              name={name}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={handleInputKeyDown}
              placeholder={placeholder}
              aria-label={ariaLabel}
              tabIndex={isExpanded ? 0 : -1}
              className={cn(
                "min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground/70",
                !isExpanded && "pointer-events-none",
              )}
            />
          </div>
        </motion.div>
      </div>
    </form>
  );
}
