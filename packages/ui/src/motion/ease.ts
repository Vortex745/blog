import type { SpringOptions, Transition } from "motion/react";

export const EASE_OUT = [0.23, 1, 0.32, 1] as const;

export const SPRING_PRESS = {
  type: "spring",
  stiffness: 500,
  damping: 32,
  mass: 0.8,
} as const satisfies Transition;

export const SPRING_SWAP = {
  type: "spring",
  stiffness: 420,
  damping: 30,
  mass: 0.8,
} as const satisfies Transition;

export const SPRING_LAYOUT = {
  type: "spring",
  stiffness: 420,
  damping: 34,
  mass: 0.9,
} as const satisfies Transition;

export const PROGRESS_SPRING = {
  stiffness: 120,
  damping: 24,
  restDelta: 0.001,
} as const satisfies SpringOptions;
