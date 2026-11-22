let toastTimer: ReturnType<typeof setTimeout> | undefined;

/** 全局 toast 提示：admin 页面共用一份实现与同一个 DOM 节点。
 * 从 content-module.ts 抽出：缓存层删除后 toast 仍是后台页面共用件。 */
export function showToast(text: string, type = "info"): void {
  let toast = document.getElementById("admin-toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "admin-toast";
    toast.className = "admin-toast glass";
    toast.setAttribute("role", "status");
    toast.setAttribute("aria-live", "polite");
    document.body.appendChild(toast);
  }
  toast.textContent = text;
  toast.className = `admin-toast glass is-${type} is-visible`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast!.classList.remove("is-visible");
  }, 1000);
}
