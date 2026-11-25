"use client";

import { MoonIcon, SunIcon } from "lucide-react";
import { useReducedMotion } from "motion/react";
import type * as React from "react";
import { flushSync } from "react-dom";
import { cn } from "../lib/utils";
import { buttonVariants } from "../ui/button";
import { ActionSwapIcon } from "./action-swap";

export type ThemeRevealVariant = "rectangle" | "circle" | "circle-blur" | "blinds";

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
  variant?: ThemeRevealVariant;
  start?: ThemeRevealOrigin;
  iconClassName?: string;
}

type RevealPreset = {
  dataAttr: ThemeRevealVariant;
  varName?: string;
  originMap?: Record<ThemeRevealOrigin, string>;
};

const CIRCLE_ORIGIN_MAP: Record<ThemeRevealOrigin, string> = {
  "top-left": "0% 0%",
  "top-right": "100% 0%",
  "bottom-left": "0% 100%",
  "bottom-right": "100% 100%",
  center: "50% 50%",
  "bottom-up": "50% 100%",
};

const REVEAL_PRESETS: Record<ThemeRevealVariant, RevealPreset> = {
  circle: {
    dataAttr: "circle",
    varName: "--beui-vt-origin",
    originMap: CIRCLE_ORIGIN_MAP,
  },
  "circle-blur": {
    dataAttr: "circle-blur",
    varName: "--beui-vt-origin",
    originMap: CIRCLE_ORIGIN_MAP,
  },
  rectangle: {
    dataAttr: "rectangle",
    varName: "--beui-vt-clip-from",
    originMap: {
      "top-left": "inset(0 100% 100% 0)",
      "top-right": "inset(0 0 100% 100%)",
      "bottom-left": "inset(100% 100% 0 0)",
      "bottom-right": "inset(100% 0 0 100%)",
      center: "inset(50% 50% 50% 50%)",
      "bottom-up": "inset(100% 0 0 0)",
    },
  },
  blinds: {
    dataAttr: "blinds",
  },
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

    const preset = REVEAL_PRESETS[variant];
    const root = document.documentElement;
    if (preset.varName && preset.originMap) {
      root.style.setProperty(preset.varName, preset.originMap[start]);
    }
    root.dataset.beuiVt = preset.dataAttr;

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
          if (preset.varName) {
            root.style.removeProperty(preset.varName);
          }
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
