import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { setupRouterSsrQueryIntegration } from "@tanstack/react-router-ssr-query";
import { flushSync } from "react-dom";
import { captureViewTransition, getActiveViewTransition } from "@blog/ui/motion/page-transition";
import {
  isPublicTransitionEligible,
  resolveSharedTarget,
  resolveViewTransitionDirection,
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
    defaultViewTransition: {
      types: ({ fromLocation, toLocation }) => {
        if (!isPublicTransitionEligible(fromLocation?.pathname ?? "", toLocation.pathname)) {
          return false;
        }
        const fromIndex = fromLocation?.state.__TSR_index ?? 0;
        return [resolveViewTransitionDirection(fromIndex, toLocation.state.__TSR_index), "fade"];
      },
    },
  });
  setupRouterSsrQueryIntegration({ router, queryClient });

  if (typeof document !== "undefined") {
    // 路由过渡会直接返回 `document.startViewTransition(...).updateCallbackDone`，快速连点或
    // 快速返回时它以 `AbortError` 拒绝。这里兜住它，并保证 DOM 提交一定发生。
    const startViewTransition = router.startViewTransition;
    router.startViewTransition = (fn) => {
      const fromPath = router.stores.resolvedLocation.get()?.pathname ?? "";
      const toPath = router.latestLocation.pathname;
      const eligible = isPublicTransitionEligible(fromPath, toPath);
      // 旧快照在 startViewTransition 之后才截取，先同步提交共享名，避免配对落空。
      if (eligible) flushSync(() => setSharedTarget(resolveSharedTarget(fromPath, toPath)));

      let updateRan = false;
      let started = false;
      const native = document.startViewTransition;
      document.startViewTransition = ((params: Parameters<typeof native>[0]) => {
        started = true;
        const transition = native.call(document, params);
        captureViewTransition(transition);
        void transition.finished
          .catch(() => {})
          .finally(() => {
            if (getActiveViewTransition() === null) setSharedTarget(null);
          });
        return transition;
      }) as typeof document.startViewTransition;

      let done: unknown;
      try {
        done = startViewTransition(async () => {
          updateRan = true;
          await fn();
        });
      } finally {
        document.startViewTransition = native;
      }

      if (eligible && !started) setSharedTarget(null);

      return Promise.resolve(done).catch((error: unknown) => {
        if (updateRan) return;
        if (!(error instanceof DOMException)) throw error;
        // 快照在提交前就被新导航抢占或中止：直接完成 DOM 提交，不让导航卡死。
        return fn();
      });
    };
  }

  return router;
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
