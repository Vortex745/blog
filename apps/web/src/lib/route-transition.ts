import { EASE_STACK_CSS } from "@blog/ui/motion/ease";
import type { AnyRouter } from "@tanstack/react-router";
import { useSyncExternalStore } from "react";

const DETAIL_PATHNAME = /^\/(articles|projects)\/([^/]+?)\/?$/;
const MAIN_SLOT = '[data-slot="public-main"]';
const LAYOUT_SLOT = '[data-slot="public-layout"]';
const MAIN_NAME = "page-transition";
const DESKTOP_MEDIA = "(min-width: 64rem)";
const STACK_MS = 360;
const REDUCED_MS = 120;
const STACK_ENTER_PX = 32;
const STACK_RECEDE_PX = 8;
const STACK_OLD_SCALE = 0.96;
const STACK_NEW_SCALE = 0.985;

export type MainRect = {
  left: number;
  top: number;
  width: number;
  height: number;
};

export type StageGeometryInput = {
  leaving: MainRect | null;
  entering: MainRect;
  viewportHeight: number;
  isBack: boolean;
};

export type StageGeometry = {
  left: number;
  top: number;
  width: number;
  height: number;
  enterOffsetY: number;
  newRestY: number;
  oldOffsetX: number;
  oldOffsetY: number;
  oldOriginY: number;
};

export type NavigationIntent =
  | { kind: "card"; key: string }
  | { kind: "breadcrumb"; key: string }
  | { kind: "dock" }
  | null;

export type TransitionMode = "stack" | "shared";

export type ResolvedNavigation = {
  eligible: boolean;
  mode: TransitionMode;
  sharedKey: string | null;
};

function safeDecodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

export function buildDetailTargetKey(kind: "article" | "project", slug: string): string {
  return `${kind}-${slug}`;
}

export function parseDetailTargetKey(pathname: string): string | null {
  const matched = DETAIL_PATHNAME.exec(pathname.split(/[?#]/, 1)[0]);
  if (!matched) return null;
  const kind = matched[1] === "articles" ? "article" : "project";
  return buildDetailTargetKey(kind, safeDecodeSegment(matched[2]));
}

export function isPublicTransitionEligible(fromPath: string, toPath: string): boolean {
  if (!fromPath || fromPath === toPath) return false;
  if (fromPath.startsWith("/admin") || toPath.startsWith("/admin")) return false;
  if (fromPath.endsWith("/new") || toPath.endsWith("/new")) return false;
  return true;
}

function isHomeSearchCompatible(detailKey: string, toSearchType?: string): boolean {
  if (!toSearchType) return true;
  if (detailKey.startsWith("article-")) return toSearchType === "article";
  if (detailKey.startsWith("project-")) return toSearchType === "project";
  return true;
}

/**
 * Locks stage geometry to the viewport height so short, tall, and scrolled pages clip the same way,
 * while the incoming card only travels a short fixed offset instead of the whole stage.
 */
export function computeStageGeometry({
  leaving,
  entering,
  viewportHeight,
  isBack,
}: StageGeometryInput): StageGeometry {
  const stageTop = Math.max(0, entering.top);
  const stageHeight = Math.max(1, viewportHeight - stageTop);
  const newRestY = entering.top - stageTop;
  const enterOffsetY = (isBack ? -1 : 1) * STACK_ENTER_PX;

  const oldTop = leaving ? leaving.top : entering.top;
  const oldHeight = leaving ? leaving.height : entering.height;
  const oldOffsetX = leaving ? leaving.left - entering.left : 0;
  const oldOffsetY = oldTop - stageTop;
  const visTop = Math.max(0, stageTop - oldTop);
  const visBottom = Math.max(visTop, Math.min(oldHeight, viewportHeight - oldTop));
  const oldOriginY = (visTop + visBottom) / 2;

  return {
    left: entering.left,
    top: stageTop,
    width: entering.width,
    height: stageHeight,
    enterOffsetY,
    newRestY,
    oldOffsetX,
    oldOffsetY,
    oldOriginY,
  };
}

export function createTransitionCoordinator() {
  let sharedTarget: string | null = null;
  let pendingIntent: NavigationIntent = null;
  const listeners = new Set<() => void>();

  function setSharedTargetValue(next: string | null) {
    if (sharedTarget === next) return;
    sharedTarget = next;
    for (const listener of listeners) listener();
  }

  return {
    getSharedTarget: () => sharedTarget,
    subscribeSharedTarget(onStoreChange: () => void) {
      listeners.add(onStoreChange);
      return () => {
        listeners.delete(onStoreChange);
      };
    },
    markCardNavigation(key: string | null) {
      pendingIntent = key ? { kind: "card", key } : null;
      setSharedTargetValue(key);
    },
    markBreadcrumbNavigation(key: string | null) {
      pendingIntent = key ? { kind: "breadcrumb", key } : null;
    },
    markDockNavigation() {
      pendingIntent = { kind: "dock" };
      setSharedTargetValue(null);
    },
    clearSharedTarget() {
      pendingIntent = null;
      setSharedTargetValue(null);
    },
    resolveNavigation({
      fromPath,
      toPath,
      toSearchType,
      isBack,
    }: {
      fromPath: string;
      toPath: string;
      toSearchType?: string;
      isBack: boolean;
    }): ResolvedNavigation {
      const intent = pendingIntent;
      pendingIntent = null;

      if (!isPublicTransitionEligible(fromPath, toPath)) {
        setSharedTargetValue(null);
        return { eligible: false, mode: "stack", sharedKey: null };
      }

      const fromDetail = parseDetailTargetKey(fromPath);
      const toDetail = parseDetailTargetKey(toPath);

      let mode: TransitionMode = "stack";
      let sharedKey: string | null = null;

      if (intent?.kind === "dock") {
        mode = "stack";
      } else if (
        fromPath === "/" &&
        toDetail !== null &&
        intent?.kind === "card" &&
        intent.key === toDetail
      ) {
        mode = "shared";
        sharedKey = toDetail;
      } else if (
        fromDetail !== null &&
        toPath === "/" &&
        ((intent?.kind === "breadcrumb" && intent.key === fromDetail) ||
          (intent === null && isBack)) &&
        isHomeSearchCompatible(fromDetail, toSearchType)
      ) {
        mode = "shared";
        sharedKey = fromDetail;
      }

      setSharedTargetValue(sharedKey);
      return { eligible: true, mode, sharedKey };
    },
  };
}

const coordinator = createTransitionCoordinator();
let activeTransition: ViewTransition | null = null;

export function markCardNavigation(key: string | null) {
  coordinator.markCardNavigation(key);
}

export function markBreadcrumbNavigation(key: string | null) {
  coordinator.markBreadcrumbNavigation(key);
}

export function markDockNavigation() {
  coordinator.markDockNavigation();
}

export function clearTransitionMarkers() {
  activeTransition = null;
  coordinator.clearSharedTarget();
  if (typeof document !== "undefined") {
    delete document.documentElement.dataset.pageTransition;
    delete document.documentElement.dataset.sharedTransition;
  }
}

export function useSharedTargetKey() {
  return useSyncExternalStore(
    coordinator.subscribeSharedTarget,
    coordinator.getSharedTarget,
    () => null,
  );
}

export type SharedTransitionVariant = "card" | "cover";

/** Marks a card or cover for CSS-scoped `pt-card` / `pt-cover` pairing under `:root[data-shared-transition]`. */
export function sharedTransitionProps(active: boolean, variant: SharedTransitionVariant) {
  if (!active) return undefined;
  return { "data-vt-shared": variant };
}

function activeStageElement(): HTMLElement | null {
  if (window.matchMedia(DESKTOP_MEDIA).matches) {
    return document.querySelector<HTMLElement>(MAIN_SLOT);
  }
  return (
    document.querySelector<HTMLElement>(LAYOUT_SLOT) ??
    document.querySelector<HTMLElement>(MAIN_SLOT)
  );
}

function readStageRect(): MainRect | null {
  const element = activeStageElement();
  if (!element) return null;
  const rect = element.getBoundingClientRect();
  return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
}

function translatePrefix(x: number, y: number): string {
  const hasX = Math.abs(x) > 0.1;
  const hasY = Math.abs(y) > 0.1;
  if (!hasX && !hasY) return "";
  if (hasX && hasY) return `translate(${x}px, ${y}px)`;
  if (hasX) return `translateX(${x}px)`;
  return `translateY(${y}px)`;
}

function playPseudo(
  pseudoElement: string,
  keyframes: Keyframe[],
  duration: number,
  easing: string = EASE_STACK_CSS,
) {
  return document.documentElement.animate(keyframes, {
    pseudoElement,
    duration,
    easing,
    fill: "both",
  });
}

function playStackTransition(
  transition: ViewTransition,
  leaving: MainRect | null,
  isBack: boolean,
) {
  void transition.ready
    .then(() => {
      const entering = readStageRect() ?? leaving;
      if (!entering) return;

      const geometry = computeStageGeometry({
        leaving,
        entering,
        viewportHeight: window.innerHeight,
        isBack,
      });

      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const stageFrame: Keyframe = {
        width: `${geometry.width}px`,
        height: `${geometry.height}px`,
        transform: `translate(${geometry.left}px, ${geometry.top}px)`,
      };
      const oldMove = translatePrefix(geometry.oldOffsetX, geometry.oldOffsetY);
      const recedeY = geometry.enterOffsetY > 0 ? -STACK_RECEDE_PX : STACK_RECEDE_PX;
      const newRest =
        Math.abs(geometry.newRestY) > 0.1 ? `translateY(${geometry.newRestY}px)` : "none";

      const animations = reduced
        ? [
            playPseudo(
              `::view-transition-group(${MAIN_NAME})`,
              [stageFrame, stageFrame],
              REDUCED_MS,
              "linear",
            ),
            playPseudo(
              `::view-transition-old(${MAIN_NAME})`,
              [
                { transform: oldMove || "none", opacity: 1 },
                { transform: oldMove || "none", opacity: 0 },
              ],
              REDUCED_MS,
            ),
            playPseudo(
              `::view-transition-new(${MAIN_NAME})`,
              [
                { transform: newRest, opacity: 0 },
                { transform: newRest, opacity: 1 },
              ],
              REDUCED_MS,
            ),
          ]
        : [
            playPseudo(
              `::view-transition-group(${MAIN_NAME})`,
              [stageFrame, stageFrame],
              STACK_MS,
              "linear",
            ),
            playPseudo(
              `::view-transition-old(${MAIN_NAME})`,
              [
                { transform: oldMove || "none", opacity: 1 },
                {
                  transform: `${oldMove ? `${oldMove} ` : ""}translateY(${recedeY}px) scale(${STACK_OLD_SCALE})`,
                  transformOrigin: `50% ${geometry.oldOriginY}px`,
                  opacity: 0.6,
                },
              ],
              STACK_MS,
            ),
            playPseudo(
              `::view-transition-new(${MAIN_NAME})`,
              [
                {
                  transform: `translateY(${geometry.newRestY + geometry.enterOffsetY}px) scale(${STACK_NEW_SCALE})`,
                  opacity: 0,
                },
                {
                  transform: `translateY(${geometry.newRestY}px) scale(1)`,
                  opacity: 1,
                },
              ],
              STACK_MS,
            ),
          ];

      void transition.finished.finally(() => {
        for (const animation of animations) animation.cancel();
      });
    })
    .catch(() => {});
}

export function installPublicViewTransition(router: AnyRouter) {
  if (typeof document === "undefined") return;

  let fromPath = router.state.location.pathname;
  let isBack = false;
  let transitionMode: TransitionMode = "stack";

  router.subscribe("onBeforeNavigate", ({ fromLocation, toLocation }) => {
    fromPath = fromLocation?.pathname ?? fromPath;
    const fromIndex = fromLocation?.state?.__TSR_index;
    const toIndex = toLocation.state?.__TSR_index;
    isBack = typeof fromIndex === "number" && typeof toIndex === "number" && toIndex < fromIndex;

    const searchRecord = toLocation.search as Record<string, unknown> | undefined;
    const toSearchType = typeof searchRecord?.type === "string" ? searchRecord.type : undefined;
    const resolved = coordinator.resolveNavigation({
      fromPath,
      toPath: toLocation.pathname,
      toSearchType,
      isBack,
    });
    transitionMode = resolved.mode;
  });

  router.startViewTransition = (fn) => {
    const requested = router.shouldViewTransition;
    router.shouldViewTransition = undefined;
    const root = document.documentElement;
    if (
      requested === false ||
      typeof document.startViewTransition !== "function" ||
      root.dataset.beuiVt !== undefined ||
      !isPublicTransitionEligible(fromPath, router.latestLocation.pathname)
    ) {
      return fn();
    }

    const leaving = readStageRect();
    root.dataset.pageTransition = "";
    if (transitionMode === "shared") root.dataset.sharedTransition = "";
    else delete root.dataset.sharedTransition;

    let updateRan = false;
    const transition = document.startViewTransition(() => {
      updateRan = true;
      return fn();
    });
    activeTransition = transition;

    const settle = () => {
      if (activeTransition !== transition) return;
      activeTransition = null;
      transitionMode = "stack";
      delete root.dataset.pageTransition;
      delete root.dataset.sharedTransition;
      coordinator.clearSharedTarget();
    };
    playStackTransition(transition, leaving, isBack);
    void transition.finished.then(settle, settle);

    return transition.updateCallbackDone.catch((error: unknown) => {
      // TanStack Router does not recover pre-callback AbortError when a rapid navigation preempts an active ViewTransition.
      if (!updateRan && error instanceof DOMException && error.name === "AbortError") {
        return fn();
      }
      throw error;
    });
  };
}
