"use client";

import { arc, useAnimate, useReducedMotion } from "motion/react";
import { type ReactNode, useCallback, useRef, useState } from "react";
import { cn } from "../lib/utils";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { SPRING_BOUNCE } from "./ease";

export interface BounceSidebarItem {
  id: string;
  label: ReactNode;
  href?: string;
  icon?: ReactNode;
  disabled?: boolean;
  tooltip?: string;
}

export interface BounceSidebarItemLinkProps {
  className: string;
  "aria-current": "page" | undefined;
  "aria-disabled": true | undefined;
  "data-active": "true" | undefined;
  "data-sidebar": "menu-button";
  "data-slot": "sidebar-menu-button";
  tabIndex: number | undefined;
  onClick: () => void;
  children: ReactNode;
}

export interface BounceSidebarProps {
  items: readonly BounceSidebarItem[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  collapsed?: boolean;
  renderItemLink?: (item: BounceSidebarItem, linkProps: BounceSidebarItemLinkProps) => ReactNode;
  ariaLabel?: string;
  className?: string;
  listClassName?: string;
  itemClassName?: string;
  indicatorClassName?: string;
}

const DOT_SIZE = 6;
const ARC_MAX_STRENGTH = 0.26;
const ARC_MAX_BULGE = 28;

/**
 * Vertical sidebar navigation with an arc-bouncing active dot adapted from
 * beui.dev/components/motion/bounce-sidebar (React 19 ref callbacks, zero useEffect).
 */
export function BounceSidebar({
  items,
  value,
  defaultValue,
  onValueChange,
  collapsed = false,
  renderItemLink,
  ariaLabel = "后台导航",
  className,
  listClassName,
  itemClassName,
  indicatorClassName,
}: BounceSidebarProps) {
  const reduce = useReducedMotion() ?? false;
  const [internalValue, setInternalValue] = useState(defaultValue ?? items[0]?.id ?? "");
  const requestedValue = value ?? internalValue;
  const selectedValue = items.some((item) => item.id === requestedValue) ? requestedValue : "";
  const selectedIndex = items.findIndex((item) => item.id === selectedValue);

  const itemRefs = useRef(new Map<string, HTMLLIElement>());
  const previousIndexRef = useRef(-1);
  const hasPositionRef = useRef(false);
  const dotYRef = useRef(0);
  const [dot, animateDot] = useAnimate<HTMLSpanElement>();

  const placeDot = useCallback(
    (destinationY: number) => {
      if (!dot.current) return;
      animateDot(dot.current, { x: 0, y: destinationY }, { duration: 0 });
      dotYRef.current = destinationY;
      hasPositionRef.current = true;
    },
    [animateDot, dot],
  );

  const snapIndicator = useCallback(() => {
    if (collapsed || !selectedValue) return;
    const selectedItem = itemRefs.current.get(selectedValue);
    if (!selectedItem) return;
    placeDot(selectedItem.offsetTop + (selectedItem.offsetHeight - DOT_SIZE) / 2);
  }, [collapsed, placeDot, selectedValue]);

  const positionIndicator = useCallback(
    (shouldAnimate: boolean) => {
      if (collapsed || !selectedValue) {
        hasPositionRef.current = false;
        previousIndexRef.current = -1;
        return;
      }

      const selectedItem = itemRefs.current.get(selectedValue);
      if (!selectedItem) return;

      const destinationY = selectedItem.offsetTop + (selectedItem.offsetHeight - DOT_SIZE) / 2;

      if (!hasPositionRef.current || reduce || !shouldAnimate || !dot.current) {
        placeDot(destinationY);
        previousIndexRef.current = selectedIndex;
        return;
      }

      const distance = destinationY - dotYRef.current;
      const travel = Math.abs(distance);
      if (travel < 1) {
        placeDot(destinationY);
        previousIndexRef.current = selectedIndex;
        return;
      }

      const longJumpProgress = Math.min(1, Math.max(0, (travel - 48) / 120));
      dotYRef.current = destinationY;

      animateDot(
        dot.current,
        { x: 0, y: destinationY },
        {
          ...SPRING_BOUNCE,
          stiffness: SPRING_BOUNCE.stiffness - 60 * longJumpProgress,
          damping: SPRING_BOUNCE.damping + longJumpProgress,
          mass: SPRING_BOUNCE.mass + 0.15 * longJumpProgress,
          path: arc({
            strength: Math.min(ARC_MAX_STRENGTH, ARC_MAX_BULGE / travel),
            direction: distance > 0 ? "ccw" : "cw",
          }),
        },
      );

      previousIndexRef.current = selectedIndex;
    },
    [animateDot, collapsed, dot, placeDot, reduce, selectedIndex, selectedValue],
  );

  const attachListRef = useCallback(
    (list: HTMLUListElement | null) => {
      if (!list) return;

      if (collapsed) {
        hasPositionRef.current = false;
        previousIndexRef.current = -1;
        return;
      }

      const shouldAnimate = hasPositionRef.current && previousIndexRef.current !== selectedIndex;
      positionIndicator(shouldAnimate);

      if (typeof ResizeObserver === "undefined") return;
      const observer = new ResizeObserver(snapIndicator);
      observer.observe(list);
      return () => observer.disconnect();
    },
    [collapsed, positionIndicator, selectedIndex, snapIndicator],
  );

  const selectItem = (id: string) => {
    if (value === undefined) setInternalValue(id);
    onValueChange?.(id);
  };

  return (
    <nav aria-label={ariaLabel} className={cn("relative", className)}>
      <ul
        ref={attachListRef}
        data-sidebar="menu"
        data-slot="sidebar-menu"
        className={cn(
          "relative flex w-full min-w-0 list-none flex-col gap-1",
          collapsed ? "items-center pl-0" : "pl-6",
          listClassName,
        )}
      >
        {!collapsed && selectedIndex >= 0 ? (
          <li
            aria-hidden="true"
            role="presentation"
            className="pointer-events-none absolute inset-0"
          >
            <span
              ref={dot}
              data-slot="bounce-sidebar-dot"
              className={cn(
                "absolute top-0 left-2.5 h-1.5 w-1.5 rounded-full bg-primary",
                indicatorClassName,
              )}
            />
          </li>
        ) : null}

        {items.map((item) => {
          const active = item.id === selectedValue;
          const content = collapsed ? (
            <span aria-hidden="true" className="inline-flex shrink-0 items-center justify-center">
              {item.icon}
            </span>
          ) : (
            <>
              {item.icon ? (
                <span
                  aria-hidden="true"
                  className="inline-flex shrink-0 items-center justify-center"
                >
                  {item.icon}
                </span>
              ) : null}
              <span className="truncate">{item.label}</span>
            </>
          );

          const sharedClass = cn(
            "flex items-center gap-2 rounded-lg text-sm outline-none transition-colors",
            "focus-visible:ring-2 focus-visible:ring-sidebar-ring",
            collapsed ? "size-8 justify-center p-2" : "min-h-8 w-full px-2.5 py-1.5 text-left",
            active
              ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
              : "font-normal text-sidebar-foreground hover:bg-sidebar-accent/70 hover:text-sidebar-accent-foreground",
            item.disabled ? "cursor-not-allowed opacity-40" : "cursor-pointer",
            "[&>svg:not([class*='size-'])]:size-4 [&>svg]:shrink-0",
            itemClassName,
          );

          const linkProps: BounceSidebarItemLinkProps = {
            className: sharedClass,
            "aria-current": active ? "page" : undefined,
            "aria-disabled": item.disabled || undefined,
            "data-active": active ? "true" : undefined,
            "data-sidebar": "menu-button",
            "data-slot": "sidebar-menu-button",
            tabIndex: item.disabled ? -1 : undefined,
            onClick: () => selectItem(item.id),
            children: content,
          };

          const control = item.href ? (
            renderItemLink ? (
              renderItemLink(item, linkProps)
            ) : (
              <a
                href={item.href}
                aria-current={linkProps["aria-current"]}
                aria-disabled={linkProps["aria-disabled"]}
                data-active={linkProps["data-active"]}
                data-sidebar={linkProps["data-sidebar"]}
                data-slot={linkProps["data-slot"]}
                tabIndex={linkProps.tabIndex}
                onClick={(event) => {
                  if (item.disabled) {
                    event.preventDefault();
                    return;
                  }
                  linkProps.onClick();
                }}
                className={sharedClass}
              >
                {content}
              </a>
            )
          ) : (
            <button
              type="button"
              disabled={item.disabled}
              aria-current={linkProps["aria-current"]}
              data-active={linkProps["data-active"]}
              data-sidebar={linkProps["data-sidebar"]}
              data-slot={linkProps["data-slot"]}
              onClick={linkProps.onClick}
              className={sharedClass}
            >
              {content}
            </button>
          );

          const tooltipText =
            item.tooltip ?? (typeof item.label === "string" ? item.label : undefined);

          return (
            <li
              key={item.id}
              ref={(node) => {
                if (node) itemRefs.current.set(item.id, node);
                else itemRefs.current.delete(item.id);
              }}
              data-sidebar="menu-item"
              data-slot="sidebar-menu-item"
              className="relative"
            >
              {collapsed && tooltipText ? (
                <Tooltip>
                  <TooltipTrigger render={control as React.ReactElement<Record<string, unknown>>} />
                  <TooltipPopup align="center" side="right">
                    {tooltipText}
                  </TooltipPopup>
                </Tooltip>
              ) : (
                control
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
