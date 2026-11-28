"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useState } from "react";
import { cn } from "../lib/utils";
import { EASE_OUT } from "./ease";

export type DigitSwapDirection = "up" | "down";

export interface DigitSwapProps {
  /** Numeric or formatted value rendered in fixed character slots. */
  value: string | number;
  /** Replays glyphs even when characters match across updates. */
  animationKey?: string | number;
  /** Direction the next glyph enters from. */
  direction?: DigitSwapDirection;
  /** Per-glyph transition duration in seconds. */
  duration?: number;
  /** Delay in seconds between neighboring glyphs. */
  stagger?: number;
  /** Number of trailing characters styled with `suffixClassName`. */
  suffixLength?: number;
  className?: string;
  glyphClassName?: string;
  suffixClassName?: string;
}

type GlyphMotionContext = {
  direction: DigitSwapDirection;
  reduceMotion: boolean;
};

const GLYPH_VARIANTS = {
  enter: ({ direction, reduceMotion }: GlyphMotionContext) => ({
    opacity: 0,
    transform: reduceMotion ? "none" : `translateY(${direction === "up" ? "45%" : "-45%"})`,
  }),
  visible: {
    opacity: 1,
    transform: "translateY(0%)",
  },
  exit: ({ direction, reduceMotion }: GlyphMotionContext) => ({
    opacity: 0,
    transform: reduceMotion ? "none" : `translateY(${direction === "up" ? "-45%" : "45%"})`,
  }),
};

/**
 * Fixed-slot rolling digits adapted from beui.dev/components/motion/number.
 * Clips per slot with `clip-path` so text baseline stays aligned with neighbors.
 */
export function DigitSwap({
  value,
  animationKey,
  direction = "up",
  duration = 0.18,
  stagger = 0.008,
  suffixLength = 0,
  className,
  glyphClassName,
  suffixClassName,
}: DigitSwapProps) {
  const reduceMotion = useReducedMotion() ?? false;
  const text = String(value);
  const suffixStart = Math.max(0, text.length - Math.max(0, suffixLength));
  const motionContext: GlyphMotionContext = { direction, reduceMotion };
  const glyphs = Array.from(text, (character, position) => ({
    character,
    id: `glyph-${text.length - 1 - position}`,
    position,
  }));

  return (
    <span
      data-slot="digit-swap"
      data-direction={direction}
      className={cn("inline-flex items-baseline whitespace-nowrap tabular-nums", className)}
    >
      <span className="sr-only">{text}</span>
      <span aria-hidden="true" className="inline-flex items-baseline">
        {glyphs.map(({ character, id, position }) => {
          if (character === " ") {
            return <span key={id} className="inline-block w-[0.55ch]" />;
          }

          const glyphKey =
            animationKey === undefined
              ? `${id}-${character}`
              : `${id}-${character}-${animationKey}`;
          const isSuffix = position >= suffixStart;

          return (
            <span
              key={id}
              data-slot="digit-swap-glyph"
              className={cn(
                "relative inline-block h-[1.15em] shrink-0 leading-[1.15em] [clip-path:inset(0)]",
                /\d/.test(character) && "w-[1ch] text-center",
              )}
            >
              <span className="invisible">{character}</span>
              <AnimatePresence initial={false} custom={motionContext}>
                <motion.span
                  key={glyphKey}
                  custom={motionContext}
                  variants={GLYPH_VARIANTS}
                  initial="enter"
                  animate="visible"
                  exit="exit"
                  transition={{
                    duration: reduceMotion ? 0.1 : duration,
                    delay: reduceMotion ? 0 : position * stagger,
                    ease: EASE_OUT,
                  }}
                  className={cn(
                    "absolute inset-0 inline-flex items-baseline justify-center",
                    glyphClassName,
                    isSuffix && suffixClassName,
                  )}
                >
                  {character}
                </motion.span>
              </AnimatePresence>
            </span>
          );
        })}
      </span>
    </span>
  );
}

export interface RollingNumberProps extends Omit<DigitSwapProps, "value" | "direction"> {
  value: number;
  format?: (value: number) => string;
}

const DEFAULT_NUMBER_FORMAT = (value: number) => value.toLocaleString("zh-CN");

/**
 * Convenience wrapper over DigitSwap that infers roll direction ("up" / "down")
 * during render with zero effects.
 */
export function RollingNumber({
  value,
  format = DEFAULT_NUMBER_FORMAT,
  ...props
}: RollingNumberProps) {
  const [previous, setPrevious] = useState(value);
  const [direction, setDirection] = useState<DigitSwapDirection>("up");

  if (value !== previous) {
    setPrevious(value);
    setDirection(value >= previous ? "up" : "down");
  }

  return <DigitSwap value={format(value)} direction={direction} {...props} />;
}
