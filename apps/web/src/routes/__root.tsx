import {
  Link,
  Outlet,
  createRootRoute,
  HeadContent,
  Scripts,
  useRouterState,
} from "@tanstack/react-router";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { AgentChat, AnchoredToastProvider, ToastProvider } from "@blog/ui";
import { MotionPill, MotionPillGroup } from "@blog/ui/motion/layout-pill";
import { ThemeToggle } from "@blog/ui/motion/theme-toggle";
import { Button, buttonVariants } from "@blog/ui/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@blog/ui/ui/input-group";
import { Separator } from "@blog/ui/ui/separator";
import {
  Sheet,
  SheetDescription,
  SheetHeader,
  SheetPanel,
  SheetPopup,
  SheetTitle,
  SheetTrigger,
} from "@blog/ui/ui/sheet";
import { MenuIcon, SearchIcon } from "lucide-react";
import { NotFoundPage } from "../components/not-found";
import "../styles/globals.css";

const themeScript = `(function () {
  var theme = localStorage.getItem("theme");
  var dark = theme === "dark" || (!theme && window.matchMedia("(prefers-color-scheme: dark)").matches);
  if (dark) document.documentElement.classList.add("dark");
  // 若页面完成 React hydration 前浏览器就通过 popstate 后退到上一条记录，改用整页刷新避免用新 URL 去 hydrate 旧 SSR DOM
  window.__TSR_HYDRATION_PENDING__ = true;
  window.addEventListener("popstate", function onEarlyPopstate() {
    if (!window.__TSR_HYDRATION_PENDING__) {
      window.removeEventListener("popstate", onEarlyPopstate);
      return;
    }
    window.location.reload();
  });
})();`;

const navLinks = [
  { href: "/", label: "首页" },
  { href: "/projects", label: "项目" },
  { href: "/articles", label: "文章" },
  { href: "/gallery", label: "图库" },
  { href: "/archive", label: "归档" },
  { href: "/about", label: "关于" },
] as const;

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
    (window as Window & { __TSR_HYDRATION_PENDING__?: boolean }).__TSR_HYDRATION_PENDING__ = false;
  }, []);

  if (isAdmin) {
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
      <body className="relative" suppressHydrationWarning>
        <div className="isolate relative flex min-h-svh flex-col">
          <ToastProvider position="top-center">
            <AnchoredToastProvider>{children}</AnchoredToastProvider>
          </ToastProvider>
        </div>
        <Scripts />
      </body>
    </html>
  );
}

function subscribeTheme(onStoreChange: () => void) {
  window.addEventListener("theme-change", onStoreChange);
  return () => window.removeEventListener("theme-change", onStoreChange);
}

function PublicDocument({
  children,
  pathname,
}: Readonly<{ children: ReactNode; pathname: string }>) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [hoveredNav, setHoveredNav] = useState<string | null>(null);
  const isDark = useSyncExternalStore(
    subscribeTheme,
    () => document.documentElement.classList.contains("dark"),
    () => false,
  );
  const activeNavHref =
    navLinks.find(
      (link) => pathname === link.href || (link.href !== "/" && pathname.startsWith(link.href)),
    )?.href ?? null;
  const pillTarget = hoveredNav ?? activeNavHref;

  function toggleTheme() {
    const nextDark = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", nextDark);
    try {
      localStorage.setItem("theme", nextDark ? "dark" : "light");
    } catch {}
    window.dispatchEvent(new Event("theme-change"));
  }

  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body className="relative min-h-svh" lang="zh-CN" suppressHydrationWarning>
        <div className="isolate relative flex min-h-svh flex-1 flex-col">
          <ToastProvider position="top-center">
            <AnchoredToastProvider>
              <header className="sticky top-0 z-30 border-b bg-background/95 backdrop-blur-sm">
                <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
                  <div className="flex items-center gap-6">
                    <Link
                      to="/"
                      className="flex items-center gap-2.5 font-heading font-semibold tracking-tight text-foreground hover:opacity-80"
                      aria-label="子衿的个人博客网站"
                    >
                      <img
                        src="/logo.jpg"
                        alt="子衿的个人博客网站"
                        className="size-7 rounded-lg border object-cover"
                      />
                      <span className="text-sm">子衿</span>
                    </Link>

                    <MotionPillGroup>
                      <nav
                        aria-label="主导航"
                        className="hidden items-center gap-1 md:flex"
                        onMouseLeave={() => setHoveredNav(null)}
                        onBlur={(event) => {
                          if (!event.currentTarget.contains(event.relatedTarget)) {
                            setHoveredNav(null);
                          }
                        }}
                      >
                        {navLinks.map((link) => {
                          const isActive = activeNavHref === link.href;
                          return (
                            <Link
                              key={link.href}
                              to={link.href}
                              aria-current={isActive ? "page" : undefined}
                              className={buttonVariants({
                                variant: "ghost",
                                size: "sm",
                                className: "relative isolate hover:bg-transparent",
                              })}
                              onMouseEnter={() => setHoveredNav(link.href)}
                              onFocus={() => setHoveredNav(link.href)}
                            >
                              {pillTarget === link.href && (
                                <MotionPill className="rounded-lg bg-secondary" />
                              )}
                              <span className="relative z-10">{link.label}</span>
                            </Link>
                          );
                        })}
                      </nav>
                    </MotionPillGroup>
                  </div>

                  <div className="flex items-center gap-2">
                    <form
                      action="/search"
                      method="get"
                      role="search"
                      className="hidden w-48 sm:block lg:w-56"
                    >
                      <InputGroup>
                        <InputGroupInput
                          type="search"
                          name="q"
                          size="sm"
                          placeholder="搜索…"
                          aria-label="搜索内容"
                        />
                        <InputGroupAddon align="inline-end">
                          <Button type="submit" variant="ghost" size="icon-xs" aria-label="搜索">
                            <SearchIcon className="size-3.5" />
                          </Button>
                        </InputGroupAddon>
                      </InputGroup>
                    </form>

                    <ThemeToggle
                      id="theme-toggle"
                      isDark={isDark}
                      onToggle={toggleTheme}
                      variant="circle-blur"
                      start="top-right"
                    />

                    <div className="md:hidden">
                      <Sheet open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
                        <SheetTrigger
                          render={
                            <Button
                              id="menu-toggle"
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              aria-label={mobileNavOpen ? "关闭菜单" : "打开菜单"}
                            />
                          }
                        >
                          <MenuIcon className="size-4" />
                        </SheetTrigger>
                        <SheetPopup id="mobile-menu" side="right" className="w-72 sm:max-w-xs">
                          <SheetHeader>
                            <SheetTitle>导航菜单</SheetTitle>
                            <SheetDescription>浏览文章、项目、图库与搜索</SheetDescription>
                          </SheetHeader>
                          <SheetPanel className="flex flex-col gap-4">
                            <form action="/search" method="get" role="search" className="w-full">
                              <InputGroup>
                                <InputGroupInput
                                  type="search"
                                  name="q"
                                  placeholder="搜索文章或项目…"
                                  aria-label="搜索内容"
                                />
                                <InputGroupAddon align="inline-end">
                                  <Button
                                    type="submit"
                                    variant="ghost"
                                    size="icon-xs"
                                    aria-label="搜索"
                                    onClick={() => setMobileNavOpen(false)}
                                  >
                                    <SearchIcon className="size-3.5" />
                                  </Button>
                                </InputGroupAddon>
                              </InputGroup>
                            </form>

                            <Separator />

                            <nav aria-label="移动端导航" className="flex flex-col gap-1">
                              {navLinks.map((link) => {
                                const isActive =
                                  pathname === link.href ||
                                  (link.href !== "/" && pathname.startsWith(link.href));
                                return (
                                  <Button
                                    key={link.href}
                                    variant={isActive ? "secondary" : "ghost"}
                                    className="justify-start"
                                    render={
                                      <Link
                                        to={link.href}
                                        onClick={() => setMobileNavOpen(false)}
                                      />
                                    }
                                  >
                                    {link.label}
                                  </Button>
                                );
                              })}
                            </nav>
                          </SheetPanel>
                        </SheetPopup>
                      </Sheet>
                    </div>
                  </div>
                </div>
              </header>

              <main className="flex-1">{children}</main>

              {/* 悬浮 AI 助手：挂在 outlet 外，跨路由不卸载 */}
              <AgentChat />
            </AnchoredToastProvider>
          </ToastProvider>
        </div>

        <Scripts />
      </body>
    </html>
  );
}
