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
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  useCallback,
  useContext,
  useRef,
  useState,
} from "react";
import { cn } from "../lib/utils";
import { EASE_OUT, SPRING_DOCK } from "./ease";

const DOCK_LABEL_SPRING = SPRING_DOCK;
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

export interface DockProps extends HTMLMotionProps<"div"> {
  children?: ReactNode;
}

/**
 * Floating bottom Dock surface adapted from beui.dev/components/motion/dock,
 * constrained to monochrome semantic tokens per docs/DESIGN.md.
 */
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

export interface DockItemProps extends HTMLMotionProps<"div"> {
  children?: ReactNode;
}

export function DockItem({ className, children, ...props }: DockItemProps) {
  return (
    <motion.div
      data-slot="dock-item"
      className={cn("inline-flex shrink-0 items-center", className)}
      {...props}
    >
      {children}
    </motion.div>
  );
}

export interface DockSeparatorProps extends ComponentProps<"span"> {}

export function DockSeparator({ className, ...props }: DockSeparatorProps) {
  return (
    <span
      aria-hidden="true"
      data-slot="dock-separator"
      className={cn("mx-1 h-5 w-px shrink-0 self-center bg-foreground/12", className)}
      {...props}
    />
  );
}

export type DockNavIconsMode = "always" | "selected";

interface DockNavTabsContextValue {
  icons: DockNavIconsMode;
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
  if (!ctx) {
    throw new Error("DockNavTab must be used within DockNavTabs");
  }
  return ctx;
}

function measureLabelWidths(list: HTMLElement): Record<string, number> {
  const next: Record<string, number> = {};
  const tabs = list.querySelectorAll<HTMLElement>('[data-slot="dock-nav-tab"]');
  for (const tab of tabs) {
    const key = tab.dataset.tabValue;
    const measure = tab.querySelector<HTMLElement>("[data-tabs-label-measure]");
    if (!key || !measure) continue;
    const width = measure.getBoundingClientRect().width;
    if (width > 0) {
      next[key] = width;
    }
  }
  return next;
}

function labelWidthsChanged(
  prev: Readonly<Record<string, number>>,
  next: Readonly<Record<string, number>>,
): boolean {
  const prevKeys = Object.keys(prev);
  const nextKeys = Object.keys(next);
  if (prevKeys.length !== nextKeys.length) return true;
  return nextKeys.some((key) => Math.abs((prev[key] ?? 0) - (next[key] ?? 0)) > 0.25);
}

interface SettledPillBox {
  x: number;
  width: number;
}

/**
 * Compute the active tab's exact settled (x, width) inside the tab list without
 * mutating DOM styles, so the gliding pill targets the final settled box rather
 * than chasing mid-animation sibling widths.
 */
function computeSettledActiveBox(
  list: HTMLElement,
  activeValue: string,
  hoveredValue: string | null,
  focusedValue: string | null,
): SettledPillBox | null {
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

    if (key === activeValue) {
      return { x: cursorX, width: settledW };
    }
    cursorX += settledW + gap;
  }

  return null;
}

function applyStaticClipPaths(list: HTMLElement): void {
  const labels = list.querySelectorAll<HTMLElement>("[data-tabs-label]");
  for (const label of labels) {
    const isActiveTab = label.closest("[data-active]") !== null;
    label.style.clipPath = isActiveTab ? "inset(0)" : "inset(0 100% 0 0)";
  }
}

function syncDynamicClipPaths(list: HTMLElement, indicator: HTMLElement | null): string | null {
  const labels = list.querySelectorAll<HTMLElement>("[data-tabs-label]");
  if (!indicator || indicator.style.opacity === "0") {
    for (const label of labels) {
      label.style.clipPath = "inset(0 100% 0 0)";
    }
    return null;
  }

  const indRect = indicator.getBoundingClientRect();
  if (indRect.width <= 0.5 || indRect.height <= 0.5) {
    applyStaticClipPaths(list);
    return null;
  }

  // Read all geometry before writing inline clip-path to avoid interleaved layout flushes.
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
    if (left + right >= rect.width - 0.5 || top + bottom >= rect.height - 0.5) {
      clips.push("inset(0 100% 0 0)");
    } else {
      clips.push(`inset(${top}px ${right}px ${bottom}px ${left}px)`);
    }
  }

  labels.forEach((label, index) => {
    const nextClip = clips[index];
    if (nextClip && label.style.clipPath !== nextClip) {
      label.style.clipPath = nextClip;
    }
  });

  return keyParts;
}

export interface DockNavTabsProps {
  activeValue: string;
  icons?: DockNavIconsMode;
  className?: string;
  children: ReactNode;
}

/**
 * Expandable icon pill strip combining pre-measured numeric label widths
 * (beui.dev/components/blocks/expandable-tabs) with a spring-tracked indicator
 * pill and clip-path color sweep (beui.dev/components/motion/tabs), zero useEffect.
 */
export function DockNavTabs({
  activeValue,
  icons = "always",
  className,
  children,
}: DockNavTabsProps) {
  const reduce = useReducedMotion() ?? false;
  const [hoveredValue, setHoveredValue] = useState<string | null>(null);
  const [focusedValue, setFocusedValue] = useState<string | null>(null);
  const [labelWidths, setLabelWidths] = useState<Record<string, number>>({});

  const pillX = useSpring(0, DOCK_PILL_SPRING);
  const pillW = useSpring(0, DOCK_PILL_SPRING);

  const listElRef = useRef<HTMLDivElement | null>(null);
  const indicatorElRef = useRef<HTMLSpanElement | null>(null);
  const hasPlacedRef = useRef(false);
  const collapseTimerRef = useRef<number | null>(null);
  const stateRef = useRef({ activeValue, hoveredValue, focusedValue, reduce });

  const clearCollapseTimer = useCallback(() => {
    if (collapseTimerRef.current !== null) {
      window.clearTimeout(collapseTimerRef.current);
      collapseTimerRef.current = null;
    }
  }, []);

  const onTabHoverStart = useCallback(
    (value: string) => {
      clearCollapseTimer();
      setHoveredValue(value);
    },
    [clearCollapseTimer],
  );

  const onListPointerLeave = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      if (event.pointerType !== "mouse") return;
      clearCollapseTimer();
      collapseTimerRef.current = window.setTimeout(() => {
        collapseTimerRef.current = null;
        setHoveredValue(null);
      }, HOVER_COLLAPSE_DELAY_MS);
    },
    [clearCollapseTimer],
  );

  const onTabFocus = useCallback((value: string) => {
    setFocusedValue(value);
  }, []);

  const onTabBlur = useCallback((value: string) => {
    setFocusedValue((current) => (current === value ? null : current));
  }, []);

  const refreshLabelMeasurements = useCallback((list: HTMLElement) => {
    const measured = measureLabelWidths(list);
    if (Object.keys(measured).length > 0) {
      setLabelWidths((prev) => (labelWidthsChanged(prev, measured) ? measured : prev));
    }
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

  // Stable outer ref: owns ResizeObserver, font-ready resync, and unmount cleanup (never churns on tab switches).
  const attachObserverRef = useCallback(
    (wrapper: HTMLDivElement | null) => {
      if (!wrapper) return;

      let cancelled = false;
      if (typeof document !== "undefined" && document.fonts?.ready) {
        void document.fonts.ready.then(() => {
          if (cancelled || !listElRef.current) return;
          refreshLabelMeasurements(listElRef.current);
          snapPillToCurrent(listElRef.current);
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
          refreshLabelMeasurements(listElRef.current);
          if (stateRef.current.reduce) {
            snapPillToCurrent(listElRef.current);
          }
        });
        observer.observe(wrapper);
      }

      return () => {
        cancelled = true;
        clearCollapseTimer();
        observer?.disconnect();
        hasPlacedRef.current = false;
      };
    },
    [clearCollapseTimer, refreshLabelMeasurements, snapPillToCurrent],
  );

  // Commit-phase indicator sync on native <div> (React 19 ref callback, zero useEffect):
  // unlike motion.* wrappers, native DOM elements always run ref cleanup + callback when deps change.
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

        if (key === lastKey) {
          stableFrames += 1;
        } else {
          lastKey = key;
          stableFrames = 0;
        }

        if ((elapsed >= 80 && stableFrames >= 3) || elapsed >= 650) {
          cancelFrame(tick);
        }
      };

      syncDynamicClipPaths(list, indicator);
      frame.postRender(tick, true);

      return () => {
        cancelFrame(tick);
      };
    },
    [activeValue, focusedValue, hoveredValue, pillW, pillX, reduce, refreshLabelMeasurements],
  );

  return (
    <DockNavTabsContext.Provider
      value={{
        icons,
        reduce,
        hoveredValue,
        focusedValue,
        labelWidths,
        onTabHoverStart,
        onTabFocus,
        onTabBlur,
      }}
    >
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
    icons,
    reduce,
    hoveredValue,
    focusedValue,
    labelWidths,
    onTabHoverStart,
    onTabFocus,
    onTabBlur,
  } = useDockNavTabsContext();
  const tabKey = value ?? label;
  const showIcon = icons === "always" || active;
  const isExpanded = active || hoveredValue === tabKey || focusedValue === tabKey;
  const measuredWidth = labelWidths[tabKey];
  const targetWidth = isExpanded ? (measuredWidth ?? "auto") : 0;

  const labelAnimate = reduce
    ? {
        width: targetWidth,
        opacity: isExpanded ? 1 : 0,
        x: 0,
      }
    : {
        width: targetWidth,
        opacity: isExpanded ? 1 : 0,
        x: isExpanded ? 0 : -4,
      };

  const labelTransition = reduce ? DOCK_LABEL_REDUCED : DOCK_LABEL_SPRING;

  return (
    <div
      data-slot="dock-nav-tab"
      data-tab-value={tabKey}
      data-active={active ? "" : undefined}
      data-expanded={isExpanded ? "" : undefined}
      onPointerEnter={(event: PointerEvent<HTMLDivElement>) => {
        if (event.pointerType === "mouse") {
          onTabHoverStart(tabKey);
        }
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
          if (matchesFocusVisible(event.currentTarget)) {
            onTabFocus(tabKey);
          }
        },
        onBlur: () => {
          onTabBlur(tabKey);
        },
        children: (
          <>
            {showIcon ? (
              <span
                data-tabs-icon=""
                className="inline-flex size-4 shrink-0 items-center justify-center"
              >
                {icon}
              </span>
            ) : null}
            <motion.span
              data-tabs-text=""
              initial={false}
              animate={labelAnimate}
              transition={labelTransition}
              className="inline-flex overflow-hidden whitespace-nowrap"
            >
              <span data-tabs-label-measure="" className="inline-block shrink-0 pl-1.5 pr-1">
                {label}
              </span>
            </motion.span>
          </>
        ),
      })}

      <span
        data-tabs-label=""
        aria-hidden="true"
        inert
        className="pointer-events-none absolute inset-0 z-20 inline-flex items-center justify-center px-2.5 text-sm font-medium whitespace-nowrap text-primary-foreground [&_svg]:size-4 [&_svg]:shrink-0"
        style={{ clipPath: active ? "inset(0)" : "inset(0 100% 0 0)" }}
      >
        {showIcon ? (
          <span className="inline-flex size-4 shrink-0 items-center justify-center">{icon}</span>
        ) : null}
        <motion.span
          initial={false}
          animate={labelAnimate}
          transition={labelTransition}
          className="inline-flex overflow-hidden whitespace-nowrap"
        >
          <span className="inline-block shrink-0 pl-1.5 pr-1">{label}</span>
        </motion.span>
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
  className?: string;
}

/**
 * Icon-collapsed Dock search pill that expands smoothly on hover, click, or keyboard focus
 * and stays open while focused or carrying a query (zero useEffect).
 */
export function DockSearch({
  active = false,
  action = "/search",
  name = "q",
  placeholder = "搜索…",
  ariaLabel = "搜索内容",
  submitLabel = "搜索",
  icon,
  className,
}: DockSearchProps) {
  const reduce = useReducedMotion() ?? false;
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [query, setQuery] = useState("");

  const formRef = useRef<HTMLFormElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const collapseTimerRef = useRef<number | null>(null);

  const isExpanded = hovered || focused || pinned || query.trim().length > 0;

  const clearCollapseTimer = useCallback(() => {
    if (collapseTimerRef.current !== null) {
      window.clearTimeout(collapseTimerRef.current);
      collapseTimerRef.current = null;
    }
  }, []);

  const attachFormRef = useCallback(
    (node: HTMLFormElement | null) => {
      formRef.current = node;
      return () => {
        clearCollapseTimer();
        formRef.current = null;
      };
    },
    [clearCollapseTimer],
  );

  const handlePointerEnter = (event: PointerEvent<HTMLFormElement>) => {
    if (event.pointerType !== "mouse") return;
    clearCollapseTimer();
    setHovered(true);
  };

  const handlePointerLeave = (event: PointerEvent<HTMLFormElement>) => {
    if (event.pointerType !== "mouse") return;
    clearCollapseTimer();
    collapseTimerRef.current = window.setTimeout(() => {
      collapseTimerRef.current = null;
      setHovered(false);
    }, SEARCH_COLLAPSE_DELAY_MS);
  };

  const handleFocus = (event: FocusEvent<HTMLFormElement>) => {
    clearCollapseTimer();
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
      clearCollapseTimer();
      setPinned(true);
      setFocused(true);
      inputRef.current?.focus();
    }
  };

  const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      clearCollapseTimer();
      setQuery("");
      setPinned(false);
      setFocused(false);
      setHovered(false);
      event.currentTarget.blur();
    }
  };

  const fieldAnimate = reduce
    ? {
        width: isExpanded ? "auto" : 0,
        opacity: isExpanded ? 1 : 0,
        x: 0,
      }
    : {
        width: isExpanded ? "auto" : 0,
        opacity: isExpanded ? 1 : 0,
        x: isExpanded ? 0 : -4,
      };

  const fieldTransition = reduce ? DOCK_LABEL_REDUCED : DOCK_LABEL_SPRING;

  return (
    <form
      ref={attachFormRef}
      action={action}
      method="get"
      role="search"
      data-slot="dock-search"
      data-expanded={isExpanded ? "" : undefined}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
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
          animate={fieldAnimate}
          transition={fieldTransition}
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
