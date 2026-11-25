"use client";

import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { ArrowRightIcon } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import type * as React from "react";
import { useState } from "react";
import { useHoverCapable } from "../hooks/use-media-query";
import { cn } from "../lib/utils";
import { EASE_OUT, SPRING_PRESS } from "./ease";

export interface PrimaryHeroCtaProps extends useRender.ComponentProps<"button"> {
  icon?: React.ReactNode;
}

export function PrimaryHeroCta({
  className,
  render,
  children,
  icon,
  disabled,
  onMouseEnter,
  onMouseLeave,
  ...props
}: PrimaryHeroCtaProps): React.ReactElement {
  const hoverCapable = useHoverCapable();
  const reduce = useReducedMotion();
  const [hovered, setHovered] = useState(false);

  const isDisabled = Boolean(disabled);
  const isExpanded = hoverCapable && hovered && !isDisabled && !reduce;

  const defaultProps = {
    type: render ? undefined : ("button" as const),
    disabled: isDisabled ? true : undefined,
    "data-slot": "primary-hero-cta",
    "data-expanded": isExpanded ? "" : undefined,
    className: cn(
      "group relative inline-flex h-10 shrink-0 cursor-pointer items-center justify-between gap-2.5 overflow-hidden whitespace-nowrap rounded-lg border border-primary bg-primary pr-1 pl-4 font-medium text-base text-primary-foreground outline-none transition-[transform,background-color] duration-160 ease-(--ease-out) active:scale-[0.98] motion-reduce:active:scale-100 motion-reduce:hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-64 sm:h-9 sm:pl-3.5 sm:text-sm",
      className,
    ),
    onMouseEnter: (event: React.MouseEvent<HTMLButtonElement>) => {
      onMouseEnter?.(event);
      if (hoverCapable && !isDisabled) {
        setHovered(true);
      }
    },
    onMouseLeave: (event: React.MouseEvent<HTMLButtonElement>) => {
      onMouseLeave?.(event);
      setHovered(false);
    },
    children: (
      <>
        <motion.span
          aria-hidden="true"
          initial={false}
          animate={{ width: isExpanded ? "calc(100% - 0.5rem)" : "1.75rem" }}
          transition={reduce ? { duration: 0 } : { duration: 0.24, ease: EASE_OUT }}
          className="pointer-events-none absolute inset-y-1.5 right-1 z-0 rounded-md bg-primary-foreground sm:inset-y-1"
        />
        <span
          className={cn(
            "relative z-10 inline-flex items-center gap-2 transition-colors duration-200",
            isExpanded ? "text-primary" : "text-primary-foreground",
          )}
        >
          {children}
        </span>
        <span
          aria-hidden="true"
          className="relative z-10 inline-flex size-7 shrink-0 items-center justify-center rounded-md text-primary"
        >
          <motion.span
            initial={false}
            animate={isExpanded ? { x: 2 } : { x: 0 }}
            transition={reduce ? { duration: 0 } : SPRING_PRESS}
            className="inline-flex items-center justify-center"
          >
            {icon ?? <ArrowRightIcon className="size-4 sm:size-3.5" />}
          </motion.span>
        </span>
      </>
    ),
  };

  return useRender({
    defaultTagName: "button",
    props: mergeProps<"button">(defaultProps, props),
    render,
  });
}
