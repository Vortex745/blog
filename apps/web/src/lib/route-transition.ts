import { useSyncExternalStore } from "react";

const DETAIL_PATHNAME = /^\/(articles|projects)\/([^/]+?)\/?$/;

/**
 * 详情页 pathname → 共享过渡键。首页卡片与详情页主卡都从 pathname 派生，
 * 避开 params 解码与 href 编码不一致导致配对失败。
 */
export function parseDetailTargetKey(pathname: string): string | null {
  const matched = DETAIL_PATHNAME.exec(pathname.split(/[?#]/, 1)[0]);
  if (!matched) return null;
  return `${matched[1] === "articles" ? "article" : "project"}-${matched[2]}`;
}

/** 后台、脚手架页与同路径筛选切换都不走整页 View Transition。 */
export function isPublicTransitionEligible(fromPath: string, toPath: string): boolean {
  if (!fromPath || fromPath === toPath) return false;
  if (fromPath.startsWith("/admin") || toPath.startsWith("/admin")) return false;
  if (fromPath.endsWith("/new") || toPath.endsWith("/new")) return false;
  return true;
}

let sharedTarget: string | null = null;
const sharedTargetListeners = new Set<() => void>();

export function setSharedTarget(key: string | null) {
  if (sharedTarget === key) return;
  sharedTarget = key;
  for (const listener of sharedTargetListeners) listener();
}

function subscribeSharedTarget(onStoreChange: () => void) {
  sharedTargetListeners.add(onStoreChange);
  return () => {
    sharedTargetListeners.delete(onStoreChange);
  };
}

export function useSharedTargetKey() {
  return useSyncExternalStore(
    subscribeSharedTarget,
    () => sharedTarget,
    () => null,
  );
}

export type SharedTransitionVariant = "card" | "cover";

/**
 * 只在命中当前共享目标时挂 view-transition-name，避免给列表里每张卡片都分配名字。
 * view-transition-class 让 globals.css 能按 variant 区分 ::view-transition-* 规则。
 */
export function sharedTransitionProps(key: string | null, variant: SharedTransitionVariant) {
  if (!key) return undefined;
  return {
    style: {
      viewTransitionName: `pt-${variant}-${key}`,
      viewTransitionClass: `pt-${variant}`,
    },
  };
}
