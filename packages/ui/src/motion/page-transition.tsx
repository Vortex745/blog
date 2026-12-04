"use client";

import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { useReducedMotion } from "motion/react";
import * as React from "react";
import { EASE_DRAWER, EASE_OUT } from "./ease";

// 适配自 Animate UI `components-page-transition-tanstack-router`，只保留 fade 与共享元素形变。
const NAME = "page-transition";
const SHARED_SELECTOR = "[data-page-transition-shared]";
const SHARE_MS = 280;
const FADE_OUT_MS = 140;
const FADE_IN_MS = 240;
const REDUCED_MS = 120;

const STYLE = [
  ":root[data-page-transition]::view-transition-old(root){display:none}",
  ":root[data-page-transition]::view-transition-new(root){animation:none}",
  `::view-transition-old(${NAME}),::view-transition-new(${NAME}){animation:none;mix-blend-mode:normal;background-color:var(--page-transition-background,canvas)}`,
  `::view-transition-image-pair(${NAME}){overflow:clip}`,
  "::view-transition-group(*.pt-card),::view-transition-group(*.pt-cover){z-index:1;overflow:clip}",
  "::view-transition-old(*.pt-card),::view-transition-new(*.pt-card){width:100%;height:auto;object-fit:none;object-position:top left}",
  "::view-transition-old(*.pt-cover),::view-transition-new(*.pt-cover){width:100%;height:100%;object-fit:cover}",
  "@media (prefers-reduced-motion: reduce){::view-transition-group(*),::view-transition-old(*),::view-transition-new(*){animation:none}}",
].join("");

let captured: ViewTransition | null = null;

/** 记下最近一次路由过渡句柄，兼容没有 `document.activeViewTransition` 的浏览器。 */
export function captureViewTransition(transition: ViewTransition) {
  captured = transition;
  void transition.ready.catch(() => {});
  void transition.finished
    .catch(() => {})
    .finally(() => {
      if (captured === transition) captured = null;
    });
}

export function getActiveViewTransition(): ViewTransition | null {
  const active = (document as Document & { activeViewTransition?: ViewTransition | null })
    .activeViewTransition;
  return active ?? captured;
}

function play(
  pseudoElement: string,
  keyframes: PropertyIndexedKeyframes,
  duration: number,
  ease: readonly number[],
) {
  return document.documentElement.animate(keyframes, {
    pseudoElement,
    duration,
    easing: `cubic-bezier(${ease.join(",")})`,
    fill: "both",
  });
}

function sharedRadii() {
  const radii = new Map<string, string>();
  for (const element of document.querySelectorAll<HTMLElement>(SHARED_SELECTOR)) {
    const style = getComputedStyle(element);
    if (style.viewTransitionName === "none") continue;
    radii.set(style.viewTransitionName, style.borderRadius);
  }
  return radii;
}

function backgroundOf(element: HTMLElement) {
  for (let node: HTMLElement | null = element; node; node = node.parentElement) {
    const color = getComputedStyle(node).backgroundColor;
    if (color !== "transparent" && !/rgba\(.*,\s*0\)$/.test(color)) return color;
  }
  return "canvas";
}

function run(node: HTMLElement, reduce: boolean) {
  const transition = getActiveViewTransition();
  if (!transition) return;

  const root = document.documentElement;
  root.setAttribute("data-page-transition", "");
  void transition.finished
    .catch(() => {})
    .finally(() => {
      if (getActiveViewTransition() !== transition) root.removeAttribute("data-page-transition");
    });
  root.style.setProperty("--page-transition-background", backgroundOf(node));
  const before = sharedRadii();

  void transition.ready
    .then(() => {
      const animations = [
        play(
          `::view-transition-old(${NAME})`,
          reduce ? { opacity: [1, 0] } : { opacity: [1, 0], filter: ["blur(0px)", "blur(4px)"] },
          reduce ? REDUCED_MS : FADE_OUT_MS,
          EASE_OUT,
        ),
        play(
          `::view-transition-new(${NAME})`,
          reduce ? { opacity: [0, 1] } : { opacity: [0, 1], filter: ["blur(4px)", "blur(0px)"] },
          reduce ? REDUCED_MS : FADE_IN_MS,
          EASE_OUT,
        ),
      ];

      // 共享元素：统一几何形变时长，并让圆角跟着旧新盒子过渡。
      if (!reduce) {
        for (const [name, radius] of sharedRadii()) {
          for (const animation of document.getAnimations()) {
            const pseudo = (animation.effect as KeyframeEffect | null)?.pseudoElement;
            if (!pseudo?.endsWith(`(${name})`)) continue;
            animation.effect!.updateTiming({
              duration: SHARE_MS,
              easing: `cubic-bezier(${EASE_DRAWER.join(",")})`,
            });
          }
          const from = before.get(name);
          if (from && from !== radius) {
            animations.push(
              play(
                `::view-transition-group(${name})`,
                { borderRadius: [from, radius] },
                SHARE_MS,
                EASE_DRAWER,
              ),
            );
          }
        }
      }

      void transition.finished
        .catch(() => {})
        .finally(() => {
          for (const animation of animations) animation.cancel();
        });
    })
    .catch(() => {});
}

export type PageTransitionProps = React.ComponentProps<"div"> & {
  /** 订阅路由挂载前事件：`(listener) => router.subscribe("onBeforeRouteMount", listener)`。 */
  subscribeRouteMount: (listener: () => void) => () => void;
};

/**
 * 只让被包裹的主列参与路由过渡：旧页隐藏整页快照，新旧主列做轻模糊交叉淡入淡出。
 * 外层只挂 `view-transition-name`，不留 `transform` / `filter`，`position: fixed` 子元素照常工作。
 */
export function PageTransition({ subscribeRouteMount, children, ...props }: PageTransitionProps) {
  const reduce = useReducedMotion() ?? false;

  const attach = React.useCallback(
    (node: HTMLDivElement | null) => {
      if (!node) return;
      return subscribeRouteMount(() => run(node, reduce));
    },
    [subscribeRouteMount, reduce],
  );

  return (
    <div
      ref={attach}
      data-slot="page-transition"
      {...props}
      style={{ viewTransitionName: NAME, ...props.style }}
    >
      <style>{STYLE}</style>
      {children}
    </div>
  );
}

export type PageTransitionSharedProps = useRender.ComponentProps<"div"> & {
  /** 省略时不挂名，该元素按普通内容参与页面过渡。 */
  name?: string;
  variant?: "card" | "cover";
};

/** 给同一元素在两个页面上挂同一个 `view-transition-name`，浏览器负责把旧盒子形变成新盒子。 */
export function PageTransitionShared({
  name,
  variant = "card",
  render,
  ...props
}: PageTransitionSharedProps) {
  // `view-transition-name` 只接受 <custom-ident>，冒号和百分号会让整条声明失效。
  const transitionName = name ? `pt-${variant}-${name.replace(/[^A-Za-z0-9_-]/g, "_")}` : null;
  const shared = transitionName
    ? ({
        "data-page-transition-shared": "",
        style: { viewTransitionName: transitionName, viewTransitionClass: `pt-${variant}` },
      } as React.ComponentProps<"div">)
    : {};

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(props, shared),
    render,
  });
}
