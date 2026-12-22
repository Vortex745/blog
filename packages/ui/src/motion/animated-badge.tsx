"use client";

import {
  AlertTriangleIcon,
  CheckIcon,
  CircleIcon,
  InfoIcon,
  LoaderCircleIcon,
  XIcon,
  type BlogIcon,
} from "../icons";
import {
  AnimatePresence,
  motion,
  useReducedMotion,
  type HTMLMotionProps,
  type Variants,
} from "motion/react";
import type { ReactNode } from "react";
import { cn } from "../lib/utils";
import { EASE_OUT, SPRING_LAYOUT, SPRING_SWAP } from "./ease";

export type AnimatedBadgeStatus = "neutral" | "info" | "success" | "warning" | "danger" | "loading";
export type AnimatedBadgeSize = "sm" | "md";

export interface AnimatedBadgeProps extends Omit<HTMLMotionProps<"span">, "children"> {
  status?: AnimatedBadgeStatus;
  size?: AnimatedBadgeSize;
  children?: ReactNode;
  icon?: ReactNode;
  showIcon?: boolean;
  contentKey?: string | number;
  trailing?: ReactNode;
}

const STATUS_CLASS: Record<AnimatedBadgeStatus, string> = {
  neutral: "border-border bg-secondary text-secondary-foreground",
  info: "border-info/25 bg-info/10 text-info-foreground dark:bg-info/16",
  success: "border-success/25 bg-success/10 text-success-foreground dark:bg-success/16",
  warning: "border-warning/25 bg-warning/10 text-warning-foreground dark:bg-warning/16",
  danger:
    "border-destructive/25 bg-destructive/10 text-destructive-foreground dark:bg-destructive/16",
  loading: "border-info/25 bg-info/10 text-info-foreground dark:bg-info/16",
};

const SIZE_CLASS: Record<AnimatedBadgeSize, string> = {
  sm: "h-6 gap-1.5 px-2 text-xs",
  md: "h-7 gap-1.5 px-2.5 text-xs",
};

const ICON_CLASS: Record<AnimatedBadgeSize, string> = {
  sm: "size-3",
  md: "size-3.5",
};

const STATUS_ICONS: Record<AnimatedBadgeStatus, BlogIcon> = {
  neutral: CircleIcon,
  info: InfoIcon,
  success: CheckIcon,
  warning: AlertTriangleIcon,
  danger: XIcon,
  loading: LoaderCircleIcon,
};

const ROLL_EXIT_TRANSITION = { duration: 0.14, ease: EASE_OUT } as const;
const ROLL_BLUR = "blur(3px)";

const ICON_ROLL_VARIANTS: Variants = {
  initial: { opacity: 0, y: 10, filter: ROLL_BLUR },
  animate: { opacity: 1, y: 0, filter: "blur(0px)", transition: SPRING_SWAP },
  exit: { opacity: 0, y: -10, filter: ROLL_BLUR, transition: ROLL_EXIT_TRANSITION },
};

const TEXT_ROLL_VARIANTS: Variants = {
  initial: { opacity: 0, y: "85%", filter: ROLL_BLUR },
  animate: { opacity: 1, y: "0%", filter: "blur(0px)", transition: SPRING_SWAP },
  exit: { opacity: 0, y: "-85%", filter: ROLL_BLUR, transition: ROLL_EXIT_TRANSITION },
};

const REST = { opacity: 1, y: 0, filter: "blur(0px)" } as const;
const REST_EXIT = { opacity: 0, transition: { duration: 0 } } as const;

/**
 * Status badge with spring icon/label morphing adapted from beui.dev/components/motion/animated-badge.
 */
export function AnimatedBadge({
  status = "neutral",
  size = "sm",
  children,
  icon,
  showIcon = true,
  contentKey,
  trailing,
  className,
  ...props
}: AnimatedBadgeProps) {
  const reduce = useReducedMotion() ?? false;
  const Icon = STATUS_ICONS[status];
  const resolvedKey = contentKey ?? `${status}-${typeof children === "string" ? children : ""}`;

  return (
    <motion.span
      layout={reduce ? false : "size"}
      transition={reduce ? { duration: 0 } : SPRING_LAYOUT}
      data-slot="animated-badge"
      data-status={status}
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden whitespace-nowrap rounded-full border font-medium transition-colors duration-200",
        STATUS_CLASS[status],
        SIZE_CLASS[size],
        className,
      )}
      {...props}
    >
      {showIcon && (
        <span
          aria-hidden="true"
          className="relative inline-flex shrink-0 items-center justify-center"
        >
          <AnimatePresence initial={false} mode="popLayout">
            <motion.span
              key={icon ? `custom-${resolvedKey}` : status}
              variants={reduce ? undefined : ICON_ROLL_VARIANTS}
              initial={reduce ? { opacity: 0 } : "initial"}
              animate={reduce ? REST : "animate"}
              exit={reduce ? REST_EXIT : "exit"}
              className="inline-flex items-center justify-center"
            >
              {icon ?? (
                <Icon
                  className={cn(
                    ICON_CLASS[size],
                    status === "loading" && "motion-safe:animate-spin",
                    status === "neutral" && "size-2 fill-current opacity-70",
                  )}
                />
              )}
            </motion.span>
          </AnimatePresence>
        </span>
      )}

      {children !== undefined && children !== null && (
        <span className="relative inline-flex min-w-0 items-center overflow-hidden">
          <AnimatePresence initial={false} mode="popLayout">
            <motion.span
              key={resolvedKey}
              variants={reduce ? undefined : TEXT_ROLL_VARIANTS}
              initial={reduce ? { opacity: 0 } : "initial"}
              animate={reduce ? REST : "animate"}
              exit={reduce ? REST_EXIT : "exit"}
              className="block max-w-full truncate leading-tight"
            >
              {children}
            </motion.span>
          </AnimatePresence>
        </span>
      )}

      {trailing}
    </motion.span>
  );
}
