"use client";

import { AnimatePresence, motion, type Transition, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";
import { cn } from "../lib/utils";
import { EASE_OUT, SPRING_SWAP } from "./ease";

export type ActionSwapAnimation = "blur" | "roll";

export interface ActionSwapIconProps {
  value: string;
  children: ReactNode;
  animation?: ActionSwapAnimation;
  className?: string;
}

type SwapPreset = {
  initial: Record<string, string | number>;
  animate: Record<string, string | number>;
  exit: Record<string, string | number>;
  transition: Transition;
};

const SWAP_PRESETS: Record<ActionSwapAnimation, SwapPreset> = {
  blur: {
    initial: { opacity: 0, scale: 0.65, filter: "blur(4px)" },
    animate: { opacity: 1, scale: 1, filter: "blur(0px)" },
    exit: { opacity: 0, scale: 0.65, filter: "blur(4px)" },
    transition: { duration: 0.2, ease: EASE_OUT },
  },
  roll: {
    initial: { opacity: 0, y: 6, rotate: -18, scale: 0.8 },
    animate: { opacity: 1, y: 0, rotate: 0, scale: 1 },
    exit: { opacity: 0, y: -6, rotate: 18, scale: 0.8 },
    transition: SPRING_SWAP,
  },
};

const REDUCED_PRESET: SwapPreset = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0 },
  transition: { duration: 0.12, ease: EASE_OUT },
};

export function ActionSwapIcon({
  value,
  children,
  animation = "blur",
  className,
}: ActionSwapIconProps) {
  const reduce = useReducedMotion();
  const preset = reduce ? REDUCED_PRESET : SWAP_PRESETS[animation];

  return (
    <span
      className={cn("relative inline-flex items-center justify-center", className)}
      data-slot="action-swap"
    >
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={value}
          className="inline-flex items-center justify-center"
          initial={preset.initial}
          animate={preset.animate}
          exit={preset.exit}
          transition={preset.transition}
        >
          {children}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}
