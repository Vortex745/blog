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

const SIDEBAR_KEYBOARD_SHORTCUT = "b";
const SIDEBAR_WIDTH = "15.5rem";
const SIDEBAR_WIDTH_ICON = "3.75rem";
const SIDEBAR_WIDTH_MOBILE = "18rem";

const LABEL_ENTER_TRANSITION = {
  duration: 0.18,
  delay: 0.06,
  ease: EASE_OUT,
} as const;

const LABEL_EXIT_TRANSITION = {
  duration: 0.11,
  ease: EASE_OUT,
} as const;

const REDUCED_TRANSITION = {
  duration: 0.12,
  ease: EASE_OUT,
} as const;

export type AnimatedSidebarState = "expanded" | "collapsed";
export type AnimatedSidebarSide = "left" | "right";
export type AnimatedSidebarCollapsible = "icon" | "none";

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

interface AnimatedSidebarPanelContextValue {
  collapsed: boolean;
  collapsible: AnimatedSidebarCollapsible;
  side: AnimatedSidebarSide;
}

interface AnimatedSidebarMenuContextValue {
  hoveredId: string | null;
  setHoveredId: (id: string | null) => void;
  hoverLayoutId: string;
  canHover: boolean;
  reduce: boolean;
}

const AnimatedSidebarContext = createContext<AnimatedSidebarContextValue | null>(null);
const AnimatedSidebarPanelContext = createContext<AnimatedSidebarPanelContextValue | null>(null);
const AnimatedSidebarMenuContext = createContext<AnimatedSidebarMenuContextValue | null>(null);

export function useAnimatedSidebar(): AnimatedSidebarContextValue {
  const ctx = useContext(AnimatedSidebarContext);
  if (!ctx) {
    throw new Error("useAnimatedSidebar must be used inside AnimatedSidebarProvider.");
  }
  return ctx;
}

function useAnimatedSidebarPanel(): AnimatedSidebarPanelContextValue {
  const ctx = useContext(AnimatedSidebarPanelContext);
  if (!ctx) {
    return { collapsed: false, collapsible: "none", side: "left" };
  }
  return ctx;
}

type SidebarWrapperStyle = CSSProperties & {
  "--sidebar-width"?: string;
  "--sidebar-width-icon"?: string;
  "--sidebar-width-mobile"?: string;
};

export interface AnimatedSidebarProviderProps extends ComponentProps<"div"> {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  openMobile?: boolean;
  defaultOpenMobile?: boolean;
  onOpenMobileChange?: (open: boolean) => void;
  style?: SidebarWrapperStyle;
}

/**
 * Composable animated application sidebar adapted from
 * beui.dev/components/motion/animated-sidebar (critically damped icon-rail morph,
 * shared-layout hover/active pills, Base UI Sheet mobile drawer, zero useEffect).
 */
export function AnimatedSidebarProvider({
  children,
  open: openProp,
  defaultOpen = true,
  onOpenChange,
  openMobile: openMobileProp,
  defaultOpenMobile = false,
  onOpenMobileChange,
  className,
  style,
  ...props
}: AnimatedSidebarProviderProps) {
  const isMobile = useMediaQuery({ max: 768 });
  const reduce = useReducedMotion() ?? false;
  const generatedId = useId();
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const [internalOpenMobile, setInternalOpenMobile] = useState(defaultOpenMobile);

  const open = openProp ?? internalOpen;
  const openMobile = openMobileProp ?? internalOpenMobile;

  const setOpen = useCallback(
    (next: boolean) => {
      if (openProp === undefined) setInternalOpen(next);
      onOpenChange?.(next);
    },
    [onOpenChange, openProp],
  );

  const setOpenMobile = useCallback(
    (next: boolean) => {
      if (openMobileProp === undefined) setInternalOpenMobile(next);
      onOpenMobileChange?.(next);
    },
    [onOpenMobileChange, openMobileProp],
  );

  const toggleSidebar = useCallback(() => {
    if (isMobile) setOpenMobile(!openMobile);
    else setOpen(!open);
  }, [isMobile, open, openMobile, setOpen, setOpenMobile]);

  const attachShortcutRef = useCallback(
    (node: HTMLDivElement | null) => {
      if (!node || typeof window === "undefined") return;
      const onKeyDown = (event: KeyboardEvent) => {
        if (
          event.key.toLowerCase() === SIDEBAR_KEYBOARD_SHORTCUT &&
          (event.metaKey || event.ctrlKey)
        ) {
          event.preventDefault();
          toggleSidebar();
        }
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
    [generatedId, isMobile, open, openMobile, reduce, setOpen, setOpenMobile, state, toggleSidebar],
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
  side?: AnimatedSidebarSide;
  collapsible?: AnimatedSidebarCollapsible;
  ariaLabel?: string;
  panelClassName?: string;
  children?: ReactNode;
}

export function AnimatedSidebar({
  side = "left",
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
          side={side}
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
          <AnimatedSidebarPanelContext.Provider
            value={{ collapsed: false, collapsible: "none", side }}
          >
            <div className="flex h-full w-full flex-col">{children}</div>
          </AnimatedSidebarPanelContext.Provider>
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
      data-side={side}
      animate={{
        width: collapsed ? "var(--sidebar-width-icon)" : "var(--sidebar-width)",
      }}
      transition={context.reduce ? { duration: 0 } : SPRING_SIDEBAR}
      className={cn(
        "group peer relative hidden shrink-0 text-sidebar-foreground md:block",
        side === "right" && "order-last",
        className,
      )}
      {...props}
    >
      <div
        data-slot="sidebar-container"
        className={cn(
          "sticky top-0 flex h-svh w-full flex-col overflow-hidden bg-sidebar",
          side === "left" ? "border-r border-sidebar-border" : "border-l border-sidebar-border",
          panelClassName,
        )}
      >
        <AnimatedSidebarPanelContext.Provider value={{ collapsed, collapsible, side }}>
          {children}
        </AnimatedSidebarPanelContext.Provider>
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

export function AnimatedSidebarInset({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="sidebar-inset"
      className={cn(
        "relative flex min-h-svh w-full min-w-0 flex-1 flex-col bg-background",
        className,
      )}
      {...props}
    />
  );
}

export function AnimatedSidebarHeader({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-sidebar="header"
      data-slot="sidebar-header"
      className={cn("flex shrink-0 flex-col gap-2 px-2.5 py-3", className)}
      {...props}
    />
  );
}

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

export function AnimatedSidebarContent({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-sidebar="content"
      data-slot="sidebar-content"
      className={cn(
        "flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overflow-x-hidden overscroll-contain px-2.5 py-2",
        className,
      )}
      {...props}
    />
  );
}

export function AnimatedSidebarFooter({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-sidebar="footer"
      data-slot="sidebar-footer"
      className={cn(
        "flex shrink-0 flex-col gap-1 border-t border-sidebar-border px-2.5 py-2",
        className,
      )}
      {...props}
    />
  );
}

export function AnimatedSidebarGroup({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-sidebar="group"
      data-slot="sidebar-group"
      className={cn("flex w-full min-w-0 flex-col py-1", className)}
      {...props}
    />
  );
}

export function AnimatedSidebarGroupLabel({
  className,
  children,
  ...props
}: ComponentProps<"div">) {
  const { collapsed } = useAnimatedSidebarPanel();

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

export function AnimatedSidebarGroupContent({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-sidebar="group-content"
      data-slot="sidebar-group-content"
      className={cn("w-full min-w-0 text-sm", className)}
      {...props}
    />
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
  const hoveringRef = useRef(false);

  const menuCtx = useMemo<AnimatedSidebarMenuContextValue>(
    () => ({
      hoveredId,
      setHoveredId: (id) => {
        if (id !== null) hoveringRef.current = true;
        setHoveredId(id);
      },
      hoverLayoutId: `animated-sidebar-hover-${menuId}`,
      canHover,
      reduce,
    }),
    [canHover, hoveredId, menuId, reduce],
  );

  return (
    <AnimatedSidebarMenuContext.Provider value={menuCtx}>
      <LayoutGroup id={`animated-sidebar-menu-${menuId}`}>
        <motion.ul
          layoutRoot
          data-sidebar="menu"
          data-slot="sidebar-menu"
          onMouseLeave={(event) => {
            hoveringRef.current = false;
            if (!event.currentTarget.contains(document.activeElement)) {
              setHoveredId(null);
            }
            onMouseLeave?.(event);
          }}
          onBlur={(event) => {
            const next = event.relatedTarget;
            if (
              !hoveringRef.current &&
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
        if (menuCtx?.canHover) menuCtx.setHoveredId(id);
        onMouseEnter?.(event);
      }}
      onFocus={(event) => {
        menuCtx?.setHoveredId(id);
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
  const panel = useAnimatedSidebarPanel();
  const labelText = tooltip ?? (typeof children === "string" ? children : undefined);

  const innerContent = (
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
        animate={{
          opacity: panel.collapsed ? 0 : 1,
          x: panel.collapsed ? -4 : 0,
        }}
        transition={
          context.reduce
            ? REDUCED_TRANSITION
            : panel.collapsed
              ? LABEL_EXIT_TRANSITION
              : LABEL_ENTER_TRANSITION
        }
        aria-hidden={panel.collapsed || undefined}
        className={cn(
          "relative z-10 min-w-0 flex-1 truncate",
          panel.collapsed && "pointer-events-none",
        )}
      >
        {children}
      </motion.span>
    </>
  );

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
    "aria-label": panel.collapsed ? labelText : undefined,
    "data-active": isActive ? "true" : undefined,
    "data-sidebar": "menu-button",
    "data-slot": "sidebar-menu-button",
    children: innerContent,
  };

  const buttonElement = useRender({
    defaultTagName: "button",
    props: mergeProps<"button">(defaultProps, props),
    render,
  });

  if (!tooltip || !panel.collapsed || context.isMobile) {
    return buttonElement;
  }

  return (
    <Tooltip>
      <TooltipTrigger render={buttonElement as ReactElement<Record<string, unknown>>} />
      <TooltipPopup align="center" side="right">
        {tooltip}
      </TooltipPopup>
    </Tooltip>
  );
}
