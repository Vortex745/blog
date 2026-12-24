import { useCallback, useRef, useSyncExternalStore } from "react";
import { Card, CardPanel } from "@blog/ui/ui/card";

export type ArticleTocItem = {
  depth: number;
  id: string;
  text: string;
};

export function resolveActiveHeadingId(input: {
  items: readonly ArticleTocItem[];
  tops: ReadonlyMap<string, number>;
  scrollY: number;
  maxScrollY: number;
  activeOffsetPx?: number;
}): string {
  const { items, tops, scrollY, maxScrollY, activeOffsetPx = 96 } = input;
  if (items.length === 0) return "";

  if (maxScrollY > 0 && scrollY >= maxScrollY - 8) {
    for (let index = items.length - 1; index >= 0; index -= 1) {
      const item = items[index]!;
      const top = tops.get(item.id);
      if (typeof top === "number" && Number.isFinite(top)) {
        return item.id;
      }
    }
    return items[items.length - 1]!.id;
  }

  let activeId = "";
  for (const item of items) {
    const top = tops.get(item.id);
    if (typeof top === "number" && Number.isFinite(top) && top <= activeOffsetPx) {
      activeId = item.id;
    }
  }
  return activeId || items[0]!.id;
}

function subscribeTocScroll(onStoreChange: () => void) {
  window.addEventListener("scroll", onStoreChange, { passive: true });
  window.addEventListener("resize", onStoreChange, { passive: true });
  window.addEventListener("hashchange", onStoreChange);
  return () => {
    window.removeEventListener("scroll", onStoreChange);
    window.removeEventListener("resize", onStoreChange);
    window.removeEventListener("hashchange", onStoreChange);
  };
}

function scrollLinkIntoNavView(nav: HTMLElement, node: HTMLElement): void {
  if (nav.scrollHeight <= nav.clientHeight) return;

  const itemTop = node.offsetTop;
  const itemBottom = itemTop + node.offsetHeight;
  const viewTop = nav.scrollTop;
  const viewBottom = viewTop + nav.clientHeight;
  const padding = 12;

  if (itemTop < viewTop + padding) {
    nav.scrollTop = Math.max(0, itemTop - padding);
  } else if (itemBottom > viewBottom - padding) {
    nav.scrollTop = Math.min(
      nav.scrollHeight - nav.clientHeight,
      itemBottom - nav.clientHeight + padding,
    );
  }
}

export function ArticleTocCard({ items }: Readonly<{ items: readonly ArticleTocItem[] }>) {
  const navRef = useRef<HTMLElement | null>(null);

  const activeId = useSyncExternalStore(
    subscribeTocScroll,
    () => {
      if (items.length === 0) return "";
      const tops = new Map<string, number>();
      for (const item of items) {
        const element = document.getElementById(item.id);
        if (element) {
          tops.set(item.id, element.getBoundingClientRect().top);
        }
      }
      const maxScrollY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      return resolveActiveHeadingId({
        items,
        tops,
        scrollY: window.scrollY,
        maxScrollY,
      });
    },
    () => items[0]?.id ?? "",
  );

  const attachNavRef = useCallback((nav: HTMLElement | null) => {
    navRef.current = nav;
    if (!nav) return;
    const activeEl = nav.querySelector<HTMLElement>('a[aria-current="location"]');
    if (activeEl) {
      scrollLinkIntoNavView(nav, activeEl);
    }
  }, []);

  const keepActiveLinkInView = useCallback((node: HTMLAnchorElement | null) => {
    const nav = navRef.current;
    if (!node || !nav) return;
    scrollLinkIntoNavView(nav, node);
  }, []);

  if (items.length === 0) return null;

  return (
    <Card
      data-article-toc=""
      className="hidden lg:sticky lg:top-4 lg:flex lg:max-h-[calc(100dvh-2rem)] lg:flex-col"
    >
      <CardPanel className="flex min-h-0 flex-1 flex-col gap-2.5 p-3.5">
        <h2 className="relative shrink-0 pl-3 font-heading text-sm font-semibold tracking-tight text-foreground before:absolute before:top-1/2 before:left-0 before:h-4 before:w-1 before:-translate-y-1/2 before:rounded-full before:bg-[var(--public-accent)]">
          目录
        </h2>
        <nav
          ref={attachNavRef}
          aria-label="文章目录"
          className="toc-scroll relative flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto pr-0.5"
        >
          {items.map((heading) => {
            const isActive = heading.id === activeId;
            return (
              <a
                key={heading.id}
                ref={isActive ? keepActiveLinkInView : undefined}
                href={`#${heading.id}`}
                title={heading.text}
                aria-current={isActive ? "location" : undefined}
                className={`relative block shrink-0 rounded-lg py-1.5 pr-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  heading.depth >= 3
                    ? "pl-5.5 text-xs leading-[1.45]"
                    : "pl-3 text-[13px] leading-[1.45]"
                } ${
                  isActive
                    ? "bg-[var(--public-accent-soft)] font-medium text-foreground before:absolute before:top-1.5 before:bottom-1.5 before:left-1 before:w-0.5 before:rounded-full before:bg-[var(--public-accent)]"
                    : "text-muted-foreground hover:bg-[var(--public-accent-soft)] hover:text-foreground"
                }`}
              >
                <span className="line-clamp-2">{heading.text}</span>
              </a>
            );
          })}
        </nav>
      </CardPanel>
    </Card>
  );
}
