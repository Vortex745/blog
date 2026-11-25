"use client";

import { motion, useReducedMotion, useScroll, useSpring } from "motion/react";
import { cn } from "../lib/utils";
import { PROGRESS_SPRING } from "./ease";

export interface ScrollProgressProps {
  position?: "top" | "bottom";
  height?: number;
  className?: string;
}

export function ScrollProgress({ position = "top", height = 2, className }: ScrollProgressProps) {
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll();
  const smoothProgress = useSpring(scrollYProgress, PROGRESS_SPRING);
  const scaleX = reduce ? scrollYProgress : smoothProgress;

  return (
    <motion.div
      aria-hidden="true"
      data-slot="scroll-progress"
      style={{ scaleX, height }}
      className={cn(
        "pointer-events-none fixed inset-x-0 z-40 origin-left bg-primary",
        position === "bottom" ? "bottom-0" : "top-0",
        className,
      )}
    />
  );
}
