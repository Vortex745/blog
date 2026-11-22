import { Outlet, createFileRoute, redirect, useRouterState } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { getAuth } from "@blog/core";
import { useEffect } from "react";
import { initAdminAnimations } from "../../scripts/admin-animations";
import { initLiquidGlass } from "../../scripts/liquid-glass";
import "../../styles/admin-layout.css";

export const adminSessionCheck = createServerFn({ method: "GET" }).handler(async () => {
  // 服务端守卫：无会话直接重定向登录页（替代 AdminLayout 的 pre-paint 客户端探测）。
  const cookieHeader = getRequestHeader("cookie") ?? "";
  const session = await getAuth().api.getSession({
    headers: new Headers({ cookie: cookieHeader }),
  });
  return Boolean(session);
});

const adminNavItems = [
  { id: "dashboard", label: "总览", href: "/admin" },
  { id: "home", label: "首页", href: "/admin/home" },
  { id: "projects", label: "项目", href: "/admin/projects" },
  { id: "articles", label: "文章", href: "/admin/articles" },
  { id: "gallery", label: "图库", href: "/admin/gallery" },
  { id: "about", label: "关于", href: "/admin/about" },
  { id: "api", label: "API", href: "/admin/api" },
];

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [{ title: "子衿的个人博客后台" }, { name: "theme-color", content: "#f4f6fa" }],
  }),
  beforeLoad: async ({ location }) => {
    // 登录页本身不做守卫；其余后台页无会话一律重定向。
    if (location.pathname === "/admin/login") return;
    const authed = await adminSessionCheck();
    if (!authed) {
      throw redirect({
        to: "/admin/login",
        search: { redirect: location.pathname },
      });
    }
  },
  component: AdminLayout,
});

declare global {
  interface Window {
    showConfirmDialog: (
      message: string,
      options?: { title?: string; confirmText?: string; cancelText?: string },
    ) => Promise<boolean>;
  }
}

// ===== Global Glass Confirm Dialog =====
function showConfirmDialog(
  message: string,
  options?: { title?: string; confirmText?: string; cancelText?: string },
): Promise<boolean> {
  return new Promise((resolve) => {
    const dialog = document.getElementById("admin-confirm-dialog");
    const msgEl = document.getElementById("admin-dialog-message");
    const titleEl = document.querySelector(".admin-dialog-title") as HTMLElement | null;
    const confirmBtn = document.getElementById("admin-dialog-confirm");
    const cancelBtn = document.getElementById("admin-dialog-cancel");
    const closeBtn = document.getElementById("admin-dialog-close");

    if (!dialog) {
      resolve(false);
      return;
    }

    if (msgEl) msgEl.textContent = message;
    if (titleEl) titleEl.textContent = options?.title || "确认";
    if (confirmBtn) confirmBtn.textContent = options?.confirmText || "确认";
    if (cancelBtn) cancelBtn.textContent = options?.cancelText || "取消";

    dialog.classList.add("is-open");
    document.body.style.overflow = "hidden";

    function cleanup() {
      dialog!.classList.remove("is-open");
      document.body.style.overflow = "";
      confirmBtn?.removeEventListener("click", onConfirm);
      cancelBtn?.removeEventListener("click", onCancel);
      closeBtn?.removeEventListener("click", onCancel);
      dialog!.removeEventListener("click", onBackdrop);
    }

    function onConfirm() {
      cleanup();
      resolve(true);
    }
    function onCancel() {
      cleanup();
      resolve(false);
    }
    function onBackdrop(e: MouseEvent) {
      if (
        e.target === dialog ||
        (e.target as HTMLElement)?.classList?.contains("admin-dialog-backdrop")
      )
        onCancel();
    }

    confirmBtn?.addEventListener("click", onConfirm);
    cancelBtn?.addEventListener("click", onCancel);
    closeBtn?.addEventListener("click", onCancel);
    dialog.addEventListener("click", onBackdrop);
  });
}

function clearAdminAuth() {
  localStorage.removeItem("admin-auth");
  localStorage.removeItem("admin-auth-time");
}

function redirectToLogin(reason: string) {
  const redirectTarget = encodeURIComponent(window.location.pathname);
  window.location.replace(
    `/admin/login?redirect=${redirectTarget}${reason ? `&reason=${reason}` : ""}`,
  );
}

function AdminLayout() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const isLogin = pathname === "/admin/login";

  useEffect(() => {
    window.showConfirmDialog = showConfirmDialog;

    // Global Fetch Interceptor for 401 Unauthorized
    const originalFetch = window.fetch;
    window.fetch = function (...args: Parameters<typeof fetch>) {
      return originalFetch.apply(this, args).then((response) => {
        if (response.status === 401) {
          const url = args[0] ? args[0].toString() : "";
          if (!url.includes("/api/auth/")) {
            clearAdminAuth();
            redirectToLogin("unauthorized");
          }
        }
        return response;
      });
    };

    return () => {
      window.fetch = originalFetch;
    };
  }, []);

  useEffect(() => {
    // Logout handler + animations, re-run per navigation (astro:page-load parity).
    const controller = new AbortController();

    const logoutBtn = document.getElementById("admin-logout");
    logoutBtn?.addEventListener(
      "click",
      async () => {
        if (await showConfirmDialog("确定要退出登录吗？")) {
          try {
            await fetch("/api/auth/sign-out", { method: "POST" });
          } catch {}
          clearAdminAuth();
          window.location.replace("/admin/login");
        }
      },
      { signal: controller.signal },
    );

    initAdminAnimations();
    initLiquidGlass();

    return () => controller.abort();
  }, [pathname]);

  if (isLogin) {
    // 登录页无侧栏壳（对齐原独立 login.astro 页面）。
    return <Outlet />;
  }

  const current =
    adminNavItems.find((item) =>
      item.id === "dashboard" ? pathname === "/admin" : pathname.startsWith(item.href),
    )?.id ?? "";
  const activeHref = adminNavItems.find((item) =>
    item.id === "dashboard" ? pathname === "/admin" : pathname.startsWith(item.href),
  )?.href;

  return (
    <div className="admin-shell">
      {/* Sidebar */}
      <aside className="admin-sidebar">
        <div className="admin-sidebar-header">
          <a href="/" className="admin-logo">
            子衿
          </a>
          <span className="admin-badge">管理后台</span>
        </div>
        <nav className="admin-nav" data-current={current}>
          <div className="nav-pill" aria-hidden="true"></div>
          {adminNavItems.map((item) => (
            <a
              key={item.id}
              href={item.href}
              className={`admin-nav-link ${item.href === activeHref ? "is-active" : ""}`}
            >
              {item.label}
            </a>
          ))}
        </nav>
        <div className="admin-sidebar-footer">
          <button id="admin-logout" className="admin-logout-btn" type="button">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" x2="9" y1="12" y2="12" />
            </svg>
            退出登录
          </button>
          <a href="/" className="admin-back-link">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="m12 19-7-7 7-7" />
              <path d="M19 12H5" />
            </svg>
            返回网站
          </a>
        </div>
      </aside>

      {/* Main */}
      <main className="admin-main" data-admin-module={current}>
        <Outlet />
      </main>

      {/* Global Confirm Dialog */}
      <div id="admin-confirm-dialog" className="admin-dialog">
        <div className="admin-dialog-backdrop"></div>
        <div className="admin-dialog-panel glass">
          <div className="admin-dialog-header">
            <h3 className="admin-dialog-title">确认</h3>
            <button
              type="button"
              id="admin-dialog-close"
              className="admin-dialog-close"
              aria-label="关闭"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M18 6 6 18" />
                <path d="m6 6 12 12" />
              </svg>
            </button>
          </div>
          <div className="admin-dialog-body" id="admin-dialog-message"></div>
          <div className="admin-dialog-footer">
            <button
              type="button"
              id="admin-dialog-cancel"
              className="btn-dialog btn-dialog-secondary"
            >
              取消
            </button>
            <button
              type="button"
              id="admin-dialog-confirm"
              className="btn-dialog btn-dialog-primary"
            >
              确认
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
