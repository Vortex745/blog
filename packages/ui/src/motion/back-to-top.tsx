"use client";

import {
  AnimatePresence,
  type HTMLMotionProps,
  motion,
  type Transition,
  useAnimate,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
} from "motion/react";
import { useRef, useState, useSyncExternalStore } from "react";
import { ArrowUpIcon } from "../icons";
import { cn } from "../lib/utils";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { EASE_IN, EASE_OUT, SPRING_PRESS } from "./ease";

export interface BackToTopProps extends Omit<
  HTMLMotionProps<"button">,
  "children" | "ref" | "style"
> {
  threshold?: number;
  label?: string;
}

const RISE = 14;
const POP_SPRING = { type: "spring", stiffness: 420, damping: 15, mass: 0.7 } as const;
const FADE = { duration: 0.18, ease: EASE_OUT } as const;
const EXIT = { duration: 0.15, ease: EASE_OUT } as const;
const LAUNCH = { duration: 0.16, ease: EASE_IN } as const;
const LAUNCH_HEIGHT = -22;
const REFILL_FROM = 14;
const REFILL = { type: "spring", stiffness: 520, damping: 14, mass: 0.6 } as const;
const HOP: Transition = { duration: 0.36, ease: EASE_OUT, times: [0, 0.4, 1] };
const DONE_AT = 0.995;
const RADIUS = 19;

function subscribeWindowScroll(onStoreChange: () => void) {
  window.addEventListener("scroll", onStoreChange, { passive: true });
  window.addEventListener("resize", onStoreChange, { passive: true });
  return () => {
    window.removeEventListener("scroll", onStoreChange);
    window.removeEventListener("resize", onStoreChange);
  };
}

/**
 * Round back-to-top button with a scroll-linked progress ring adapted from
 * beui.dev/micro-interactions/back-to-top without useEffect.
 */
export function BackToTop({
  threshold = 240,
  label = "回到顶部",
  className,
  onClick,
  ...rest
}: BackToTopProps) {
  const visible = useSyncExternalStore(
    subscribeWindowScroll,
    () => window.scrollY > threshold,
    () => false,
  );
  const { scrollYProgress } = useScroll();
  const reduce = useReducedMotion() ?? false;
  const [arrow, animate] = useAnimate<HTMLSpanElement>();
  const [done, setDone] = useState(false);
  const wasDoneRef = useRef(false);

  useMotionValueEvent(scrollYProgress, "change", (value) => {
    const nextDone = value >= DONE_AT;
    if (nextDone !== wasDoneRef.current) {
      wasDoneRef.current = nextDone;
      setDone(nextDone);
      if (nextDone && !reduce && arrow.current) {
        void animate(arrow.current, { y: [0, -4, 0] }, HOP);
      }
    }
  });

  const launch = async () => {
    const el = arrow.current;
    if (!el) return;
    await animate(el, { y: LAUNCH_HEIGHT, opacity: 0 }, LAUNCH);
    await animate(el, { y: REFILL_FROM }, { duration: 0 });
    void animate(el, { opacity: 1 }, FADE);
    await animate(el, { y: 0 }, REFILL);
  };

  return (
    <AnimatePresence initial={false}>
      {visible ? (
        <Tooltip key="back-to-top">
          <TooltipTrigger
            render={
              <motion.button
                type="button"
                id="back-to-top"
                data-slot="back-to-top"
                aria-label={label}
                initial={{ opacity: 0, y: reduce ? 0 : RISE }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: reduce ? 0 : RISE, transition: EXIT }}
                whileTap={reduce ? undefined : { scale: 0.92 }}
                transition={{ y: POP_SPRING, opacity: FADE, scale: SPRING_PRESS }}
                onClick={(event) => {
                  onClick?.(event);
                  if (event.defaultPrevented) return;
                  if (!reduce) void launch();
                  window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
                }}
                className={cn(
                  "fixed right-3.5 z-30 inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full bg-card text-muted-foreground shadow-[0_8px_24px_-8px_rgb(0_0_0/0.16)] transition-colors duration-200 hover:text-foreground",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background lg:right-6",
                  className,
                )}
                {...rest}
              >
                <svg
                  viewBox="0 0 40 40"
                  fill="none"
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 size-full -rotate-90"
                >
                  <circle cx="20" cy="20" r={RADIUS} strokeWidth={2} className="stroke-border" />
                  <motion.circle
                    cx="20"
                    cy="20"
                    r={RADIUS}
                    strokeWidth={2}
                    strokeLinecap="round"
                    className="stroke-primary"
                    style={{ pathLength: scrollYProgress }}
                  />
                </svg>
                <span className="pointer-events-none absolute inset-[3px] flex items-center justify-center overflow-hidden rounded-full">
                  <span
                    ref={arrow}
                    className={cn(
                      "relative inline-flex transition-colors duration-200",
                      done && "text-primary",
                    )}
                  >
                    <ArrowUpIcon className="size-4" aria-hidden="true" />
                  </span>
                </span>
              </motion.button>
            }
          />
          <TooltipPopup side="left">{label}</TooltipPopup>
        </Tooltip>
      ) : null}
    </AnimatePresence>
  );
}
