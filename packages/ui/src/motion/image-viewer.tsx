"use client";

import { ChevronLeftIcon, ChevronRightIcon, MinusIcon, PlusIcon, XIcon } from "../icons";
import {
  AnimatePresence,
  LayoutGroup,
  motion,
  useIsPresent,
  useMotionValue,
  useReducedMotion,
  type HTMLMotionProps,
  type Variants,
} from "motion/react";
import {
  createContext,
  useCallback,
  useContext,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentPropsWithRef,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { cn } from "../lib/utils";
import { EASE_DRAWER, EASE_OUT, SPRING_PRESS } from "./ease";

export const imageViewerMessages = {
  label: "图库展示",
  open: "查看 {alt}",
  counter: "{current} / {total}",
  close: "关闭",
  previous: "上一张",
  next: "下一张",
  loadError: "无法加载该图片",
  zoomIn: "放大",
  zoomOut: "缩小",
  panHelp: "放大后可拖拽平移图片，或聚焦此按钮使用方向键移动。",
};

export type ImageViewerMessages = typeof imageViewerMessages;

export interface LightboxImage {
  /** Unique key used as the open value. */
  id: string;
  /** Image URL for thumbnail and lightbox view. */
  src: string;
  /** Accessible alt text and fallback caption. */
  alt: string;
  /** Optional intrinsic width; defaults to 4:3 until image loads naturalWidth. */
  width?: number;
  /** Optional intrinsic height; defaults to 4:3 until image loads naturalHeight. */
  height?: number;
  /** Optional caption shown under the open image. */
  caption?: string;
}

export type ImageViewerImage = LightboxImage;

export interface ImageViewerProps {
  images: LightboxImage[];
  value?: string | null;
  defaultValue?: string | null;
  onValueChange?: (id: string | null) => void;
  label?: string;
  className?: string;
  thumbnailClassName?: string;
  renderCaption?: (image: LightboxImage) => ReactNode;
  children?: ReactNode;
  labels?: Partial<ImageViewerMessages>;
}

export type MorphingLightboxProps = ImageViewerProps;

type ImageDimensions = { width: number; height: number };

const DEFAULT_IMAGE_DIMENSIONS: ImageDimensions = { width: 1200, height: 900 };

type ImageSwap = { direction: -1 | 1; reduce: boolean };

const IMAGE_SLIDE_TRANSITION = {
  type: "tween",
  duration: 0.28,
  ease: EASE_DRAWER,
} as const;

const IMAGE_MORPH_TRANSITION = {
  type: "tween",
  duration: 0.3,
  ease: EASE_DRAWER,
} as const;

const imageSwapVariants: Variants = {
  enter: ({ direction, reduce }: ImageSwap) => ({
    opacity: reduce ? 0 : 1,
    x: `${reduce ? 0 : direction * 100}%`,
  }),
  visible: ({ reduce }: ImageSwap) => ({
    opacity: 1,
    x: "0%",
    transition: reduce ? { duration: 0.12, ease: EASE_OUT } : IMAGE_SLIDE_TRANSITION,
  }),
  exit: ({ direction, reduce }: ImageSwap) => ({
    opacity: reduce ? 0 : 1,
    x: `${reduce ? 0 : direction * -100}%`,
    transition: reduce ? { duration: 0.12, ease: EASE_OUT } : IMAGE_SLIDE_TRANSITION,
  }),
};

const controlClass =
  "inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-not-allowed disabled:opacity-30";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(", ");

const inertOwners = new Map<HTMLElement, { count: number; previous: boolean }>();
let scrollLockOwners = 0;
let restoreScrollLock: (() => void) | null = null;

function applyScrollLock(): () => void {
  const root = document.documentElement;
  const body = document.body;
  const previous = {
    rootOverflow: root.style.overflow,
    bodyOverflow: body.style.overflow,
  };
  root.style.overflow = "hidden";
  body.style.overflow = "hidden";
  return () => {
    root.style.overflow = previous.rootOverflow;
    body.style.overflow = previous.bodyOverflow;
  };
}

function lockDocumentScroll(): () => void {
  if (scrollLockOwners++ === 0) {
    restoreScrollLock = applyScrollLock();
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--scrollLockOwners === 0) {
      restoreScrollLock?.();
      restoreScrollLock = null;
    }
  };
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => !el.hasAttribute("inert") && !el.closest("[inert]"),
  );
}

function focusFirstIn(container: HTMLElement): void {
  const first = getFocusableElements(container)[0] ?? container;
  first.focus({ preventScroll: true });
}

function cycleTab(event: KeyboardEvent, container: HTMLElement | null): void {
  if (event.key !== "Tab" || !container) return;
  const focusable = getFocusableElements(container);
  if (focusable.length === 0) {
    event.preventDefault();
    container.focus({ preventScroll: true });
    return;
  }
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  const active = document.activeElement;
  if (event.shiftKey) {
    if (active === first || !container.contains(active)) {
      event.preventDefault();
      last.focus({ preventScroll: true });
    }
  } else if (active === last || !container.contains(active)) {
    event.preventDefault();
    first.focus({ preventScroll: true });
  }
}

const noopSubscribe = () => () => {};

function useIsMounted(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}

function formatMessage(template: string, values?: Record<string, string | number>): string {
  if (!values) return template;
  return template.replace(/\{(\w+)\}/g, (match, key: string) => {
    const value = values[key];
    return value === undefined ? match : String(value);
  });
}

function hasPositiveDimensions(image: LightboxImage): boolean {
  return (
    typeof image.width === "number" &&
    typeof image.height === "number" &&
    Number.isFinite(image.width) &&
    Number.isFinite(image.height) &&
    image.width > 0 &&
    image.height > 0
  );
}

function resolveDimensions(
  image: LightboxImage,
  naturalSizes: Record<string, ImageDimensions>,
): ImageDimensions {
  if (hasPositiveDimensions(image)) {
    return { width: image.width!, height: image.height! };
  }
  return naturalSizes[image.id] ?? DEFAULT_IMAGE_DIMENSIONS;
}

type ViewerContextValue = {
  images: LightboxImage[];
  value: string | null;
  image: LightboxImage | undefined;
  index: number;
  label: string;
  t: (key: keyof ImageViewerMessages, values?: Record<string, string | number>) => string;
  groupId: string;
  reduce: boolean;
  naturalSizes: Record<string, ImageDimensions>;
  reportImageSize: (id: string, width: number, height: number) => void;
  renderCaption?: (image: LightboxImage) => ReactNode;
  select: (id: string | null) => void;
  move: (direction: -1 | 1) => void;
};

const ViewerContext = createContext<ViewerContextValue | null>(null);

function useViewerContext(part: string): ViewerContextValue {
  const ctx = useContext(ViewerContext);
  if (!ctx) throw new Error(`${part} must be used within ImageViewer.`);
  return ctx;
}

export function useImageViewer() {
  const { images, value, image, index, select, move } = useViewerContext("useImageViewer");
  return {
    images,
    value,
    image,
    index,
    hasPrevious: index > 0,
    hasNext: index >= 0 && index < images.length - 1,
    select,
    close: () => select(null),
    previous: () => move(-1),
    next: () => move(1),
  };
}

/**
 * Composable thumbnail-morphing image viewer adapted from beui.dev/components/motion/image-viewer
 * (React 19 ref cleanup + useSyncExternalStore, zero useEffect, adaptive natural dimensions).
 */
export function ImageViewer({
  images,
  value: controlledValue,
  defaultValue = null,
  onValueChange,
  label: labelProp,
  className,
  thumbnailClassName,
  renderCaption,
  children,
  labels,
}: ImageViewerProps) {
  const [internalValue, setInternalValue] = useState(defaultValue);
  const [naturalSizes, setNaturalSizes] = useState<Record<string, ImageDimensions>>({});
  const value = controlledValue === undefined ? internalValue : controlledValue;
  const index = images.findIndex((item) => item.id === value);
  const image = images[index];
  const groupId = useId();
  const reduce = useReducedMotion() ?? false;

  if (new Set(images.map((item) => item.id)).size !== images.length) {
    throw new Error("ImageViewer requires unique image ids.");
  }

  const t = useCallback(
    (key: keyof ImageViewerMessages, values?: Record<string, string | number>) => {
      const template = labels?.[key] ?? imageViewerMessages[key];
      return formatMessage(template, values);
    },
    [labels],
  );

  const label = labelProp ?? t("label");

  const select = useCallback(
    (id: string | null) => {
      if (controlledValue === undefined) setInternalValue(id);
      onValueChange?.(id);
    },
    [controlledValue, onValueChange],
  );

  if (controlledValue === undefined && internalValue !== null && index < 0) {
    setInternalValue(null);
  }

  const move = useCallback(
    (direction: -1 | 1) => {
      const next = images[index + direction];
      if (image && next) select(next.id);
    },
    [image, images, index, select],
  );

  const reportImageSize = useCallback((id: string, width: number, height: number) => {
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
      return;
    }
    setNaturalSizes((prev) => {
      const existing = prev[id];
      if (existing && existing.width === width && existing.height === height) {
        return prev;
      }
      return { ...prev, [id]: { width, height } };
    });
  }, []);

  return (
    <ViewerContext.Provider
      value={{
        images,
        value,
        image,
        index,
        label,
        t,
        groupId,
        reduce,
        naturalSizes,
        reportImageSize,
        renderCaption,
        select,
        move,
      }}
    >
      <LayoutGroup id={groupId}>
        {children === undefined ? (
          <>
            <ImageViewerGallery className={className}>
              {images.map((item) => (
                <ImageViewerThumbnail
                  key={item.id}
                  imageId={item.id}
                  className={thumbnailClassName}
                />
              ))}
            </ImageViewerGallery>
            <ImageViewerContent />
          </>
        ) : (
          children
        )}
      </LayoutGroup>
    </ViewerContext.Provider>
  );
}

export { ImageViewer as MorphingLightbox };

export function ImageViewerGallery({ className, ...props }: ComponentPropsWithRef<"section">) {
  const { label } = useViewerContext("ImageViewerGallery");
  return (
    <section
      aria-label={label}
      {...props}
      className={cn("grid w-full grid-cols-2 gap-3 sm:grid-cols-3", className)}
    />
  );
}

export interface ImageViewerThumbnailProps extends Omit<HTMLMotionProps<"button">, "children"> {
  imageId: string;
  frameClassName?: string;
  imageClassName?: string;
  children?: ReactNode;
}

export function ImageViewerThumbnail({
  imageId,
  frameClassName,
  className,
  imageClassName,
  children,
  onClick,
  disabled,
  ...props
}: ImageViewerThumbnailProps) {
  const { images, value, t, groupId, reduce, naturalSizes, reportImageSize, select } =
    useViewerContext("ImageViewerThumbnail");
  const image = images.find((item) => item.id === imageId);
  if (!image) {
    throw new Error(`ImageViewerThumbnail: unknown image id "${imageId}".`);
  }
  const dims = resolveDimensions(image, naturalSizes);
  const syncNaturalSize = useCallback(
    (node: HTMLImageElement | null) => {
      if (node && node.complete && node.naturalWidth > 0 && node.naturalHeight > 0) {
        reportImageSize(image.id, node.naturalWidth, node.naturalHeight);
      }
    },
    [image.id, reportImageSize],
  );

  const imgEl = (
    <motion.img
      ref={syncNaturalSize}
      layoutId={reduce ? undefined : `${groupId}-${image.id}`}
      src={image.src}
      alt={image.alt}
      width={dims.width}
      height={dims.height}
      loading="lazy"
      decoding="async"
      draggable={false}
      onLoad={(event) => {
        reportImageSize(
          image.id,
          event.currentTarget.naturalWidth,
          event.currentTarget.naturalHeight,
        );
      }}
      transition={reduce ? { duration: 0 } : IMAGE_MORPH_TRANSITION}
      className={cn("block h-auto w-full", imageClassName)}
    />
  );

  return (
    <motion.button
      type="button"
      aria-label={t("open", { alt: image.alt })}
      whileTap={reduce ? undefined : { scale: 0.98 }}
      transition={SPRING_PRESS}
      {...props}
      disabled={disabled}
      aria-haspopup="dialog"
      aria-expanded={image.id === value}
      onClick={(event) => {
        onClick?.(event);
        if (!event.defaultPrevented && !disabled) {
          select(image.id);
        }
      }}
      className={cn(
        "relative overflow-hidden rounded-2xl bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        className,
      )}
    >
      {frameClassName ? (
        <div className={cn("overflow-hidden", frameClassName)}>{imgEl}</div>
      ) : (
        imgEl
      )}
      {children}
    </motion.button>
  );
}

export function ImageViewerCounter({ className, ...props }: ComponentPropsWithRef<"span">) {
  const { index, images, t } = useViewerContext("ImageViewerCounter");
  return (
    <span aria-live="polite" {...props} className={cn("text-xs tabular-nums", className)}>
      {t("counter", { current: index + 1, total: images.length })}
    </span>
  );
}

export function ImageViewerCaption({
  className,
  children,
  ...props
}: ComponentPropsWithRef<"div">) {
  const { image, renderCaption } = useViewerContext("ImageViewerCaption");
  return (
    <div
      aria-live="polite"
      {...props}
      data-lightbox-content=""
      className={cn("min-w-0 text-center text-sm", className)}
    >
      {children ?? (image && (renderCaption ? renderCaption(image) : (image.caption ?? image.alt)))}
    </div>
  );
}

type ViewerButtonProps = ComponentPropsWithRef<"button">;

function ViewerButton({
  action,
  className,
  children,
  disabled,
  onClick,
  ...props
}: ViewerButtonProps & { action: "close" | "previous" | "next" }) {
  const { index, images, t, select, move } = useViewerContext("ImageViewer controls");
  const unavailable =
    action === "previous"
      ? index <= 0
      : action === "next"
        ? index < 0 || index >= images.length - 1
        : false;
  const Icon =
    action === "close" ? XIcon : action === "previous" ? ChevronLeftIcon : ChevronRightIcon;

  return (
    <button
      type="button"
      aria-label={
        action === "close" ? t("close") : action === "previous" ? t("previous") : t("next")
      }
      {...props}
      disabled={disabled || unavailable}
      onClick={(event) => {
        onClick?.(event);
        if (!event.defaultPrevented) {
          if (action === "close") select(null);
          else move(action === "previous" ? -1 : 1);
        }
      }}
      className={cn(controlClass, className)}
    >
      {children ?? <Icon className="size-4.5" aria-hidden="true" />}
    </button>
  );
}

export function ImageViewerClose(props: ViewerButtonProps) {
  return <ViewerButton {...props} action="close" />;
}

export function ImageViewerPrevious(props: ViewerButtonProps) {
  return <ViewerButton {...props} action="previous" />;
}

export function ImageViewerNext(props: ViewerButtonProps) {
  return <ViewerButton {...props} action="next" />;
}

export interface ImageViewerContentProps {
  id?: string;
  className?: string;
  header?: ReactNode;
  children?: ReactNode;
}

interface ModalScopeProps {
  portalRef: RefObject<HTMLDivElement | null>;
  panelRef: RefObject<HTMLDivElement | null>;
  onClose: () => void;
  children: (state: {
    isPresent: boolean;
    gate: { inert: boolean; style: { pointerEvents: "auto" | "none" } };
  }) => ReactNode;
}

function ImageViewerModalScope({ portalRef, panelRef, onClose, children }: ModalScopeProps) {
  const isPresent = useIsPresent();

  const scopeRef = useCallback(
    (node: HTMLDivElement | null) => {
      if (!node || !isPresent || !portalRef.current) return;

      const returnFocus =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const portalEl = portalRef.current;
      const siblings = Array.from(document.body.children).filter(
        (element): element is HTMLElement => element instanceof HTMLElement && element !== portalEl,
      );

      for (const element of siblings) {
        const owner = inertOwners.get(element) ?? {
          count: 0,
          previous: element.inert,
        };
        owner.count += 1;
        inertOwners.set(element, owner);
        element.inert = true;
      }

      const unlockScroll = lockDocumentScroll();
      if (panelRef.current) {
        focusFirstIn(panelRef.current);
      }

      const onFocusIn = (event: FocusEvent) => {
        const target = event.target;
        if (!(target instanceof Node) || portalEl.inert || !panelRef.current) return;
        if (panelRef.current.contains(target)) return;
        focusFirstIn(panelRef.current);
      };

      const onKeyDown = (event: KeyboardEvent) => {
        if (portalEl.inert) return;
        if (event.key === "Escape") {
          if (event.defaultPrevented) return;
          event.preventDefault();
          event.stopPropagation();
          onClose();
          return;
        }
        if (!event.defaultPrevented) {
          cycleTab(event, panelRef.current);
        }
      };

      document.addEventListener("focusin", onFocusIn);
      document.addEventListener("keydown", onKeyDown);

      return () => {
        document.removeEventListener("focusin", onFocusIn);
        document.removeEventListener("keydown", onKeyDown);
        for (const element of siblings) {
          const owner = inertOwners.get(element);
          if (owner && --owner.count === 0) {
            element.inert = owner.previous;
            inertOwners.delete(element);
          }
        }
        unlockScroll();
        if (returnFocus?.isConnected && !returnFocus.closest("[inert]")) {
          returnFocus.focus({ preventScroll: true });
        }
      };
    },
    [isPresent, onClose, panelRef, portalRef],
  );

  return (
    <div ref={scopeRef}>
      {children({
        isPresent,
        gate: {
          inert: !isPresent,
          style: { pointerEvents: isPresent ? "auto" : "none" },
        },
      })}
    </div>
  );
}

export function ImageViewerContent({ id, className, header, children }: ImageViewerContentProps) {
  const context = useViewerContext("ImageViewerContent");
  const { image, index, label, groupId, reduce, select, move } = context;
  const mounted = useIsMounted();
  const portalRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const previousSelectedIdRef = useRef<string | undefined>(undefined);
  const selectedId = image?.id;
  const closeViewer = useCallback(() => select(null), [select]);

  const attachPanelRef = useCallback(
    (node: HTMLDivElement | null) => {
      panelRef.current = node;
      if (!node || !selectedId) {
        previousSelectedIdRef.current = undefined;
        return;
      }
      const previous = previousSelectedIdRef.current;
      previousSelectedIdRef.current = selectedId;
      if (!previous || previous === selectedId) return;
      const focused = document.activeElement;
      if (!node.contains(focused) || (focused instanceof HTMLButtonElement && focused.disabled)) {
        focusFirstIn(node);
      }
    },
    [selectedId],
  );

  if (!mounted) return null;

  return createPortal(
    <div ref={portalRef}>
      <AnimatePresence>
        {image && (
          <ImageViewerModalScope portalRef={portalRef} panelRef={panelRef} onClose={closeViewer}>
            {({ isPresent, gate }) => (
              <ViewerContext.Provider value={context}>
                <motion.button
                  {...gate}
                  type="button"
                  tabIndex={-1}
                  aria-hidden="true"
                  onClick={() => select(null)}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: reduce ? 0.12 : 0.22, ease: EASE_OUT }}
                  className="fixed inset-0 z-[100] h-full w-full cursor-default bg-black/96 backdrop-blur-sm"
                />
                <div
                  inert={!isPresent}
                  className="pointer-events-none fixed inset-3 z-[101] sm:inset-6"
                >
                  <div
                    {...gate}
                    id={id}
                    ref={attachPanelRef}
                    role="dialog"
                    aria-modal="true"
                    aria-label={label}
                    data-open={isPresent ? "" : undefined}
                    tabIndex={-1}
                    className={cn("flex h-full flex-col outline-none", className)}
                    onPointerDownCapture={(event) => {
                      const target = event.target;
                      if (
                        target instanceof Element &&
                        !target.closest(
                          "button, a, input, select, textarea, [data-lightbox-content]",
                        )
                      ) {
                        event.preventDefault();
                        select(null);
                      }
                    }}
                    onKeyDown={(event) => {
                      if (
                        (event.target instanceof Element &&
                          event.target.closest(
                            'input, textarea, select, [contenteditable="true"]',
                          )) ||
                        event.defaultPrevented ||
                        event.altKey ||
                        event.ctrlKey ||
                        event.metaKey ||
                        event.shiftKey
                      ) {
                        return;
                      }
                      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
                        event.preventDefault();
                        move(event.key === "ArrowLeft" ? -1 : 1);
                      }
                    }}
                  >
                    <motion.div
                      data-lightbox-content=""
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: reduce ? 0.12 : 0.2, ease: EASE_OUT }}
                      className="flex items-center justify-between gap-3 pb-3 text-white"
                    >
                      {header === undefined ? (
                        <>
                          <ImageViewerCounter />
                          <ImageViewerClose />
                        </>
                      ) : (
                        header
                      )}
                    </motion.div>

                    <LightboxFrame
                      image={image}
                      index={index}
                      layoutId={reduce ? undefined : `${groupId}-${image.id}`}
                      reduce={reduce}
                      onSwipe={move}
                    />

                    <motion.div
                      data-lightbox-content=""
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: reduce ? 0.12 : 0.2, ease: EASE_OUT }}
                      className="flex items-center justify-between gap-3 pt-3 text-white"
                    >
                      {children === undefined ? (
                        <>
                          <ImageViewerPrevious />
                          <ImageViewerCaption />
                          <ImageViewerNext />
                        </>
                      ) : (
                        children
                      )}
                    </motion.div>
                  </div>
                </div>
              </ViewerContext.Provider>
            )}
          </ImageViewerModalScope>
        )}
      </AnimatePresence>
    </div>,
    document.body,
  );
}

function SlidePresenceGate({
  children,
}: {
  children: (state: { isPresent: boolean }) => ReactNode;
}) {
  const isPresent = useIsPresent();
  return <>{children({ isPresent })}</>;
}

function LightboxFrame({
  image,
  index,
  layoutId,
  reduce,
  onSwipe,
}: {
  image: LightboxImage;
  index: number;
  layoutId?: string;
  reduce: boolean;
  onSwipe: (direction: -1 | 1) => void;
}) {
  const { t, naturalSizes, reportImageSize } = useViewerContext("ImageViewerContent");
  const [zoom, setZoom] = useState(false);
  const [zoomingOut, setZoomingOut] = useState(false);
  const [failed, setFailed] = useState(false);
  const session = `${image.id}-${image.src}`;
  const [selection, setSelection] = useState<{
    session: string;
    index: number;
    direction: -1 | 1;
  }>({ session, index, direction: 1 });
  const changed = selection.session !== session;
  const direction = changed ? (index < selection.index ? -1 : 1) : selection.direction;

  if (changed) {
    setSelection({ session, index, direction });
    setZoom(false);
    setZoomingOut(false);
    setFailed(false);
  }

  const syncNaturalSize = useCallback(
    (node: HTMLImageElement | null) => {
      if (node && node.complete && node.naturalWidth > 0 && node.naturalHeight > 0) {
        reportImageSize(image.id, node.naturalWidth, node.naturalHeight);
      }
    },
    [image.id, reportImageSize],
  );

  const dims = resolveDimensions(image, naturalSizes);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const present = useIsPresent();
  const boundsRef = useRef<HTMLDivElement | null>(null);
  const imageBoxRef = useRef<HTMLDivElement | null>(null);
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const panHelp = useId();

  const recomputePan = useCallback(() => {
    const bounds = boundsRef.current;
    const imageBox = imageBoxRef.current;
    if (!bounds || !imageBox) return;
    const next = {
      x: Math.max(0, (imageBox.clientWidth * 2 - bounds.clientWidth) / 2),
      y: Math.max(0, (imageBox.clientHeight * 2 - bounds.clientHeight) / 2),
    };
    setPan((prev) => (prev.x === next.x && prev.y === next.y ? prev : next));
    x.set(Math.max(-next.x, Math.min(next.x, x.get())));
    y.set(Math.max(-next.y, Math.min(next.y, y.get())));
  }, [x, y]);

  const resetPositionRef = useCallback(
    (node: HTMLDivElement | null) => {
      if (!node) return;
      void session;
      x.set(0);
      y.set(0);
      swipe.current = null;
      recomputePan();
    },
    [recomputePan, session, x, y],
  );

  const attachBoundsRef = useCallback(
    (node: HTMLDivElement | null) => {
      boundsRef.current = node;
      if (!node) return;
      recomputePan();
      if (typeof ResizeObserver === "undefined") return;
      const observer = new ResizeObserver(recomputePan);
      observer.observe(node);
      if (imageBoxRef.current) observer.observe(imageBoxRef.current);
      return () => observer.disconnect();
    },
    [recomputePan],
  );

  const attachImageBoxRef = useCallback(
    (node: HTMLDivElement | null) => {
      imageBoxRef.current = node;
      if (!node) return;
      recomputePan();
      if (typeof ResizeObserver === "undefined") return;
      const observer = new ResizeObserver(recomputePan);
      observer.observe(node);
      return () => observer.disconnect();
    },
    [recomputePan],
  );

  return (
    <div
      ref={resetPositionRef}
      className="relative flex min-h-0 flex-1 items-center justify-center"
    >
      <div
        ref={attachBoundsRef}
        className="flex h-full w-full items-center justify-center overflow-hidden rounded-2xl"
      >
        <motion.div
          ref={attachImageBoxRef}
          data-lightbox-content=""
          layoutId={layoutId}
          transition={reduce ? { duration: 0 } : IMAGE_MORPH_TRANSITION}
          className="relative flex max-h-full max-w-full items-center justify-center"
          style={{
            aspectRatio: `${dims.width} / ${dims.height}`,
            width: `min(100%, calc((100dvh - 160px) * ${dims.width / dims.height}))`,
          }}
        >
          <div className={cn("absolute inset-0", !zoom && !zoomingOut && "overflow-hidden")}>
            <AnimatePresence initial={false} custom={{ direction, reduce }}>
              <SlidePresenceGate key={session}>
                {({ isPresent: slidePresent }) => (
                  <motion.div
                    inert={!slidePresent}
                    style={{ pointerEvents: slidePresent ? "auto" : "none" }}
                    custom={{ direction, reduce }}
                    variants={imageSwapVariants}
                    initial="enter"
                    animate="visible"
                    exit="exit"
                    className="absolute inset-0"
                  >
                    <motion.img
                      ref={syncNaturalSize}
                      id={slidePresent ? "lightbox-image" : undefined}
                      data-slot="image-viewer-img"
                      src={image.src}
                      alt={image.alt}
                      width={dims.width}
                      height={dims.height}
                      draggable={false}
                      onLoad={(event) => {
                        reportImageSize(
                          image.id,
                          event.currentTarget.naturalWidth,
                          event.currentTarget.naturalHeight,
                        );
                      }}
                      onError={() => {
                        if (slidePresent && present) setFailed(true);
                      }}
                      drag
                      dragListener={zoom}
                      dragConstraints={{
                        left: -pan.x,
                        right: pan.x,
                        top: -pan.y,
                        bottom: pan.y,
                      }}
                      dragElastic={0.08}
                      dragMomentum={false}
                      animate={{
                        scale: zoom && present ? 2 : 1,
                        ...(!zoom || !present ? { x: 0, y: 0 } : {}),
                      }}
                      transition={reduce ? { duration: 0 } : IMAGE_MORPH_TRANSITION}
                      onAnimationComplete={() => {
                        if (!zoom) setZoomingOut(false);
                      }}
                      onPointerDown={(event) => {
                        event.preventDefault();
                        if (!zoom && event.isPrimary) {
                          swipe.current = { x: event.clientX, y: event.clientY };
                        }
                      }}
                      onPointerUp={(event) => {
                        const start = swipe.current;
                        swipe.current = null;
                        if (!start || zoom) return;
                        const dx = event.clientX - start.x;
                        const dy = event.clientY - start.y;
                        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
                          onSwipe(dx < 0 ? 1 : -1);
                        }
                      }}
                      onPointerCancel={() => {
                        swipe.current = null;
                      }}
                      className="block h-full w-full select-none object-contain"
                      style={{
                        x,
                        y,
                        touchAction: zoom ? "none" : "pan-y",
                        cursor: zoom ? "grab" : undefined,
                      }}
                    />
                  </motion.div>
                )}
              </SlidePresenceGate>
            </AnimatePresence>
          </div>

          {failed && (
            <p
              role="status"
              className="absolute inset-0 flex items-center justify-center bg-neutral-900 p-4 text-center text-sm text-white"
            >
              {t("loadError")}
            </p>
          )}
        </motion.div>
      </div>

      <motion.button
        type="button"
        data-slot="image-viewer-zoom"
        aria-label={zoom ? t("zoomOut") : t("zoomIn")}
        aria-pressed={zoom}
        aria-describedby={panHelp}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: reduce ? 0.12 : 0.2, ease: EASE_OUT }}
        onKeyDown={(event) => {
          if (!zoom) return;
          const dx = event.key === "ArrowLeft" ? -40 : event.key === "ArrowRight" ? 40 : 0;
          const dy = event.key === "ArrowUp" ? -40 : event.key === "ArrowDown" ? 40 : 0;
          if (!dx && !dy) return;
          event.preventDefault();
          event.stopPropagation();
          x.set(Math.max(-pan.x, Math.min(pan.x, x.get() + dx)));
          y.set(Math.max(-pan.y, Math.min(pan.y, y.get() + dy)));
        }}
        onClick={() => {
          if (zoom) {
            if (!reduce) setZoomingOut(true);
            setZoom(false);
          } else {
            x.set(0);
            y.set(0);
            setZoomingOut(false);
            setZoom(true);
          }
        }}
        className={cn(controlClass, "absolute right-3 bottom-3 bg-black/60")}
      >
        {zoom ? (
          <MinusIcon className="size-4.5" aria-hidden="true" />
        ) : (
          <PlusIcon className="size-4.5" aria-hidden="true" />
        )}
      </motion.button>
      <span id={panHelp} className="sr-only">
        {t("panHelp")}
      </span>
    </div>
  );
}
