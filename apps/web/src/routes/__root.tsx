import {
  Link,
  Outlet,
  createRootRoute,
  HeadContent,
  Scripts,
  useMatches,
  useRouter,
  useRouterState,
} from "@tanstack/react-router";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { AgentChat, ToastProvider, type AgentPageContext } from "@blog/ui";
import { BackToTop } from "@blog/ui/motion/back-to-top";
import { Dock, DockNavTab, DockNavTabs, DockSearch, DockSeparator } from "@blog/ui/motion/dock";
import { ThemeToggle } from "@blog/ui/motion/theme-toggle";
import { Badge } from "@blog/ui/ui/badge";
import { Button } from "@blog/ui/ui/button";
import { Card, CardPanel } from "@blog/ui/ui/card";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@blog/ui/ui/input-group";
import {
  Sheet,
  SheetHeader,
  SheetPanel,
  SheetPopup,
  SheetTitle,
  SheetTrigger,
} from "@blog/ui/ui/sheet";
import { ArchiveIcon, HomeIcon, ImagesIcon, MenuIcon, SearchIcon, UserIcon } from "@blog/ui/icons";
import { ArticleTocCard, type ArticleTocItem } from "../components/content/ArticleTocCard";
import { NotFoundPage } from "../components/not-found";
import { clearTransitionMarkers, markDockNavigation } from "../lib/route-transition";
import { getPublicShellPayload, type PublicShellPayload } from "../lib/server/data";
import alloFontUrl from "allo-font/fonts/webfonts/AlloVariableFriendly.woff2?url";
import globalsCssUrl from "../styles/globals.css?url";

const themeScript = `(function () {
  if (window.__TSR_HYDRATION_INIT__) return;
  window.__TSR_HYDRATION_INIT__ = true;
  try {
    var theme = localStorage.getItem("theme");
    var dark = theme === "dark" || (!theme && window.matchMedia("(prefers-color-scheme: dark)").matches);
    if (dark) document.documentElement.classList.add("dark");
  } catch {}
  // 若页面完成 React hydration 前浏览器就通过 popstate 或站内链接切换了 URL，中止本次水合并交由浏览器完整导航，避免用新 URL 去 hydrate 旧 SSR DOM
  window.__TSR_HYDRATION_PENDING__ = true;
  window.__TSR_ABORT_HYDRATION__ = false;
  function onEarlyPopstate() {
    if (!window.__TSR_HYDRATION_PENDING__) {
      cleanup();
      return;
    }
    window.__TSR_ABORT_HYDRATION__ = true;
    window.location.reload();
  }
  function onEarlyClick(event) {
    if (!window.__TSR_HYDRATION_PENDING__) {
      cleanup();
      return;
    }
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    var target = event.target;
    var anchor = target && typeof target.closest === "function" ? target.closest("a[href]") : null;
    if (!anchor || anchor.hasAttribute("download")) return;
    var linkTarget = anchor.getAttribute("target");
    if (linkTarget && linkTarget !== "_self") return;
    var nextUrl;
    try {
      nextUrl = new URL(anchor.href, window.location.href);
    } catch {
      return;
    }
    if (nextUrl.origin !== window.location.origin) return;
    if (nextUrl.pathname === window.location.pathname && nextUrl.search === window.location.search && nextUrl.hash) {
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    window.__TSR_ABORT_HYDRATION__ = true;
    window.location.assign(nextUrl.href);
  }
  function cleanup() {
    window.removeEventListener("popstate", onEarlyPopstate);
    document.removeEventListener("click", onEarlyClick, true);
  }
  window.__TSR_CLEANUP_EARLY_GUARDS__ = cleanup;
  window.addEventListener("popstate", onEarlyPopstate);
  document.addEventListener("click", onEarlyClick, true);
})();`;

const navLinks = [
  { href: "/", label: "首页", icon: HomeIcon },
  { href: "/archive", label: "归档", icon: ArchiveIcon },
  { href: "/about", label: "关于", icon: UserIcon },
  { href: "/gallery", label: "图库", icon: ImagesIcon },
] as const;

const publicDockFontSubsets = [
  {
    media: undefined,
    files: [
      "72fbe61d2e7cf2761a9aaca27d57dbbf15e9429c899f09c2176c0babc135cd40",
      "b75c6e41c7dd39c55574ed6f5809cd46832fa2ffed861f73370f1e484cde9d6e",
    ],
  },
  {
    media: "(min-width: 48rem)",
    files: [
      "2a24b0a431803ba33b47b75f89af128737464c9e06a22b89b8baae9f167da768",
      "1fb1e796770f2b61c16d35776b43738339a6c3bcda515dd0a4455070870781d6",
      "faab35be3ec3f451a2bf8bb89eb5bd390f1176ce3b5e95ced72995ec3a5ad549",
      "b56869ffcac9ac657cb9ca1464bba60b948c546648ba9bbc1922de0044b72e78",
      "79a21bfa708ae99f3819490b06157d59ae875019b2dc35c7f15f28b9bb5449fc",
      "23c6e790be83af7da0ec7850c3fd6712b2cd9c44151cd005dec583168dcacb09",
      "b587fd6442c5b1267c1b45bb05df2cca5429179ccd267385e1d8b69621a7325d",
    ],
  },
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
        rel: "preload",
        href: alloFontUrl,
        as: "font",
        type: "font/woff2",
        crossOrigin: "anonymous",
      },
      { rel: "stylesheet", href: globalsCssUrl },
      // result.css 按 immutable 长缓存下发，改动后须同步升级 v 参数
      { rel: "stylesheet", href: "/fonts/oppo-sans/result.css?v=3" },
    ],
    scripts: [{ type: "text/javascript", children: themeScript }],
  }),
  loader: () => getPublicShellPayload(),
  staleTime: 30_000,
  notFoundComponent: NotFoundPage,
  component: RootComponent,
});

function RootComponent() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const shell = Route.useLoaderData();
  const isAdmin = pathname.startsWith("/admin");

  useEffect(() => {
    const win = window as Window & {
      __TSR_HYDRATION_PENDING__?: boolean;
      __TSR_CLEANUP_EARLY_GUARDS__?: () => void;
    };
    win.__TSR_HYDRATION_PENDING__ = false;
    win.__TSR_CLEANUP_EARLY_GUARDS__?.();
  }, []);

  if (isAdmin) {
    return (
      <AdminDocument>
        <Outlet />
      </AdminDocument>
    );
  }

  return (
    <PublicDocument pathname={pathname} shell={shell}>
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
          <ToastProvider position="top-center">{children}</ToastProvider>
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

function PublicSidebar({
  shell,
  toc,
}: Readonly<{ shell: PublicShellPayload; toc: readonly ArticleTocItem[] }>) {
  const displayName = shell.profile.name.trim() || "子衿";
  const role = shell.profile.role.trim();
  const bio = shell.profile.bio.trim();
  const avatar = shell.profile.avatar.trim() || "/logo.jpg";
  const hasToc = toc.length > 0;

  return (
    <aside className="order-2 flex w-full flex-col gap-3.5 lg:order-1 lg:self-stretch">
      <Card>
        <CardPanel className="flex flex-col gap-3 p-3.5">
          <Link
            to="/about"
            aria-label={`关于 ${displayName}`}
            className="group mx-auto block aspect-square w-full max-w-44 overflow-hidden rounded-xl bg-muted/40 lg:max-w-none"
          >
            <img
              src={avatar}
              alt={displayName}
              className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            />
          </Link>

          <div className="flex flex-col items-center gap-1.5 text-center">
            <Link
              to="/about"
              className="font-heading text-lg font-semibold tracking-tight text-foreground transition-colors hover:text-muted-foreground"
            >
              {displayName}
            </Link>
            <span className="h-1 w-5 rounded-full bg-[var(--public-accent)]" aria-hidden="true" />
            {role && <p className="text-muted-foreground text-xs font-medium">{role}</p>}
            {bio && <p className="text-muted-foreground text-sm leading-relaxed">{bio}</p>}
          </div>

          <div className="grid grid-cols-2 divide-x divide-border border-t border-border pt-2.5 text-xs">
            <Link
              to="/"
              search={{ type: "article" }}
              className="flex items-center justify-center gap-1.5 rounded-full py-1 text-muted-foreground transition-colors hover:bg-[var(--public-accent-soft)] hover:text-foreground"
            >
              <span>文章</span>
              <span className="font-mono font-semibold text-foreground tabular-nums">
                {shell.stats.articleCount}
              </span>
            </Link>
            <Link
              to="/"
              search={{ type: "project" }}
              className="flex items-center justify-center gap-1.5 rounded-full py-1 text-muted-foreground transition-colors hover:bg-[var(--public-accent-soft)] hover:text-foreground"
            >
              <span>项目</span>
              <span className="font-mono font-semibold text-foreground tabular-nums">
                {shell.stats.projectCount}
              </span>
            </Link>
          </div>

          <div className="flex items-center justify-center border-t border-border pt-2.5 text-muted-foreground text-xs">
            <Link
              to="/about"
              className="rounded-full px-2.5 py-1 transition-colors hover:bg-[var(--public-accent-soft)] hover:text-foreground"
            >
              关于
            </Link>
          </div>
        </CardPanel>
      </Card>

      {shell.tags.length > 0 && (
        <Card className={hasToc ? undefined : "lg:sticky lg:top-4"}>
          <CardPanel className="flex flex-col gap-2.5 p-3.5">
            <h2 className="relative pl-3 font-heading text-sm font-semibold tracking-tight text-foreground before:absolute before:top-1/2 before:left-0 before:h-4 before:w-1 before:-translate-y-1/2 before:rounded-full before:bg-[var(--public-accent)]">
              标签
            </h2>
            <div className="flex flex-wrap gap-1.5">
              {shell.tags.map((tag) => (
                <Badge
                  key={tag.name}
                  variant="secondary"
                  size="sm"
                  render={<Link to="/" search={{ tag: tag.name }} />}
                >
                  <span>{tag.name}</span>
                  <span className="opacity-60 tabular-nums">{tag.count}</span>
                </Badge>
              ))}
            </div>
          </CardPanel>
        </Card>
      )}

      {hasToc && <ArticleTocCard items={toc} />}
    </aside>
  );
}

function PublicDocument({
  children,
  pathname,
  shell,
}: Readonly<{ children: ReactNode; pathname: string; shell?: PublicShellPayload }>) {
  const router = useRouter();
  const matches = useMatches();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);

  const isDark = useSyncExternalStore(
    subscribeTheme,
    () => document.documentElement.classList.contains("dark"),
    () => false,
  );
  const activeNavHref =
    pathname === "/" || pathname.startsWith("/articles") || pathname.startsWith("/projects")
      ? "/"
      : (navLinks.find((link) => link.href !== "/" && pathname.startsWith(link.href))?.href ??
        null);
  const isAuthoringScaffold = pathname.endsWith("/new");
  const isDetailPage =
    (pathname.startsWith("/articles/") || pathname.startsWith("/projects/")) &&
    !isAuthoringScaffold;
  const pageContext: AgentPageContext | null = (() => {
    if (!isDetailPage) return null;
    const match = matches.find(
      (item) => item.routeId === "/articles/$slug" || item.routeId === "/projects/$slug",
    );
    const data = match?.loaderData as { title?: unknown } | null | undefined;
    const title = typeof data?.title === "string" ? data.title.trim() : "";
    if (!title) return null;
    return {
      kind: pathname.startsWith("/articles/") ? "article" : "project",
      title,
      path: pathname,
    };
  })();
  const articleToc: readonly ArticleTocItem[] = (() => {
    if (!pathname.startsWith("/articles/") || isAuthoringScaffold) return [];
    const match = matches.find((item) => item.routeId === "/articles/$slug");
    const data = match?.loaderData as { toc?: unknown } | null | undefined;
    if (!Array.isArray(data?.toc)) return [];
    return data.toc.filter(
      (item): item is ArticleTocItem =>
        Boolean(item) &&
        typeof item === "object" &&
        typeof (item as { id?: unknown }).id === "string" &&
        typeof (item as { text?: unknown }).text === "string" &&
        typeof (item as { depth?: unknown }).depth === "number",
    );
  })();
  const resolvedShell: PublicShellPayload = shell ?? {
    profile: { name: "子衿", role: "", avatar: "/logo.jpg", bio: "" },
    tags: [],
    stats: { articleCount: 0, projectCount: 0 },
  };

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
        {publicDockFontSubsets.flatMap(({ media, files }) =>
          files.map((file) => (
            <link
              key={file}
              rel="preload"
              href={`/fonts/oppo-sans/${file}.woff2`}
              as="font"
              type="font/woff2"
              crossOrigin="anonymous"
              media={media}
            />
          )),
        )}
        <HeadContent />
      </head>
      <body className="public-surface relative min-h-svh" lang="zh-CN" suppressHydrationWarning>
        <div className="isolate relative flex min-h-svh flex-1 flex-col">
          <ToastProvider position="top-center">
            {isAuthoringScaffold ? (
              <main className="min-w-0 flex-1 pb-24">{children}</main>
            ) : (
              <div
                data-slot="public-layout"
                className={`mx-auto grid w-full max-w-[75rem] flex-1 grid-cols-1 items-start gap-3.5 px-3 pt-3.5 sm:px-4 sm:pt-4 lg:grid-cols-[17.5rem_minmax(0,1fr)] ${
                  isDetailPage ? "pb-10" : "pb-24"
                }`}
              >
                <PublicSidebar shell={resolvedShell} toc={articleToc} />
                <main
                  data-slot="public-main"
                  className="order-1 min-w-0 overflow-x-clip lg:order-2"
                >
                  {children}
                </main>
              </div>
            )}

            {!isDetailPage && (
              <div
                data-slot="public-dock"
                className="pointer-events-none fixed inset-x-0 bottom-3 z-30 flex justify-center px-3 md:bottom-4 md:px-4"
              >
                <Dock className="pointer-events-auto flex max-w-full items-center gap-1.5">
                  <Link
                    to="/"
                    onClick={markDockNavigation}
                    aria-label="子衿的个人博客网站"
                    className="inline-flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full border border-border transition-opacity hover:opacity-85 sm:size-9"
                  >
                    <img
                      src="/logo.jpg"
                      alt="子衿的个人博客网站"
                      className="size-full object-cover"
                    />
                  </Link>

                  <div className="hidden md:contents">
                    <DockSeparator />
                    <nav aria-label="主导航">
                      <DockNavTabs activeValue={activeNavHref ?? ""}>
                        {navLinks.map((link) => {
                          const Icon = link.icon;
                          return (
                            <DockNavTab
                              key={link.href}
                              value={link.href}
                              active={activeNavHref === link.href}
                              icon={<Icon className="size-4" />}
                              label={link.label}
                              renderLink={(linkProps) => (
                                <Link to={link.href} onClick={markDockNavigation} {...linkProps} />
                              )}
                            />
                          );
                        })}
                      </DockNavTabs>
                    </nav>
                    <DockSeparator />
                  </div>

                  <DockSearch
                    active={pathname === "/search"}
                    icon={<SearchIcon className="size-4" />}
                    onSearch={(q) => {
                      markDockNavigation();
                      void router.navigate({ to: "/search", search: q ? { q } : {} });
                    }}
                  />

                  <DockSeparator className="hidden md:inline-block" />

                  <ThemeToggle
                    id="theme-toggle"
                    isDark={isDark}
                    onToggle={toggleTheme}
                    onClick={clearTransitionMarkers}
                    variant="circle-blur"
                    start="bottom-right"
                    className="size-8 shrink-0 rounded-full before:rounded-full sm:size-9"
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
                            className="size-8 rounded-full before:rounded-full"
                          />
                        }
                      >
                        <MenuIcon className="size-4" />
                      </SheetTrigger>
                      <SheetPopup id="mobile-menu" side="right" className="w-72 sm:max-w-xs">
                        <SheetHeader>
                          <SheetTitle>导航</SheetTitle>
                        </SheetHeader>
                        <SheetPanel className="flex flex-col gap-5">
                          <form
                            action="/search"
                            method="get"
                            role="search"
                            className="w-full"
                            onSubmit={(event) => {
                              event.preventDefault();
                              const raw = new FormData(event.currentTarget).get("q");
                              const q = typeof raw === "string" ? raw.trim() : "";
                              setMobileNavOpen(false);
                              markDockNavigation();
                              void router.navigate({ to: "/search", search: q ? { q } : {} });
                            }}
                          >
                            <InputGroup>
                              <InputGroupInput
                                type="search"
                                name="q"
                                placeholder="搜索…"
                                aria-label="搜索内容"
                              />
                              <InputGroupAddon align="inline-end">
                                <Button
                                  type="submit"
                                  variant="ghost"
                                  size="icon-xs"
                                  aria-label="搜索"
                                >
                                  <SearchIcon className="size-3.5" />
                                </Button>
                              </InputGroupAddon>
                            </InputGroup>
                          </form>

                          <nav aria-label="移动端导航" className="flex flex-col gap-0.5">
                            {navLinks.map((link) => {
                              const Icon = link.icon;
                              const isActive = activeNavHref === link.href;
                              return (
                                <Button
                                  key={link.href}
                                  variant={isActive ? "secondary" : "ghost"}
                                  className="justify-start gap-2.5 text-base font-medium sm:text-base"
                                  render={
                                    <Link
                                      to={link.href}
                                      onClick={() => {
                                        markDockNavigation();
                                        setMobileNavOpen(false);
                                      }}
                                    />
                                  }
                                >
                                  <Icon className="size-4" />
                                  <span>{link.label}</span>
                                </Button>
                              );
                            })}
                          </nav>
                        </SheetPanel>
                      </SheetPopup>
                    </Sheet>
                  </div>
                </Dock>
              </div>
            )}

            {!isAuthoringScaffold && !chatOpen && (
              <BackToTop
                className={
                  isDetailPage
                    ? "right-4 bottom-[4.375rem] sm:right-3.5 sm:bottom-[4.5rem] lg:right-6 lg:bottom-[4.75rem]"
                    : "right-4 bottom-[8.125rem] sm:right-3.5 sm:bottom-[8rem] lg:right-6 min-[1440px]:bottom-[4.75rem]"
                }
              />
            )}

            <AgentChat
              currentPath={pathname}
              pageContext={pageContext}
              dockHidden={isDetailPage}
              onPanelOpenChange={setChatOpen}
              onNavigate={(href) => void router.navigate({ href })}
            />
          </ToastProvider>
        </div>

        <Scripts />
      </body>
    </html>
  );
}
