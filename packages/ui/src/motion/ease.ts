import type { SpringOptions, Transition } from "motion/react";

export const EASE_IN = [0.4, 0, 1, 1] as const;
export const EASE_OUT = [0.23, 1, 0.32, 1] as const;
export const EASE_IN_OUT = [0.77, 0, 0.175, 1] as const;
export const EASE_DRAWER = [0.32, 0.72, 0, 1] as const;
export const EASE_STACK_CSS = "cubic-bezier(0.4, 0, 0.1, 1)" as const;

export const EASE_PANEL_OPEN = [0.34, 1.16, 0.64, 1] as const;
export const EASE_PANEL_CLOSE = [0.22, 1, 0.36, 1] as const;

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

export const SPRING_PANEL = {
  type: "spring",
  stiffness: 420,
  damping: 40,
  mass: 0.5,
} as const satisfies Transition;

export const SPRING_TAB = {
  type: "spring",
  stiffness: 245,
  damping: 36,
  mass: 1.2,
} as const satisfies Transition;

export const SPRING_MESSAGE = {
  type: "spring",
  stiffness: 480,
  damping: 32,
  mass: 0.62,
} as const satisfies Transition;

export const SPRING_BOUNCE = {
  type: "spring",
  stiffness: 280,
  damping: 18,
  mass: 0.3,
} as const satisfies Transition;

export const SPRING_DOCK = {
  type: "spring",
  stiffness: 420,
  damping: 36,
  mass: 0.7,
} as const satisfies Transition;

export const SPRING_SIDEBAR = {
  type: "spring",
  stiffness: 380,
  damping: 35,
  mass: 0.75,
} as const satisfies Transition;

export const PROGRESS_SPRING = {
  stiffness: 120,
  damping: 24,
  restDelta: 0.001,
} as const satisfies SpringOptions;
