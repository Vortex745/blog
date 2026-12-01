import { always } from "@antithesishq/bombadil";
import { isAction } from "@antithesishq/bombadil/actions";
import { actions, extract, weighted, type ActionTemplate } from "@antithesishq/bombadil/browser";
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

const EXCLUDED_ADMIN_BUTTON_TEXTS = ["退出登录", "重置", "执行润色", "删除"];

function isAllowedAdminHref(href: string | null): boolean {
  if (href === null || href.startsWith("#")) return true;
  try {
    const parsed = new URL(href, "http://127.0.0.1");
    return parsed.origin === "http://127.0.0.1" && parsed.pathname.startsWith("/admin");
  } catch {
    return false;
  }
}

const MARKDOWN_TEXTAREA_IDS = new Set(["a-content", "p-desc", "philosophy-content"]);

const adminSignals = extract((state) => {
  const doc = state.document;
  const win = state.window;
  const pathname = win.location.pathname;
  const ready = doc.readyState === "complete";
  const hasSidebar = doc.querySelector('[data-slot="sidebar"]') !== null;
  const hasSidebarTrigger = doc.querySelector('[data-slot="sidebar-trigger"]') !== null;
  const activeEl = doc.activeElement as HTMLTextAreaElement | null;
  const markdownAreaFocused = Boolean(
    activeEl &&
    MARKDOWN_TEXTAREA_IDS.has(activeEl.id) &&
    activeEl.tagName === "TEXTAREA" &&
    !activeEl.readOnly,
  );
  const openDialogs = Array.from(
    doc.querySelectorAll<HTMLElement>('[data-slot="dialog-popup"][data-open]'),
  );
  const dialogOverflow = openDialogs.some(
    (dialog) => dialog.clientWidth > 0 && dialog.scrollWidth > dialog.clientWidth + 2,
  );
  const previews = Array.from(doc.querySelectorAll<HTMLElement>("[data-markdown-preview]"));
  const previewOverflow = previews.some(
    (preview) => preview.clientWidth > 0 && preview.scrollWidth > preview.clientWidth + 2,
  );
  const previewModeToolbarValid = Array.from(
    doc.querySelectorAll<HTMLElement>('[data-editor-mode="preview"][aria-pressed="true"]'),
  ).every((modeBtn) => {
    const toolbar = modeBtn.closest('[data-slot="toolbar"]');
    if (!toolbar) return true;
    return Array.from(toolbar.querySelectorAll<HTMLButtonElement>("[data-action]")).every(
      (btn) => btn.disabled || btn.getAttribute("aria-disabled") === "true",
    );
  });
  const exitLinkRects = Array.from(doc.querySelectorAll('a[href="/"]'), (link) =>
    link.getBoundingClientRect(),
  )
    .filter(({ width, height }) => width > 0 && height > 0)
    .map(({ left, right, top, bottom }) => ({ left, right, top, bottom }));
  return {
    pathname,
    ready,
    isLoginRedirect: pathname.startsWith("/admin/login"),
    hasSidebarControl: hasSidebar || hasSidebarTrigger,
    markdownAreaFocused,
    dialogOverflow,
    previewOverflow,
    previewModeToolbarValid,
    exitLinkRects,
  };
});

const adminTargets = extract((state) =>
  collectClickTargets(
    state.document,
    state.window,
    [
      '[data-slot="sidebar"] a[href^="/admin"]',
      '[data-slot="sidebar-trigger"]',
      'main a[href^="/admin"]',
      '#admin-dashboard [role="tab"]',
      "#admin-dashboard [data-donut-legend]",
      "#admin-dashboard [data-bar-column]",
      "#btn-refresh-dashboard",
      "#btn-add",
      "#btn-cancel",
      "#btn-toggle-content-image",
      "#btn-preview-article",
      "#btn-preview-project",
      "[data-preview-viewport]",
      "[data-preview-theme-toggle]",
      '[data-slot="dialog-popup"] [aria-label="Close"]',
      '[data-slot="tabs-tab"]',
      '[data-action="edit"]',
      "[data-editor-mode]",
      '[data-slot="toolbar"] [data-action]',
      '[aria-label^="插入 "][aria-label$=" 表格"]',
    ].join(", "),
    (el) => EXCLUDED_ADMIN_BUTTON_TEXTS.some((text) => (el.textContent || "").includes(text)),
  ),
);

export const admin_stays_authenticated = always(() => !adminSignals.current.isLoginRedirect);

export const admin_sidebar_always_accessible = always(
  () => !adminSignals.current.ready || adminSignals.current.hasSidebarControl,
);

export const admin_dialog_no_horizontal_overflow = always(
  () => !adminSignals.current.ready || !adminSignals.current.dialogOverflow,
);

export const admin_markdown_preview_consistent = always(
  () =>
    !adminSignals.current.ready ||
    (!adminSignals.current.previewOverflow && adminSignals.current.previewModeToolbarValid),
);

const EXTERNAL_FETCH_INPUT_IDS = new Set([
  "llm-base-url",
  "llm-api-key",
  "p-github",
  "gallery-url-input",
  "image-url-input",
]);

const safeAdminDefaults = defaultActions.filter((action) => {
  if (isAction(action, "TypeText")) {
    return adminSignals.current.markdownAreaFocused;
  }
  if (isAction(action, "Click")) {
    const fp = action.Click.fingerprint;
    const pt = action.Click.point;
    if (
      adminSignals.current.exitLinkRects.some(
        ({ left, right, top, bottom }) =>
          pt.x >= left - 4 && pt.x <= right + 4 && pt.y >= top - 4 && pt.y <= bottom + 4,
      )
    ) {
      return false;
    }
    if (
      fp.id === "admin-logout" ||
      fp.id === "btn-reset" ||
      fp.id === "btn-polish" ||
      fp.id === "btn-polish-project" ||
      fp.id === "btn-save-llm" ||
      fp.id === "btn-add-url" ||
      fp.id === "btn-insert-url" ||
      fp.id === "btn-github-fill" ||
      EXTERNAL_FETCH_INPUT_IDS.has(fp.id ?? "")
    ) {
      return false;
    }
    if (fp.textContent && EXCLUDED_ADMIN_BUTTON_TEXTS.some((t) => fp.textContent?.includes(t))) {
      return false;
    }
    if (
      !isAllowedAdminHref(fp.href) ||
      fp.accessibleName?.includes("返回网站") ||
      fp.accessibleName?.includes("访问前台") ||
      fp.textContent?.includes("返回网站") ||
      fp.textContent?.includes("访问前台")
    ) {
      return false;
    }
  }
  return true;
});

const targetedAdminActions = actions((): ActionTemplate[] => {
  const list = adminTargets.current;
  if (list.length === 0) return ["Wait"];
  return list.map((item) => ({
    Click: {
      fingerprint: item.fingerprint,
      point: item.point,
    },
  }));
});

const adminViewports = actions((): ActionTemplate[] => [
  { SetViewport: { width: 1280, height: 800 } },
  { SetViewport: { width: 375, height: 812 } },
]);

export const adminExploration = weighted([
  [8, safeAdminDefaults],
  [6, targetedAdminActions],
  [1, adminViewports],
]);
