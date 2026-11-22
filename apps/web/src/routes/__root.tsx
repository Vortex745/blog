import {
  Outlet,
  createRootRoute,
  HeadContent,
  Scripts,
  useRouterState,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";
import { AgentChat } from "@blog/ui";
import { initAnimations, initDockPill } from "../scripts/animations";
import { initLiquidGlass } from "../scripts/liquid-glass";
import { NotFoundPage } from "../components/not-found";
import "../styles/globals.css";
import "../styles/base-layout.css";

const themeScript = `(function () {
  const theme = localStorage.getItem("theme");
  const dark = theme === "dark" || (!theme && window.matchMedia("(prefers-color-scheme: dark)").matches);
  if (dark) document.documentElement.classList.add("dark");
  // glisse 组件读 data-theme（博客的 .dark class 它不认识），一并桥接。
  document.documentElement.dataset.theme = dark ? "dark" : "light";
})();`;

const navLinks = [
  { href: "/", label: "首页" },
  { href: "/projects", label: "项目" },
  { href: "/articles", label: "文章" },
  { href: "/gallery", label: "图库" },
  { href: "/archive", label: "归档" },
  { href: "/about", label: "关于" },
];

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "UTF-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1.0" },
      { title: "子衿的个人博客网站" },
      { name: "description", content: "子衿的个人博客网站" },
    ],
    links: [
      { rel: "icon", type: "image/jpeg", href: "/favicon.jpg" },
      {
        rel: "alternate",
        type: "application/rss+xml",
        title: "子衿的个人博客网站",
        href: "/rss.xml",
      },
    ],
    scripts: [{ type: "text/javascript", children: themeScript }],
  }),
  notFoundComponent: NotFoundPage,
  component: RootComponent,
});

function RootComponent() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const isAdmin = pathname.startsWith("/admin");

  useEffect(() => {
    // 每次导航重跑（对齐原 astro:page-load 行为）；liquid-glass 内部自带 started 守卫。
    initLiquidGlass();
    initAnimations();
    initDockPill();
  }, [pathname]);

  if (isAdmin) {
    // 后台路由不套前台导航壳（后台布局由 routes/admin/route.tsx 提供）。
    return (
      <AdminDocument>
        <Outlet />
      </AdminDocument>
    );
  }

  return (
    <PublicDocument pathname={pathname}>
      <Outlet />
    </PublicDocument>
  );
}

function AdminDocument({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body suppressHydrationWarning>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function PublicDocument({
  children,
  pathname,
}: Readonly<{ children: ReactNode; pathname: string }>) {
  useEffect(() => {
    // Mobile menu
    const toggle = document.getElementById("menu-toggle");
    const menu = document.getElementById("mobile-menu");

    if (toggle && menu) {
      const menuPanel = menu.querySelector(".mobile-menu__content");
      const iconSwap = toggle.querySelector(".t-icon-swap");

      function setMenuOpen(open: boolean) {
        menu!.classList.toggle("is-open", open);
        menu!.setAttribute("aria-hidden", String(!open));
        menuPanel?.setAttribute("data-open", String(open));
        toggle!.setAttribute("aria-expanded", String(open));
        toggle!.setAttribute("aria-label", open ? "关闭菜单" : "打开菜单");
        iconSwap?.setAttribute("data-state", open ? "b" : "a");
      }

      const onToggleClick = () => {
        const isOpen = menu!.classList.contains("is-open");
        setMenuOpen(!isOpen);
      };
      const onLinkClick = (event: Event) => {
        const link = event.target instanceof Element ? event.target.closest("a") : null;
        if (link) setMenuOpen(false);
      };

      toggle.addEventListener("click", onToggleClick);
      menu.querySelectorAll("a").forEach((link) => link.addEventListener("click", onLinkClick));
      return () => {
        toggle.removeEventListener("click", onToggleClick);
        menu
          .querySelectorAll("a")
          .forEach((link) => link.removeEventListener("click", onLinkClick));
      };
    }
  }, [pathname]);

  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body className="editorial-body" lang="zh-CN" suppressHydrationWarning>
        {/* Navigation */}
        <nav className="editorial-nav">
          <div className="editorial-nav-inner glass">
            {/* Logo */}
            <a href="/" className="editorial-logo" aria-label="子衿的个人博客网站">
              <img src="/logo.jpg" alt="子衿的个人博客网站" className="editorial-logo-img" />
            </a>

            {/* Desktop nav links with jelly pill */}
            <ul className="editorial-nav-links" id="desktop-nav">
              {navLinks.map((link, idx) => {
                const isActive =
                  pathname === link.href || (link.href !== "/" && pathname.startsWith(link.href));
                return (
                  <li key={link.href}>
                    <a
                      href={link.href}
                      className={`editorial-nav-link ${isActive ? "is-active" : ""}`}
                      data-index={idx}
                    >
                      {link.label}
                    </a>
                  </li>
                );
              })}
              {/* Jelly sliding pill */}
              <li className="nav-pill" id="nav-pill" aria-hidden="true"></li>
            </ul>

            {/* Right actions */}
            <div className="editorial-nav-actions">
              {/* Search input */}
              <form className="nav-search-form" action="/search" method="get" role="search">
                <div className="nav-search-group">
                  <input
                    type="text"
                    name="q"
                    className="nav-search-input"
                    placeholder="搜索…"
                    aria-label="搜索内容"
                  />
                  <div className="nav-search-addon">
                    <button type="submit" className="nav-search-icon-btn" aria-label="搜索">
                      <svg
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <circle cx="11" cy="11" r="8" />
                        <path d="m21 21-4.3-4.3" />
                      </svg>
                    </button>
                  </div>
                </div>
              </form>

              {/* Mobile menu toggle */}
              <button
                id="menu-toggle"
                className="editorial-icon-btn md:hidden"
                aria-label="打开菜单"
                aria-expanded="false"
              >
                <span className="t-icon-swap" data-state="a" aria-hidden="true">
                  <span className="t-icon" data-icon="a">
                    <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
                      <rect x="2" y="5" width="14" height="1.5" rx="0.75" fill="currentColor" />
                      <rect x="2" y="11" width="14" height="1.5" rx="0.75" fill="currentColor" />
                    </svg>
                  </span>
                  <span className="t-icon" data-icon="b">
                    <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
                      <path
                        d="M4 4L14 14M14 4L4 14"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                      />
                    </svg>
                  </span>
                </span>
              </button>
            </div>
          </div>
        </nav>

        {/* Mobile menu overlay */}
        <div id="mobile-menu" className="mobile-menu glass" aria-hidden="true">
          <div className="mobile-menu__content t-panel-slide" data-open="false">
            {navLinks.map((link) => (
              <a key={link.href} href={link.href} className="mobile-menu__link">
                {link.label}
              </a>
            ))}
          </div>
        </div>

        {/* Main content */}
        <main className="editorial-main">{children}</main>

        {/* Floating AI chat — mounted outside the outlet, never unmounts across navigation */}
        <AgentChat />

        <Scripts />
      </body>
    </html>
  );
}
