"use client";

import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import {
  AnimatePresence,
  type HTMLMotionProps,
  LayoutGroup,
  motion,
  useReducedMotion,
} from "motion/react";
import {
  type ComponentProps,
  type CSSProperties,
  createContext,
  type ReactElement,
  type ReactNode,
  useCallback,
  useContext,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { useHoverCapable, useMediaQuery } from "../hooks/use-media-query";
import { PanelLeftIcon } from "../icons";
import { cn } from "../lib/utils";
import { Button } from "../ui/button";
import { Separator } from "../ui/separator";
import { Sheet, SheetDescription, SheetHeader, SheetPopup, SheetTitle } from "../ui/sheet";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { EASE_OUT, SPRING_LAYOUT, SPRING_SIDEBAR } from "./ease";

const SIDEBAR_WIDTH = "15.5rem";
const SIDEBAR_WIDTH_ICON = "3.75rem";
const SIDEBAR_WIDTH_MOBILE = "18rem";
const EDITABLE_SELECTOR = 'input, textarea, select, [contenteditable="true"], [contenteditable=""]';

const LABEL_ENTER = { duration: 0.18, delay: 0.06, ease: EASE_OUT } as const;
const LABEL_EXIT = { duration: 0.11, ease: EASE_OUT } as const;
const REDUCED_FADE = { duration: 0.12, ease: EASE_OUT } as const;

export type AnimatedSidebarState = "expanded" | "collapsed";

interface AnimatedSidebarContextValue {
  isMobile: boolean;
  activeLayoutId: string;
  open: boolean;
  openMobile: boolean;
  reduce: boolean;
  setOpen: (open: boolean) => void;
  setOpenMobile: (open: boolean) => void;
  state: AnimatedSidebarState;
  toggleSidebar: () => void;
}

interface AnimatedSidebarMenuContextValue {
  hoveredId: string | null;
  setHoverTarget: (id: string | null, fromPointer: boolean) => void;
  hoverLayoutId: string;
  canHover: boolean;
  reduce: boolean;
}

const AnimatedSidebarContext = createContext<AnimatedSidebarContextValue | null>(null);
const AnimatedSidebarCollapsedContext = createContext(false);
const AnimatedSidebarMenuContext = createContext<AnimatedSidebarMenuContextValue | null>(null);

export function useAnimatedSidebar(): AnimatedSidebarContextValue {
  const ctx = useContext(AnimatedSidebarContext);
  if (!ctx) {
    throw new Error("useAnimatedSidebar must be used inside AnimatedSidebarProvider.");
  }
  return ctx;
}

export interface AnimatedSidebarProviderProps extends ComponentProps<"div"> {
  defaultOpen?: boolean;
}

export function AnimatedSidebarProvider({
  children,
  defaultOpen = true,
  className,
  style,
  ...props
}: AnimatedSidebarProviderProps) {
  const isMobile = useMediaQuery({ max: 768 });
  const reduce = useReducedMotion() ?? false;
  const generatedId = useId();
  const [open, setOpen] = useState(defaultOpen);
  const [openMobile, setOpenMobile] = useState(false);

  const toggleSidebar = useCallback(() => {
    if (isMobile) setOpenMobile((prev) => !prev);
    else setOpen((prev) => !prev);
  }, [isMobile]);

  const attachShortcutRef = useCallback(
    (node: HTMLDivElement | null) => {
      if (!node || typeof window === "undefined") return;
      const onKeyDown = (event: KeyboardEvent) => {
        if (
          event.defaultPrevented ||
          event.altKey ||
          event.shiftKey ||
          event.key.toLowerCase() !== "b" ||
          !(event.metaKey || event.ctrlKey)
        ) {
          return;
        }
        if (event.target instanceof Element && event.target.closest(EDITABLE_SELECTOR)) {
          return;
        }
        event.preventDefault();
        toggleSidebar();
      };
      window.addEventListener("keydown", onKeyDown);
      return () => window.removeEventListener("keydown", onKeyDown);
    },
    [toggleSidebar],
  );

  const state: AnimatedSidebarState = open ? "expanded" : "collapsed";

  const contextValue = useMemo<AnimatedSidebarContextValue>(
    () => ({
      isMobile,
      activeLayoutId: `animated-sidebar-active-${generatedId}`,
      open,
      openMobile,
      reduce,
      setOpen,
      setOpenMobile,
      state,
      toggleSidebar,
    }),
    [generatedId, isMobile, open, openMobile, reduce, state, toggleSidebar],
  );

  return (
    <AnimatedSidebarContext.Provider value={contextValue}>
      <div
        ref={attachShortcutRef}
        data-slot="sidebar-wrapper"
        data-state={state}
        style={
          {
            "--sidebar-width": SIDEBAR_WIDTH,
            "--sidebar-width-icon": SIDEBAR_WIDTH_ICON,
            "--sidebar-width-mobile": SIDEBAR_WIDTH_MOBILE,
            ...style,
          } as CSSProperties
        }
        className={cn("group/sidebar-wrapper flex min-h-svh w-full min-w-0", className)}
        {...props}
      >
        {children}
      </div>
    </AnimatedSidebarContext.Provider>
  );
}

export interface AnimatedSidebarProps extends Omit<HTMLMotionProps<"aside">, "children"> {
  collapsible?: "icon" | "none";
  ariaLabel?: string;
  panelClassName?: string;
  children?: ReactNode;
}

export function AnimatedSidebar({
  collapsible = "icon",
  ariaLabel = "后台导航",
  panelClassName,
  className,
  children,
  ...props
}: AnimatedSidebarProps) {
  const context = useAnimatedSidebar();
  const collapsed = collapsible !== "none" && !context.open;

  if (context.isMobile) {
    return (
      <Sheet open={context.openMobile} onOpenChange={context.setOpenMobile}>
        <SheetPopup
          side="left"
          data-mobile="true"
          data-sidebar="sidebar"
          data-slot="sidebar"
          className="w-(--sidebar-width) bg-sidebar p-0 text-sidebar-foreground [&>button]:hidden"
          style={{ "--sidebar-width": SIDEBAR_WIDTH_MOBILE } as CSSProperties}
        >
          <SheetHeader className="sr-only">
            <SheetTitle>{ariaLabel}</SheetTitle>
            <SheetDescription>管理后台移动端导航菜单。</SheetDescription>
          </SheetHeader>
          <AnimatedSidebarCollapsedContext.Provider value={false}>
            <div className="flex h-full w-full flex-col">{children}</div>
          </AnimatedSidebarCollapsedContext.Provider>
        </SheetPopup>
      </Sheet>
    );
  }

  return (
    <motion.aside
      initial={false}
      aria-label={ariaLabel}
      data-slot="sidebar"
      data-sidebar="sidebar"
      data-state={collapsed ? "collapsed" : "expanded"}
      data-collapsible={collapsed ? collapsible : ""}
      data-side="left"
      animate={{ width: collapsed ? "var(--sidebar-width-icon)" : "var(--sidebar-width)" }}
      transition={context.reduce ? { duration: 0 } : SPRING_SIDEBAR}
      className={cn(
        "group peer relative hidden shrink-0 text-sidebar-foreground md:block",
        className,
      )}
      {...props}
    >
      <div
        data-slot="sidebar-container"
        className={cn(
          "sticky top-0 flex h-svh w-full flex-col overflow-hidden border-r border-sidebar-border bg-sidebar",
          panelClassName,
        )}
      >
        <AnimatedSidebarCollapsedContext.Provider value={collapsed}>
          {children}
        </AnimatedSidebarCollapsedContext.Provider>
      </div>
    </motion.aside>
  );
}

export function AnimatedSidebarTrigger({
  className,
  onClick,
  ...props
}: ComponentProps<typeof Button>) {
  const { toggleSidebar, open, openMobile, isMobile } = useAnimatedSidebar();
  const expanded = isMobile ? openMobile : open;

  return (
    <Button
      variant="ghost"
      size="icon"
      aria-expanded={expanded}
      data-sidebar="trigger"
      data-slot="sidebar-trigger"
      data-state={expanded ? "expanded" : "collapsed"}
      className={cn("size-7", className)}
      onClick={(event) => {
        onClick?.(event);
        if (!event.defaultPrevented) toggleSidebar();
      }}
      {...props}
    >
      <PanelLeftIcon />
      <span className="sr-only">切换导航栏</span>
    </Button>
  );
}

function createSidebarSlot(slot: string, defaultClassName: string, sidebarName?: string) {
  return function SidebarSlot({ className, ...props }: ComponentProps<"div">) {
    return (
      <div
        data-sidebar={sidebarName}
        data-slot={slot}
        className={cn(defaultClassName, className)}
        {...props}
      />
    );
  };
}

export const AnimatedSidebarInset = createSidebarSlot(
  "sidebar-inset",
  "relative flex min-h-svh w-full min-w-0 flex-1 flex-col bg-background",
);
export const AnimatedSidebarHeader = createSidebarSlot(
  "sidebar-header",
  "flex shrink-0 flex-col gap-2 px-2.5 py-3",
  "header",
);
export const AnimatedSidebarContent = createSidebarSlot(
  "sidebar-content",
  "flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overflow-x-hidden overscroll-contain px-2.5 py-2",
  "content",
);
export const AnimatedSidebarFooter = createSidebarSlot(
  "sidebar-footer",
  "flex shrink-0 flex-col gap-1 border-t border-sidebar-border px-2.5 py-2",
  "footer",
);
export const AnimatedSidebarGroup = createSidebarSlot(
  "sidebar-group",
  "flex w-full min-w-0 flex-col py-1",
  "group",
);
export const AnimatedSidebarGroupContent = createSidebarSlot(
  "sidebar-group-content",
  "w-full min-w-0 text-sm",
  "group-content",
);

export function AnimatedSidebarSeparator({
  className,
  ...props
}: ComponentProps<typeof Separator>) {
  return (
    <Separator
      data-sidebar="separator"
      data-slot="sidebar-separator"
      className={cn("mx-2.5 w-auto bg-sidebar-border", className)}
      {...props}
    />
  );
}

export function AnimatedSidebarGroupLabel({
  className,
  children,
  ...props
}: ComponentProps<"div">) {
  const collapsed = useContext(AnimatedSidebarCollapsedContext);

  return (
    <div
      aria-hidden={collapsed || undefined}
      data-sidebar="group-label"
      data-slot="sidebar-group-label"
      className={cn(
        "flex h-7 shrink-0 items-center overflow-hidden px-2.5 text-xs font-medium whitespace-nowrap text-sidebar-foreground/75 transition-opacity duration-150",
        collapsed ? "opacity-0" : "opacity-100",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export interface AnimatedSidebarMenuProps extends HTMLMotionProps<"ul"> {
  children?: ReactNode;
}

export function AnimatedSidebarMenu({
  className,
  children,
  onMouseLeave,
  onBlur,
  ...props
}: AnimatedSidebarMenuProps) {
  const menuId = useId();
  const reduce = useReducedMotion() ?? false;
  const canHover = useHoverCapable();
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const pointerHoverRef = useRef(false);

  const setHoverTarget = useCallback((id: string | null, fromPointer: boolean) => {
    if (fromPointer) pointerHoverRef.current = id !== null;
    setHoveredId(id);
  }, []);

  const menuCtx = useMemo<AnimatedSidebarMenuContextValue>(
    () => ({
      hoveredId,
      setHoverTarget,
      hoverLayoutId: `animated-sidebar-hover-${menuId}`,
      canHover,
      reduce,
    }),
    [canHover, hoveredId, menuId, reduce, setHoverTarget],
  );

  return (
    <AnimatedSidebarMenuContext.Provider value={menuCtx}>
      <LayoutGroup id={`animated-sidebar-menu-${menuId}`}>
        <motion.ul
          layoutRoot
          data-sidebar="menu"
          data-slot="sidebar-menu"
          onMouseLeave={(event) => {
            pointerHoverRef.current = false;
            if (!event.currentTarget.contains(document.activeElement)) {
              setHoveredId(null);
            }
            onMouseLeave?.(event);
          }}
          onBlur={(event) => {
            const next = event.relatedTarget;
            if (
              !pointerHoverRef.current &&
              !(next instanceof Node && event.currentTarget.contains(next))
            ) {
              setHoveredId(null);
            }
            onBlur?.(event);
          }}
          className={cn("relative flex w-full min-w-0 list-none flex-col gap-0.5", className)}
          {...props}
        >
          {children}
        </motion.ul>
      </LayoutGroup>
    </AnimatedSidebarMenuContext.Provider>
  );
}

export interface AnimatedSidebarMenuItemProps extends ComponentProps<"li"> {
  itemId?: string;
}

export function AnimatedSidebarMenuItem({
  itemId,
  className,
  children,
  onMouseEnter,
  onFocus,
  ...props
}: AnimatedSidebarMenuItemProps) {
  const generatedId = useId();
  const id = itemId ?? generatedId;
  const menuCtx = useContext(AnimatedSidebarMenuContext);
  const isHovered = menuCtx?.hoveredId === id;

  return (
    <li
      data-sidebar="menu-item"
      data-slot="sidebar-menu-item"
      onMouseEnter={(event) => {
        if (menuCtx?.canHover) menuCtx.setHoverTarget(id, true);
        onMouseEnter?.(event);
      }}
      onFocus={(event) => {
        menuCtx?.setHoverTarget(id, false);
        onFocus?.(event);
      }}
      className={cn("relative isolate", className)}
      {...props}
    >
      <AnimatePresence initial={false}>
        {menuCtx && isHovered ? (
          <motion.span
            aria-hidden="true"
            data-slot="sidebar-hover-pill"
            layoutId={menuCtx.hoverLayoutId}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={
              menuCtx.reduce
                ? { duration: 0.1, ease: EASE_OUT }
                : { layout: SPRING_LAYOUT, opacity: { duration: 0.14, ease: EASE_OUT } }
            }
            className="pointer-events-none absolute inset-0 z-0 rounded-full bg-sidebar-accent/70"
          />
        ) : null}
      </AnimatePresence>
      {children}
    </li>
  );
}

export interface AnimatedSidebarMenuButtonProps extends useRender.ComponentProps<"button"> {
  icon?: ReactNode;
  isActive?: boolean;
  tooltip?: string;
  showActivePill?: boolean;
}

export function AnimatedSidebarMenuButton({
  icon,
  isActive = false,
  tooltip,
  showActivePill = true,
  className,
  children,
  render,
  ...props
}: AnimatedSidebarMenuButtonProps) {
  const context = useAnimatedSidebar();
  const collapsed = useContext(AnimatedSidebarCollapsedContext);
  const labelText = tooltip ?? (typeof children === "string" ? children : undefined);

  const defaultProps = {
    className: cn(
      "relative z-10 flex h-9 w-full min-w-0 cursor-pointer items-center gap-2.5 overflow-hidden rounded-full px-2.5 text-left text-sm outline-none transition-[color,transform] duration-150 active:scale-[0.98]",
      "focus-visible:ring-2 focus-visible:ring-sidebar-ring",
      isActive
        ? "font-medium text-sidebar-accent-foreground"
        : "font-normal text-sidebar-foreground hover:text-sidebar-accent-foreground",
      className,
    ),
    "aria-current": isActive ? ("page" as const) : undefined,
    "aria-label": collapsed ? labelText : undefined,
    "data-active": isActive ? "true" : undefined,
    "data-sidebar": "menu-button",
    "data-slot": "sidebar-menu-button",
    children: (
      <>
        {isActive && showActivePill ? (
          <motion.span
            aria-hidden="true"
            data-slot="sidebar-active-pill"
            layoutId={context.activeLayoutId}
            transition={context.reduce ? { duration: 0 } : SPRING_LAYOUT}
            className="pointer-events-none absolute inset-0 z-0 rounded-full bg-sidebar-accent"
          />
        ) : null}
        {icon ? (
          <span
            aria-hidden="true"
            data-slot="sidebar-menu-icon"
            className="relative z-10 grid size-5 shrink-0 place-items-center [&_svg]:size-4 [&_svg]:shrink-0"
          >
            {icon}
          </span>
        ) : null}
        <motion.span
          initial={false}
          animate={{ opacity: collapsed ? 0 : 1, x: collapsed ? -4 : 0 }}
          transition={context.reduce ? REDUCED_FADE : collapsed ? LABEL_EXIT : LABEL_ENTER}
          aria-hidden={collapsed || undefined}
          className={cn(
            "relative z-10 min-w-0 flex-1 truncate",
            collapsed && "pointer-events-none",
          )}
        >
          {children}
        </motion.span>
      </>
    ),
  };

  const buttonElement = useRender({
    defaultTagName: "button",
    props: mergeProps<"button">(defaultProps, props),
    render,
  });

  if (!tooltip || !collapsed || context.isMobile) return buttonElement;

  return (
    <Tooltip>
      <TooltipTrigger render={buttonElement as ReactElement<Record<string, unknown>>} />
      <TooltipPopup align="center" side="right">
        {tooltip}
      </TooltipPopup>
    </Tooltip>
  );
}
