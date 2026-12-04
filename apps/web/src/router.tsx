import { QueryClient } from "@tanstack/react-query";
import { createRouter, type AnyRouter } from "@tanstack/react-router";
import { setupRouterSsrQueryIntegration } from "@tanstack/react-router-ssr-query";
import {
  isPublicTransitionEligible,
  parseDetailTargetKey,
  setSharedTarget,
} from "./lib/route-transition";
import { routeTree } from "./routeTree.gen";

export function getRouter() {
  // One client per router: Start creates a router for each SSR request, so a
  // process-wide client would leak one reader's cached data into another's HTML.
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
      },
    },
  });
  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    defaultPreload: "intent",
    defaultPreloadStaleTime: 0,
  });
  setupRouterSsrQueryIntegration({ router, queryClient });
  installPublicViewTransition(router);
  return router;
}

const MAIN_SLOT = '[data-slot="public-main"]';
const MAIN_NAME = "page-transition";
const STACK_MS = 500;
const REDUCED_MS = 120;
// Animate UI `ease.resize`：进场落定与旧页后退共用同一条曲线。
const STACK_EASE = "cubic-bezier(0.4, 0, 0.1, 1)";

type MainFrame = { top: number; bottom: number };

/** 主列在自身坐标系里可见的上下边界，用来算 stack 的位移距离与缩放原点。 */
function frameOf(element: HTMLElement): MainFrame {
  const rect = element.getBoundingClientRect();
  const top = Math.min(Math.max(0, -rect.top), rect.height);
  return { top, bottom: Math.max(top, Math.min(rect.height, window.innerHeight - rect.top)) };
}

function play(pseudoElement: string, keyframes: Keyframe[], duration: number) {
  return document.documentElement.animate(keyframes, {
    pseudoElement,
    duration,
    easing: STACK_EASE,
    fill: "both",
  });
}

/**
 * Animate UI `stack`：新页从下方落到旧页上，旧页缩小后退并压暗；回程时新页从上方落回。
 * 只驱动主列的快照，侧栏与底部 Dock 随新页立刻就位。
 */
function playStack(transition: ViewTransition, leaving: MainFrame | null, isBack: boolean) {
  void transition.ready
    .then(() => {
      const main = document.querySelector<HTMLElement>(MAIN_SLOT);
      const after = main ? frameOf(main) : leaving;
      if (!after) return;
      const exit = leaving ?? after;
      const offset = (isBack ? -1 : 1) * (after.bottom - after.top);
      const animations = window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? [
            play(
              `::view-transition-old(${MAIN_NAME})`,
              [{ opacity: 1 }, { opacity: 0 }],
              REDUCED_MS,
            ),
            play(
              `::view-transition-new(${MAIN_NAME})`,
              [{ opacity: 0 }, { opacity: 1 }],
              REDUCED_MS,
            ),
          ]
        : [
            play(
              `::view-transition-old(${MAIN_NAME})`,
              [
                { transform: "none", opacity: 1 },
                {
                  transform: "scale(0.94)",
                  transformOrigin: `50% ${(exit.top + exit.bottom) / 2}px`,
                  opacity: 0.6,
                },
              ],
              STACK_MS,
            ),
            play(
              `::view-transition-new(${MAIN_NAME})`,
              [{ transform: `translateY(${offset}px)` }, { transform: "none" }],
              STACK_MS,
            ),
          ];
      void transition.finished.finally(() => {
        for (const animation of animations) animation.cancel();
      });
    })
    .catch(() => {});
}

/**
 * 接管路由切换的 View Transition：只在访客展示面启用，并把标记、共享目标清理与
 * AbortError 兜底都收在这一个边界上（浏览器快速 Back / 连点卡片时 update 回调可能从未执行）。
 */
function installPublicViewTransition(router: AnyRouter) {
  if (typeof document === "undefined") return;

  let fromPath = router.state.location.pathname;
  let isBack = false;
  let activeTransition: ViewTransition | null = null;

  router.subscribe("onBeforeNavigate", ({ fromLocation, toLocation }) => {
    fromPath = fromLocation?.pathname ?? fromPath;
    const fromIndex = fromLocation?.state?.__TSR_index;
    const toIndex = toLocation.state?.__TSR_index;
    isBack = typeof fromIndex === "number" && typeof toIndex === "number" && toIndex < fromIndex;
    // 浏览器 Back 或面包屑回首页时，让首页对应卡片重新挂上共享过渡名，反向收拢。
    const fromKey = parseDetailTargetKey(fromPath);
    if (fromKey && toLocation.pathname === "/") setSharedTarget(fromKey);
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

    const main = document.querySelector<HTMLElement>(MAIN_SLOT);
    const leaving = main ? frameOf(main) : null;
    root.dataset.pageTransition = "";
    let updateRan = false;
    const transition = document.startViewTransition(() => {
      updateRan = true;
      return fn();
    });
    activeTransition = transition;

    const settle = () => {
      if (activeTransition !== transition) return;
      activeTransition = null;
      delete root.dataset.pageTransition;
      setSharedTarget(null);
    };
    playStack(transition, leaving, isBack);
    void transition.finished.then(settle, settle);

    return transition.updateCallbackDone.catch((error: unknown) => {
      // 被新导航抢占时 update 回调可能从未执行，直接提交 DOM，避免路由卡死或抛未捕获异常。
      if (!updateRan && error instanceof DOMException && error.name === "AbortError") {
        return fn();
      }
      throw error;
    });
  };
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
