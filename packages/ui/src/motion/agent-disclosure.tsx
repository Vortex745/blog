"use client";

import { motion, useReducedMotion } from "motion/react";
import { type CSSProperties, type ReactNode, useState } from "react";
import { cn } from "../lib/utils";
import { EASE_OUT } from "./ease";

export interface ThinkingShimmerProps {
  children?: ReactNode;
  className?: string;
}

/**
 * Shimmering agent status text adapted from beui.dev/components/agents/loading-states.
 * Uses static `.beui-text-shimmer` keyframes in globals.css (zero useEffect, reduced-motion safe).
 */
export function ThinkingShimmer({ children = "思考中…", className }: ThinkingShimmerProps) {
  return (
    <span
      role="status"
      aria-label={typeof children === "string" ? children : "正在思考"}
      data-slot="thinking-shimmer"
      className={cn(
        "beui-text-shimmer inline-flex items-center font-medium text-xs leading-5",
        className,
      )}
    >
      {children}
    </span>
  );
}

export interface AgentDisclosureProps {
  open: boolean;
  id?: string;
  openHeight?: CSSProperties["height"];
  className?: string;
  contentClassName?: string;
  children: ReactNode;
}

/**
 * Shared reveal for collapsible agent content adapted from beUI AgentDisclosure:
 * takes its full height immediately when opened and animates clipPath + opacity + y,
 * only collapsing height back to 0 after the closing animation completes (zero useEffect).
 */
export function AgentDisclosure({
  open,
  id,
  openHeight = "auto",
  className,
  contentClassName,
  children,
}: AgentDisclosureProps) {
  const reduce = useReducedMotion() ?? false;
  const [collapsed, setCollapsed] = useState(!open);
  if (open && collapsed) setCollapsed(false);
  if (reduce && !open && !collapsed) setCollapsed(true);

  return (
    <motion.div
      id={id}
      data-slot="agent-disclosure"
      data-state={open ? "open" : "closed"}
      aria-hidden={!open}
      inert={!open}
      initial={false}
      animate={
        reduce
          ? { opacity: open ? 1 : 0 }
          : {
              opacity: open ? 1 : 0,
              clipPath: open ? "inset(0% 0% 0% 0%)" : "inset(0% 0% 100% 0%)",
              y: open ? 0 : -4,
            }
      }
      transition={{
        duration: reduce ? 0 : open ? 0.22 : 0.14,
        ease: EASE_OUT,
      }}
      onAnimationComplete={() => {
        if (!open) setCollapsed(true);
      }}
      className={cn("overflow-hidden", className)}
      style={{
        height: collapsed ? 0 : openHeight,
        pointerEvents: open ? undefined : "none",
        transformOrigin: "top",
      }}
    >
      <div className={contentClassName}>{children}</div>
    </motion.div>
  );
}
