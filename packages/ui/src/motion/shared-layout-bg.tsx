"use client";

import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from "motion/react";
import {
  createContext,
  type ComponentProps,
  type ReactNode,
  useContext,
  useId,
  useState,
} from "react";
import { useHoverCapable } from "../hooks/use-media-query";
import { cn } from "../lib/utils";
import { EASE_OUT, SPRING_LAYOUT } from "./ease";

type SharedLayoutBgContextValue = {
  activeId: string | null;
  setActiveId: (id: string | null) => void;
  groupId: string;
  reduce: boolean;
  canHover: boolean;
  pillClassName?: string;
};

const SharedLayoutBgContext = createContext<SharedLayoutBgContextValue | null>(null);

export interface SharedLayoutBgProps extends ComponentProps<"div"> {
  children: ReactNode;
  /** Optional externally selected item id shown when pointer is not hovering. */
  selectedId?: string | null;
  /** Custom classes for the gliding background pill. */
  pillClassName?: string;
}

/**
 * Container whose hovered or focused child receives a spring-gliding background pill.
 * Adapted from beui.dev/components/motion/shared-layout-bg without cloneElement or effects.
 */
export function SharedLayoutBg({
  children,
  selectedId = null,
  pillClassName,
  className,
  onMouseLeave,
  onBlur,
  ...props
}: SharedLayoutBgProps) {
  const groupId = useId();
  const reduce = useReducedMotion() ?? false;
  const canHover = useHoverCapable();
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const activeId = hoveredId ?? selectedId;

  return (
    <SharedLayoutBgContext.Provider
      value={{ activeId, setActiveId: setHoveredId, groupId, reduce, canHover, pillClassName }}
    >
      <LayoutGroup id={`shared-bg-${groupId}`}>
        <div
          data-slot="shared-layout-bg"
          className={cn("relative", className)}
          onMouseLeave={(event) => {
            setHoveredId(null);
            onMouseLeave?.(event);
          }}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) {
              setHoveredId(null);
            }
            onBlur?.(event);
          }}
          {...props}
        >
          {children}
        </div>
      </LayoutGroup>
    </SharedLayoutBgContext.Provider>
  );
}

export interface SharedLayoutBgItemProps extends ComponentProps<"div"> {
  itemId: string;
  pillClassName?: string;
}

export function SharedLayoutBgItem({
  itemId,
  pillClassName,
  className,
  children,
  onMouseEnter,
  onFocus,
  ...props
}: SharedLayoutBgItemProps) {
  const ctx = useContext(SharedLayoutBgContext);
  if (!ctx) {
    throw new Error("SharedLayoutBgItem must be used inside SharedLayoutBg");
  }

  const isActive = ctx.activeId === itemId;

  return (
    <div
      data-slot="shared-layout-bg-item"
      data-active={isActive ? "" : undefined}
      className={cn("relative isolate", className)}
      onMouseEnter={(event) => {
        if (ctx.canHover) ctx.setActiveId(itemId);
        onMouseEnter?.(event);
      }}
      onFocus={(event) => {
        ctx.setActiveId(itemId);
        onFocus?.(event);
      }}
      {...props}
    >
      <AnimatePresence initial={false}>
        {isActive && (
          <motion.span
            aria-hidden="true"
            data-slot="shared-layout-bg-pill"
            layoutId={`${ctx.groupId}-pill`}
            initial={ctx.reduce ? { opacity: 0 } : { opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={
              ctx.reduce
                ? { duration: 0.1, ease: EASE_OUT }
                : { layout: SPRING_LAYOUT, opacity: { duration: 0.16, ease: EASE_OUT } }
            }
            className={cn(
              "pointer-events-none absolute inset-0 -z-1 rounded-xl bg-accent/80",
              ctx.pillClassName,
              pillClassName,
            )}
          />
        )}
      </AnimatePresence>
      {children}
    </div>
  );
}
