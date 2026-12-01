import { always } from "@antithesishq/bombadil";
import { isAction, type Range } from "@antithesishq/bombadil/actions";
import {
  actions,
  extract,
  weighted,
  type ActionTemplate,
  type Point,
} from "@antithesishq/bombadil/browser";
import { defaultActions } from "@antithesishq/bombadil/browser/defaults";
import { collectClickTargets } from "./shared.ts";

export {
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
  noConsoleErrors,
  noHttpErrorCodes,
} from "@antithesishq/bombadil/browser/defaults";
export {
  no_horizontal_overflow,
  no_legacy_glass_or_gsap,
  no_broken_images,
  non_empty_rendered_body,
  coss_theme_tokens_valid,
} from "./shared.ts";

function isExternalHref(href: string | null): boolean {
  if (!href) return false;
  const trimmed = href.trim();
  if (!/^https?:\/\//i.test(trimmed)) return false;
  try {
    return new URL(trimmed).hostname !== "127.0.0.1";
  } catch {
    return true;
  }
}

function pointOverlapsRect(
  pt: Point<Range>,
  rect: { left: number; right: number; top: number; bottom: number },
): boolean {
  const xMin = Array.isArray(pt.x) ? pt.x[0] : pt.x;
  const xMax = Array.isArray(pt.x) ? pt.x[1] : pt.x;
  const yMin = Array.isArray(pt.y) ? pt.y[0] : pt.y;
  const yMax = Array.isArray(pt.y) ? pt.y[1] : pt.y;
  return (
    xMax >= rect.left - 4 &&
    xMin <= rect.right + 4 &&
    yMax >= rect.top - 4 &&
    yMin <= rect.bottom + 4
  );
}

const publicSignals = extract((state) => {
  const doc = state.document;
  const win = state.window as Window & { __TSR_HYDRATION_PENDING__?: boolean };
  const pathname = win.location.pathname;
  const bodyText = doc.body?.innerText || "";
  const isDark = doc.documentElement.classList.contains("dark");
  const themeBtn = doc.getElementById("theme-toggle");
  const themeToggleSynced = !themeBtn || themeBtn.getAttribute("aria-pressed") === String(isDark);
  const progress = doc.querySelector<HTMLElement>('[data-slot="scroll-progress"]');
  const progressRect = progress?.getBoundingClientRect();
  const scrollProgressSafe =
    !progress ||
    (win.getComputedStyle(progress).pointerEvents === "none" &&
      (progressRect?.right ?? 0) <= (win.innerWidth || 0) + 2);
  const closedPanels = Array.from(
    doc.querySelectorAll<HTMLElement>('[data-slot="collapsible-panel"][data-closed]'),
  );
  const closedPanelsInert = closedPanels.every(
    (panel) => panel.inert === true && win.getComputedStyle(panel).pointerEvents === "none",
  );
  const vw = win.innerWidth || 0;
  const projectLinks = Array.from(doc.querySelectorAll<HTMLElement>("[data-project-link]"));
  const projectLinksSafeAndContained = projectLinks.every((el) => {
    const rect = el.getBoundingClientRect();
    if (rect.right > vw + 2) return false;
    const truncateSpan = el.querySelector<HTMLElement>(".truncate");
    if (!truncateSpan) return false;
    const spanStyle = win.getComputedStyle(truncateSpan);
    const spanRect = truncateSpan.getBoundingClientRect();
    if (
      spanStyle.textOverflow !== "ellipsis" ||
      spanStyle.whiteSpace !== "nowrap" ||
      spanRect.height > 24 ||
      spanRect.width > 96
    ) {
      return false;
    }
    if (vw >= 1024) {
      const firstChild = el.parentElement?.firstElementChild;
      if (!firstChild) return false;
      const firstChildRect = firstChild.getBoundingClientRect();
      if (Math.abs(rect.top - firstChildRect.top) > 8) {
        return false;
      }
    }
    if (el.tagName === "A") {
      const rawHref = (el.getAttribute("href") || "").trim().toLowerCase();
      if (
        rawHref.startsWith("javascript:") ||
        rawHref.startsWith("vbscript:") ||
        rawHref.startsWith("data:")
      ) {
        return false;
      }
    }
    return true;
  });
  const externalLinkRects = Array.from(
    doc.querySelectorAll<HTMLAnchorElement>('a[data-project-link][href], a[target="_blank"][href]'),
  )
    .filter((anchor) => isExternalHref(anchor.getAttribute("href")))
    .map((anchor) => anchor.getBoundingClientRect())
    .filter(({ width, height }) => width > 0 && height > 0)
    .map(({ left, right, top, bottom }) => ({ left, right, top, bottom }));
  return {
    pathname,
    ready: doc.readyState === "complete",
    hydrated: win.__TSR_HYDRATION_PENDING__ === false,
    isNotFound: doc.readyState === "complete" && bodyText.includes("页面未找到"),
    isAdminLeak: pathname.startsWith("/admin"),
    chatInputFocused: doc.activeElement?.id === "agent-chat-input",
    themeToggleSynced,
    scrollProgressSafe,
    closedPanelsInert,
    projectLinksSafeAndContained,
    externalLinkRects,
  };
});

const publicTargets = extract((state) =>
  collectClickTargets(
    state.document,
    state.window,
    [
      'nav[aria-label="主导航"] a',
      "#theme-toggle",
      "#menu-toggle",
      "#tag-filters button",
      '[data-slot="segmented-control-item"]',
      ".gallery-card",
      "#lightbox-close",
      "#lightbox-next",
      "#filter-toggle",
      "#type-filters button",
      "#year-filters button",
      "#agent-chat-fab",
      "#agent-chat-history",
      "#agent-chat-close",
      "main a[href^='/']",
    ].join(", "),
  ),
);

export const navigation_never_hits_404 = always(() => !publicSignals.current.isNotFound);

export const stays_on_public_routes = always(() => !publicSignals.current.isAdminLeak);

export const theme_toggle_aria_matches_dom = always(
  () =>
    !publicSignals.current.ready ||
    !publicSignals.current.hydrated ||
    publicSignals.current.themeToggleSynced,
);

export const scroll_progress_non_blocking = always(
  () => !publicSignals.current.ready || publicSignals.current.scrollProgressSafe,
);

export const closed_collapsible_blocks_pointer = always(
  () => !publicSignals.current.ready || publicSignals.current.closedPanelsInert,
);

export const project_links_safe_and_contained = always(
  () => !publicSignals.current.ready || publicSignals.current.projectLinksSafeAndContained,
);

const safeDefaultActions = defaultActions.filter((action) => {
  if (isAction(action, "PressKey") && publicSignals.current.chatInputFocused) {
    // 防止在聊天输入框聚焦时敲击 Enter 连续提交触发 /api/ai/chat 10次/分钟 限流
    return false;
  }
  if (isAction(action, "Click") || isAction(action, "DoubleClick")) {
    const target = isAction(action, "Click") ? action.Click : action.DoubleClick;
    const fp = target.fingerprint;
    const pt = target.point;
    // 防止随机探索连续高频点击 /api/ai/chat 发送键触及 10次/分钟 限流
    if (fp.id === "agent-chat-send") return false;
    if (isExternalHref(fp.href)) return false;
    if (publicSignals.current.externalLinkRects.some((rect) => pointOverlapsRect(pt, rect))) {
      return false;
    }
  }
  return true;
});

const targetedPublicActions = actions((): ActionTemplate[] => {
  const list = publicTargets.current;
  if (list.length === 0) return ["Wait"];
  return list.map((item) => ({
    Click: {
      fingerprint: item.fingerprint,
      point: item.point,
    },
  }));
});

const responsiveViewports = actions((): ActionTemplate[] => [
  { SetViewport: { width: 1280, height: 800 } },
  { SetViewport: { width: 375, height: 812 } },
]);

export const publicExploration = weighted([
  [10, safeDefaultActions],
  [5, targetedPublicActions],
  [1, responsiveViewports],
]);
