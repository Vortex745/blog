import { Link, Outlet, createFileRoute, redirect, useRouterState } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { getAdminSession } from "@blog/core";
import { AdminConfirmDialogHost, confirmDialog } from "@blog/ui";
import {
  AnimatedSidebar,
  AnimatedSidebarContent,
  AnimatedSidebarFooter,
  AnimatedSidebarGroup,
  AnimatedSidebarGroupContent,
  AnimatedSidebarGroupLabel,
  AnimatedSidebarHeader,
  AnimatedSidebarInset,
  AnimatedSidebarMenu,
  AnimatedSidebarMenuButton,
  AnimatedSidebarMenuItem,
  AnimatedSidebarProvider,
  AnimatedSidebarSeparator,
  AnimatedSidebarTrigger,
  useAnimatedSidebar,
} from "@blog/ui/motion/animated-sidebar";
import { Badge } from "@blog/ui/ui/badge";
import { Button } from "@blog/ui/ui/button";
import { Separator } from "@blog/ui/ui/separator";
import {
  ArrowLeftIcon,
  FolderKanbanIcon,
  ImagesIcon,
  InfoIcon,
  KeyRoundIcon,
  LayoutDashboardIcon,
  LogOutIcon,
  NewspaperIcon,
} from "@blog/ui/icons";
import { useEffect } from "react";

export const adminSessionCheck = createServerFn({ method: "GET" }).handler(async () => {
  const cookieHeader = getRequestHeader("cookie") ?? "";
  const session = await getAdminSession(new Headers({ cookie: cookieHeader }));
  return Boolean(session);
});

const adminNavItems = [
  { id: "dashboard", label: "总览", href: "/admin", icon: LayoutDashboardIcon },
  { id: "projects", label: "项目", href: "/admin/projects", icon: FolderKanbanIcon },
  { id: "articles", label: "文章", href: "/admin/articles", icon: NewspaperIcon },
  { id: "gallery", label: "图库", href: "/admin/gallery", icon: ImagesIcon },
  { id: "about", label: "关于", href: "/admin/about", icon: InfoIcon },
  { id: "api", label: "API", href: "/admin/api", icon: KeyRoundIcon },
] as const;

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

function AdminSidebarBrand() {
  const { setOpenMobile, state, isMobile } = useAnimatedSidebar();
  const collapsed = state === "collapsed" && !isMobile;

  return (
    <div className="flex h-8 items-center justify-between gap-2 overflow-hidden px-1">
      <Link
        to="/admin"
        onClick={() => setOpenMobile(false)}
        className="whitespace-nowrap font-heading text-base font-semibold tracking-tight text-sidebar-accent-foreground transition-opacity hover:opacity-80"
      >
        子衿
      </Link>
      <Badge
        variant="secondary"
        size="sm"
        aria-hidden={collapsed || undefined}
        className={
          collapsed
            ? "pointer-events-none shrink-0 opacity-0 transition-opacity duration-150"
            : "shrink-0 opacity-100 transition-opacity duration-150"
        }
      >
        管理后台
      </Badge>
    </div>
  );
}

function AdminSidebarNav({ activeId }: { activeId: string }) {
  const { setOpenMobile } = useAnimatedSidebar();

  return (
    <nav aria-label="后台主导航">
      <AnimatedSidebarMenu>
        {adminNavItems.map((item) => {
          const Icon = item.icon;
          return (
            <AnimatedSidebarMenuItem key={item.id} itemId={item.id}>
              <AnimatedSidebarMenuButton
                isActive={activeId === item.id}
                icon={<Icon />}
                tooltip={item.label}
                render={<Link to={item.href} onClick={() => setOpenMobile(false)} />}
              >
                {item.label}
              </AnimatedSidebarMenuButton>
            </AnimatedSidebarMenuItem>
          );
        })}
      </AnimatedSidebarMenu>
    </nav>
  );
}

function AdminLayout() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const isLogin = pathname === "/admin/login";

  useEffect(() => {
    // Global Fetch Interceptor for 401 Unauthorized
    const originalFetch = window.fetch;
    window.fetch = function (...args: Parameters<typeof fetch>) {
      return originalFetch.apply(this, args).then((response) => {
        if (response.status === 401) {
          const input = args[0];
          const url =
            typeof input === "string"
              ? input
              : input instanceof Request
                ? input.url
                : String(input ?? "");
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

  async function handleLogout() {
    if (await confirmDialog("确定要退出登录吗？")) {
      try {
        await fetch("/api/auth/sign-out", { method: "POST" });
      } catch {}
      clearAdminAuth();
      window.location.replace("/admin/login");
    }
  }

  if (isLogin) {
    return <Outlet />;
  }

  const activeItem = adminNavItems.find((item) =>
    item.id === "dashboard" ? pathname === "/admin" : pathname.startsWith(item.href),
  );
  const current = activeItem?.id ?? "";

  return (
    <AnimatedSidebarProvider>
      <AnimatedSidebar collapsible="icon" ariaLabel="管理后台侧边栏">
        <AnimatedSidebarHeader>
          <AdminSidebarBrand />
        </AnimatedSidebarHeader>

        <AnimatedSidebarSeparator />

        <AnimatedSidebarContent>
          <AnimatedSidebarGroup>
            <AnimatedSidebarGroupLabel>内容管理</AnimatedSidebarGroupLabel>
            <AnimatedSidebarGroupContent>
              <AdminSidebarNav activeId={current} />
            </AnimatedSidebarGroupContent>
          </AnimatedSidebarGroup>
        </AnimatedSidebarContent>

        <AnimatedSidebarFooter>
          <AnimatedSidebarMenu>
            <AnimatedSidebarMenuItem itemId="logout">
              <AnimatedSidebarMenuButton
                id="admin-logout"
                type="button"
                icon={<LogOutIcon />}
                tooltip="退出登录"
                showActivePill={false}
                onClick={() => void handleLogout()}
                className="text-destructive-foreground hover:text-destructive-foreground"
              >
                退出登录
              </AnimatedSidebarMenuButton>
            </AnimatedSidebarMenuItem>
            <AnimatedSidebarMenuItem itemId="back-home">
              <AnimatedSidebarMenuButton
                icon={<ArrowLeftIcon />}
                tooltip="返回网站"
                showActivePill={false}
                render={<a href="/" />}
              >
                返回网站
              </AnimatedSidebarMenuButton>
            </AnimatedSidebarMenuItem>
          </AnimatedSidebarMenu>
        </AnimatedSidebarFooter>
      </AnimatedSidebar>

      <AnimatedSidebarInset>
        <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-3 border-b bg-background/95 px-4 backdrop-blur-sm sm:px-6">
          <div className="flex items-center gap-2.5">
            <AnimatedSidebarTrigger aria-label="切换导航栏" />
            <Separator orientation="vertical" className="h-4" />
            <span className="font-medium text-sm text-foreground">
              {activeItem?.label ?? "管理后台"}
            </span>
          </div>
          <Button
            variant="ghost"
            size="sm"
            render={<a href="/" />}
            className="text-muted-foreground"
          >
            <ArrowLeftIcon />
            <span>访问前台</span>
          </Button>
        </header>

        <main
          className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 lg:px-8"
          data-admin-module={current}
        >
          <Outlet />
        </main>
      </AnimatedSidebarInset>

      <AdminConfirmDialogHost />
    </AnimatedSidebarProvider>
  );
}
