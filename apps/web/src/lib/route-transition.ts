import { useSyncExternalStore } from "react";

const listeners = new Set<() => void>();
let sharedTargetKey: string | null = null;

function subscribeSharedTarget(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getSharedTarget() {
  return sharedTargetKey;
}

/** 记下当前要参与共享形变的那一张卡片；`null` 表示没有卡片挂 `view-transition-name`。 */
export function setSharedTarget(key: string | null) {
  if (sharedTargetKey === key) return;
  sharedTargetKey = key;
  for (const listener of listeners) listener();
}

export function useSharedTargetKey() {
  return useSyncExternalStore(subscribeSharedTarget, getSharedTarget, () => null);
}

export function detailTargetKey(kind: "article" | "project", slug: string) {
  return `${kind}:${slug}`;
}

/** `/articles/<slug>` → `article:<slug>`，`/projects/<slug>` → `project:<slug>`。 */
export function parseDetailTargetKey(pathname: string) {
  const match = /^\/(articles|projects)\/([^/?#]+)$/.exec(pathname);
  if (!match) return null;
  const kind = match[1] === "articles" ? "article" : "project";
  // 与路由参数同口径：TanStack Router 的 params 已解码，这里也要解码才能和详情页对上。
  return detailTargetKey(kind, decodeURIComponent(match[2]));
}

/** 后台、脚手架页与同路径筛选切换不做整页视图过渡。 */
export function isPublicTransitionEligible(fromPath: string, toPath: string) {
  if (fromPath === toPath) return false;
  if (fromPath.startsWith("/admin") || toPath.startsWith("/admin")) return false;
  if (fromPath.endsWith("/new") || toPath.endsWith("/new")) return false;
  return true;
}

export function resolveViewTransitionDirection(fromIndex: number, toIndex: number) {
  return toIndex < fromIndex ? "nav-back" : "nav-forward";
}

/** 这次导航里要配对的那张卡片：进详情用目标页的 key，回列表用来源详情页的 key。 */
export function resolveSharedTarget(fromPath: string, toPath: string) {
  return parseDetailTargetKey(toPath) ?? parseDetailTargetKey(fromPath);
}
