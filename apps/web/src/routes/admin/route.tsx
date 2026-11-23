import { Link, Outlet, createFileRoute, redirect, useRouterState } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { getAuth } from "@blog/core";
import { AdminConfirmDialogHost, confirmDialog } from "@blog/ui";
import { Badge } from "@blog/ui/ui/badge";
import { Button } from "@blog/ui/ui/button";
import { Separator } from "@blog/ui/ui/separator";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarSeparator,
  SidebarTrigger,
  useSidebar,
} from "@blog/ui/ui/sidebar";
import {
  ArrowLeftIcon,
  FolderKanbanIcon,
  HomeIcon,
  ImagesIcon,
  InfoIcon,
  KeyRoundIcon,
  LayoutDashboardIcon,
  LogOutIcon,
  NewspaperIcon,
} from "lucide-react";
import { useEffect } from "react";

export const adminSessionCheck = createServerFn({ method: "GET" }).handler(async () => {
  // 服务端守卫：无会话直接重定向登录页。
  const cookieHeader = getRequestHeader("cookie") ?? "";
  const session = await getAuth().api.getSession({
    headers: new Headers({ cookie: cookieHeader }),
  });
  return Boolean(session);
});

const adminNavItems = [
  { id: "dashboard", label: "总览", href: "/admin", icon: LayoutDashboardIcon },
  { id: "home", label: "首页", href: "/admin/home", icon: HomeIcon },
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
  const { setOpenMobile } = useSidebar();

  return (
    <div className="flex items-center justify-between gap-2 group-data-[collapsible=icon]:justify-center">
      <Link
        to="/admin"
        onClick={() => setOpenMobile(false)}
        className="font-heading text-base font-semibold tracking-tight text-sidebar-foreground hover:opacity-80"
      >
        子衿
      </Link>
      <Badge variant="secondary" size="sm" className="group-data-[collapsible=icon]:hidden">
        管理后台
      </Badge>
    </div>
  );
}

function AdminSidebarNav({ activeHref }: { activeHref?: string }) {
  const { setOpenMobile } = useSidebar();

  return (
    <SidebarMenu>
      {adminNavItems.map((item) => {
        const Icon = item.icon;
        return (
          <SidebarMenuItem key={item.id}>
            <SidebarMenuButton
              isActive={item.href === activeHref}
              tooltip={item.label}
              render={<Link to={item.href} onClick={() => setOpenMobile(false)} />}
            >
              <Icon />
              <span>{item.label}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        );
      })}
    </SidebarMenu>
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
  const activeHref = activeItem?.href;

  return (
    <SidebarProvider>
      <Sidebar collapsible="icon">
        <SidebarHeader className="px-3 py-3">
          <AdminSidebarBrand />
        </SidebarHeader>

        <SidebarSeparator />

        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupLabel>内容管理</SidebarGroupLabel>
            <SidebarGroupContent>
              <AdminSidebarNav activeHref={activeHref} />
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>

        <SidebarFooter className="gap-1.5 p-2">
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                id="admin-logout"
                tooltip="退出登录"
                onClick={() => void handleLogout()}
                className="text-destructive-foreground hover:bg-destructive/10 hover:text-destructive-foreground"
              >
                <LogOutIcon />
                <span>退出登录</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton tooltip="返回网站" render={<a href="/" />}>
                <ArrowLeftIcon />
                <span>返回网站</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>
      </Sidebar>

      <SidebarInset>
        <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-3 border-b bg-background/95 px-4 backdrop-blur-sm sm:px-6">
          <div className="flex items-center gap-2.5">
            <SidebarTrigger aria-label="切换导航栏" />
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
      </SidebarInset>

      <AdminConfirmDialogHost />
    </SidebarProvider>
  );
}
