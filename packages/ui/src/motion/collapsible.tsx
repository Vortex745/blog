"use client";

import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { ChevronDownIcon } from "lucide-react";
import { type HTMLMotionProps, motion, useReducedMotion } from "motion/react";
import {
  createContext,
  type ReactElement,
  type ReactNode,
  useCallback,
  useContext,
  useId,
  useState,
} from "react";
import { cn } from "../lib/utils";
import { EASE_OUT } from "./ease";

type MotionCollapsibleContextValue = {
  open: boolean;
  disabled: boolean;
  panelId: string;
  triggerId: string;
  toggle: () => void;
};

const MotionCollapsibleContext = createContext<MotionCollapsibleContextValue | null>(null);

function useMotionCollapsibleContext(componentName: string): MotionCollapsibleContextValue {
  const ctx = useContext(MotionCollapsibleContext);
  if (!ctx) {
    throw new Error(`${componentName} must be used within MotionCollapsible`);
  }
  return ctx;
}

export interface MotionCollapsibleProps extends React.ComponentProps<"div"> {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  disabled?: boolean;
  panelId?: string;
}

export function MotionCollapsible({
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  disabled = false,
  panelId: panelIdProp,
  className,
  children,
  ...props
}: MotionCollapsibleProps): ReactElement {
  const generatedId = useId();
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);

  const isControlled = openProp !== undefined;
  const open = isControlled ? openProp : uncontrolledOpen;
  const panelId = panelIdProp ?? `motion-collapsible-panel-${generatedId}`;
  const triggerId = `motion-collapsible-trigger-${generatedId}`;

  const toggle = useCallback(() => {
    if (disabled) return;
    const next = !open;
    if (!isControlled) {
      setUncontrolledOpen(next);
    }
    onOpenChange?.(next);
  }, [disabled, isControlled, onOpenChange, open]);

  return (
    <MotionCollapsibleContext.Provider value={{ open, disabled, panelId, triggerId, toggle }}>
      <div
        data-slot="collapsible"
        data-state={open ? "open" : "closed"}
        data-open={open ? "" : undefined}
        data-closed={!open ? "" : undefined}
        data-disabled={disabled ? "" : undefined}
        className={className}
        {...props}
      >
        {children}
      </div>
    </MotionCollapsibleContext.Provider>
  );
}

export interface MotionCollapsibleTriggerProps extends useRender.ComponentProps<"button"> {}

export function MotionCollapsibleTrigger({
  className,
  render,
  onClick,
  disabled: disabledProp,
  ...props
}: MotionCollapsibleTriggerProps): ReactElement {
  const {
    open,
    disabled: rootDisabled,
    panelId,
    triggerId,
    toggle,
  } = useMotionCollapsibleContext("MotionCollapsibleTrigger");
  const isDisabled = Boolean(rootDisabled || disabledProp);

  const defaultProps = {
    id: triggerId,
    type: render ? undefined : ("button" as const),
    disabled: isDisabled ? true : undefined,
    "aria-expanded": open,
    "aria-controls": panelId,
    "data-slot": "collapsible-trigger",
    "data-state": open ? "open" : "closed",
    "data-panel-open": open ? "" : undefined,
    className: cn(className),
    onClick: (event: React.MouseEvent<HTMLButtonElement>) => {
      onClick?.(event);
      if (!event.defaultPrevented && !isDisabled) {
        toggle();
      }
    },
  };

  return useRender({
    defaultTagName: "button",
    props: mergeProps<"button">(defaultProps, props),
    render,
  });
}

export interface MotionCollapsiblePanelProps extends Omit<
  HTMLMotionProps<"div">,
  "children" | "animate" | "initial"
> {
  children?: ReactNode;
}

export function MotionCollapsiblePanel({
  id: idProp,
  className,
  children,
  transition,
  ...props
}: MotionCollapsiblePanelProps): ReactElement {
  const { open, panelId } = useMotionCollapsibleContext("MotionCollapsiblePanel");
  const reduce = useReducedMotion();

  return (
    <motion.div
      id={idProp ?? panelId}
      aria-hidden={!open}
      inert={!open}
      data-slot="collapsible-panel"
      data-state={open ? "open" : "closed"}
      data-open={open ? "" : undefined}
      data-closed={!open ? "" : undefined}
      initial={false}
      animate={{
        height: open ? "auto" : 0,
        opacity: open ? 1 : 0,
      }}
      transition={reduce ? { duration: 0 } : (transition ?? { duration: 0.22, ease: EASE_OUT })}
      className={cn("overflow-hidden", !open && "pointer-events-none")}
      {...props}
    >
      <div className={className}>{children}</div>
    </motion.div>
  );
}

export interface MotionCollapsibleIndicatorProps extends Omit<HTMLMotionProps<"span">, "children"> {
  children?: ReactNode;
}

export function MotionCollapsibleIndicator({
  className,
  children,
  transition,
  ...props
}: MotionCollapsibleIndicatorProps): ReactElement {
  const { open } = useMotionCollapsibleContext("MotionCollapsibleIndicator");
  const reduce = useReducedMotion();

  return (
    <motion.span
      aria-hidden="true"
      data-slot="collapsible-indicator"
      data-state={open ? "open" : "closed"}
      animate={{ rotate: open ? 180 : 0 }}
      transition={reduce ? { duration: 0 } : (transition ?? { duration: 0.2, ease: EASE_OUT })}
      className={cn("inline-flex shrink-0 items-center justify-center", className)}
      {...props}
    >
      {children ?? <ChevronDownIcon className="size-4" />}
    </motion.span>
  );
}
