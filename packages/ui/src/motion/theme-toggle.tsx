"use client";

import { MoonIcon, SunIcon } from "../icons";
import { useReducedMotion } from "motion/react";
import type * as React from "react";
import { flushSync } from "react-dom";
import { cn } from "../lib/utils";
import { buttonVariants } from "../ui/button";
import { ActionSwapIcon } from "./action-swap";

export type ThemeRevealOrigin =
  | "top-left"
  | "top-right"
  | "bottom-left"
  | "bottom-right"
  | "center"
  | "bottom-up";

export interface ThemeToggleProps extends Omit<React.ComponentProps<"button">, "children"> {
  isDark: boolean;
  onToggle: () => void;
  variant?: "circle-blur";
  start?: ThemeRevealOrigin;
  iconClassName?: string;
}

const ORIGIN_MAP: Record<ThemeRevealOrigin, string> = {
  "top-left": "0% 0%",
  "top-right": "100% 0%",
  "bottom-left": "0% 100%",
  "bottom-right": "100% 100%",
  center: "50% 50%",
  "bottom-up": "50% 100%",
};

let activeThemeTransition: ViewTransition | null = null;

export function ThemeToggle({
  isDark,
  onToggle,
  variant = "circle-blur",
  start = "top-right",
  iconClassName,
  className,
  onClick,
  ...buttonProps
}: ThemeToggleProps) {
  const reduce = useReducedMotion();

  const handleClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    onClick?.(event);
    if (event.defaultPrevented) return;

    if (reduce || !("startViewTransition" in document)) {
      onToggle();
      return;
    }

    const root = document.documentElement;
    root.style.setProperty("--beui-vt-origin", ORIGIN_MAP[start]);
    root.dataset.beuiVt = variant;

    const vt = document.startViewTransition(() => {
      flushSync(() => {
        onToggle();
      });
    });

    activeThemeTransition = vt;
    void Promise.resolve(vt.finished)
      .catch(() => {})
      .finally(() => {
        if (activeThemeTransition === vt) {
          activeThemeTransition = null;
          delete root.dataset.beuiVt;
          root.style.removeProperty("--beui-vt-origin");
        }
      });
  };

  return (
    <button
      aria-label={isDark ? "切换到浅色模式" : "切换到深色模式"}
      aria-pressed={isDark}
      data-slot="theme-toggle"
      type="button"
      {...buttonProps}
      className={cn(buttonVariants({ variant: "ghost", size: "icon-sm", className }))}
      onClick={handleClick}
    >
      <ActionSwapIcon value={isDark ? "dark" : "light"} animation="blur" className={iconClassName}>
        {isDark ? <SunIcon /> : <MoonIcon />}
      </ActionSwapIcon>
    </button>
  );
}
