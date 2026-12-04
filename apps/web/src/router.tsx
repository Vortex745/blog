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

/**
 * 接管路由切换的 View Transition：只在访客展示面启用，并把标记、共享目标清理与
 * AbortError 兜底都收在这一个边界上（浏览器快速 Back / 连点卡片时 update 回调可能从未执行）。
 */
function installPublicViewTransition(router: AnyRouter) {
  if (typeof document === "undefined") return;

  let fromPath = router.state.location.pathname;
  let activeTransition: ViewTransition | null = null;

  router.subscribe("onBeforeNavigate", ({ fromLocation, toLocation }) => {
    fromPath = fromLocation?.pathname ?? fromPath;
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
    void transition.ready.catch(() => {});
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
