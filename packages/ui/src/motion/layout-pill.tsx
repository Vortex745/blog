"use client";

import { LayoutGroup, type HTMLMotionProps, motion, useReducedMotion } from "motion/react";
import { createContext, type ReactNode, useContext, useId } from "react";
import { cn } from "../lib/utils";
import { SPRING_LAYOUT } from "./ease";

const MotionPillGroupContext = createContext<string | null>(null);

export interface MotionPillGroupProps {
  id?: string;
  children: ReactNode;
}

export function MotionPillGroup({ id, children }: MotionPillGroupProps) {
  const generatedId = useId();
  const groupId = id ?? `motion-pill-${generatedId}`;

  return (
    <MotionPillGroupContext.Provider value={groupId}>
      <LayoutGroup id={groupId}>{children}</LayoutGroup>
    </MotionPillGroupContext.Provider>
  );
}

export interface MotionPillProps extends Omit<HTMLMotionProps<"span">, "children" | "layoutId"> {
  layoutId?: string;
}

export function MotionPill({ layoutId, className, transition, ...props }: MotionPillProps) {
  const groupId = useContext(MotionPillGroupContext);
  const reduce = useReducedMotion();
  const pillId = layoutId
    ? groupId
      ? `${groupId}-${layoutId}`
      : layoutId
    : groupId
      ? `${groupId}-pill`
      : "motion-pill";

  return (
    <motion.span
      aria-hidden="true"
      data-slot="motion-pill"
      layoutId={pillId}
      transition={reduce ? { duration: 0 } : (transition ?? SPRING_LAYOUT)}
      className={cn("pointer-events-none absolute inset-0 -z-1 rounded-md bg-accent", className)}
      {...props}
    />
  );
}
