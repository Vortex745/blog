import { always } from "@antithesishq/bombadil";
import {
  extract,
  getFingerprint,
  type Fingerprint,
  type Point,
} from "@antithesishq/bombadil/browser";

export type ClickTarget = {
  fingerprint: Fingerprint;
  point: Point;
  label: string;
};

export function collectClickTargets(
  document: Document,
  window: Window,
  selector: string,
  excludeFn?: (el: HTMLElement) => boolean,
): ClickTarget[] {
  const vw = window.innerWidth || 0;
  const vh = window.innerHeight || 0;
  const results: ClickTarget[] = [];
  const elements = document.querySelectorAll<HTMLElement>(selector);

  for (const el of Array.from(elements)) {
    if (excludeFn?.(el)) continue;
    if ((el as HTMLButtonElement).disabled || el.getAttribute("aria-disabled") === "true") {
      continue;
    }
    const style = window.getComputedStyle(el);
    if (
      style.display === "none" ||
      style.visibility === "hidden" ||
      style.pointerEvents === "none"
    ) {
      continue;
    }
    const rect = el.getBoundingClientRect();
    if (rect.width < 4 || rect.height < 4) continue;
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    if (x < 1 || y < 1 || x >= vw - 1 || y >= vh - 1) continue;

    results.push({
      fingerprint: getFingerprint(el),
      point: { x, y },
      label: (el.textContent || el.getAttribute("aria-label") || el.tagName).trim().slice(0, 40),
    });
  }
  return results;
}

const layoutMetrics = extract((state) => {
  const doc = state.document;
  const win = state.window;
  const docEl = doc.documentElement;
  const isHtml = doc.contentType === "text/html";
  const rootStyle = docEl ? win.getComputedStyle(docEl) : null;
  const bodyStyle = doc.body ? win.getComputedStyle(doc.body) : null;
  const imgs = Array.from(doc.querySelectorAll<HTMLImageElement>("img"));
  const brokenImages = imgs
    .filter((img) => img.complete && Boolean(img.currentSrc) && img.naturalWidth === 0)
    .map((img) => img.currentSrc.slice(0, 80));

  return {
    ready: doc.readyState === "complete",
    isHtml,
    scrollWidth: docEl?.scrollWidth ?? 0,
    innerWidth: win.innerWidth ?? 0,
    bodyTextLength: (doc.body?.innerText || "").trim().length,
    hasLegacyClass:
      doc.querySelector(".glass, .apple-card, .prose-apple, .hero-opening, .agent-chat-panel") !==
      null,
    hasGsapGlobal: typeof (win as unknown as { gsap?: unknown }).gsap !== "undefined",
    brokenImages,
    tokensLoaded: Boolean(
      rootStyle &&
      rootStyle.getPropertyValue("--background").trim() &&
      rootStyle.getPropertyValue("--foreground").trim(),
    ),
    colorsDistinct: bodyStyle
      ? bodyStyle.backgroundColor !== "rgba(0, 0, 0, 0)" &&
        bodyStyle.backgroundColor !== bodyStyle.color
      : true,
  };
});

export const no_horizontal_overflow = always(
  () =>
    !layoutMetrics.current.ready ||
    !layoutMetrics.current.isHtml ||
    layoutMetrics.current.scrollWidth <= layoutMetrics.current.innerWidth + 2,
);

export const no_legacy_glass_or_gsap = always(
  () => !layoutMetrics.current.hasLegacyClass && !layoutMetrics.current.hasGsapGlobal,
);

export const no_broken_images = always(() => layoutMetrics.current.brokenImages.length === 0);

export const non_empty_rendered_body = always(
  () =>
    !layoutMetrics.current.ready ||
    !layoutMetrics.current.isHtml ||
    layoutMetrics.current.bodyTextLength > 0,
);

export const coss_theme_tokens_valid = always(
  () =>
    !layoutMetrics.current.ready ||
    !layoutMetrics.current.isHtml ||
    (layoutMetrics.current.tokensLoaded && layoutMetrics.current.colorsDistinct),
);
