import { Link, createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ActionSwapIcon } from "@blog/ui/motion/action-swap";
import { AnimatedBadge } from "@blog/ui/motion/animated-badge";
import {
  MotionBarChart,
  type BarChartBucket,
  type BarChartSeries,
} from "@blog/ui/motion/bar-chart";
import {
  MotionCollapsible,
  MotionCollapsibleIndicator,
  MotionCollapsiblePanel,
  MotionCollapsibleTrigger,
} from "@blog/ui/motion/collapsible";
import { RollingNumber } from "@blog/ui/motion/digit-swap";
import { MotionDonutChart, type DonutSegment } from "@blog/ui/motion/donut-chart";
import { MotionPill, MotionPillGroup } from "@blog/ui/motion/layout-pill";
import { SharedLayoutBg, SharedLayoutBgItem } from "@blog/ui/motion/shared-layout-bg";
import { Alert, AlertDescription, AlertTitle } from "@blog/ui/ui/alert";
import { Badge } from "@blog/ui/ui/badge";
import { Button } from "@blog/ui/ui/button";
import {
  Card,
  CardAction,
  CardDescription,
  CardFooter,
  CardHeader,
  CardPanel,
  CardTitle,
} from "@blog/ui/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@blog/ui/ui/empty";
import {
  Progress,
  ProgressIndicator,
  ProgressLabel,
  ProgressTrack,
  ProgressValue,
} from "@blog/ui/ui/progress";
import { Separator } from "@blog/ui/ui/separator";
import { Skeleton } from "@blog/ui/ui/skeleton";
import {
  ArrowRightIcon,
  CheckIcon,
  FileTextIcon,
  FolderKanbanIcon,
  HomeIcon,
  ImagesIcon,
  InfoIcon,
  KeyRoundIcon,
  LoaderCircleIcon,
  NewspaperIcon,
  RefreshCwIcon,
  TagIcon,
} from "lucide-react";
import { useMemo, useState } from "react";
import type {
  AdminDashboardKind,
  AdminDashboardScope,
  AdminDashboardSummary,
} from "../../lib/server/admin-dashboard";
import { getAdminDashboardPayload } from "../../lib/server/data";

export const Route = createFileRoute("/admin/")({
  head: () => ({ meta: [{ title: "子衿的个人博客后台" }] }),
  loader: () => getAdminDashboardPayload(),
  component: AdminDashboardPage,
});

const SCOPE_OPTIONS: ReadonlyArray<{ id: AdminDashboardScope; label: string }> = [
  { id: "all", label: "全部" },
  { id: "last90Days", label: "近 90 天" },
  { id: "last30Days", label: "近 30 天" },
];

const CHART_WINDOW_OPTIONS = [
  { id: 6 as const, label: "近 6 个月" },
  { id: 12 as const, label: "近 12 个月" },
];

const ACTIVITY_FILTER_OPTIONS: ReadonlyArray<{ id: "all" | AdminDashboardKind; label: string }> = [
  { id: "all", label: "全部" },
  { id: "article", label: "文章" },
  { id: "project", label: "项目" },
  { id: "gallery", label: "图库" },
];

const CHART_SERIES: readonly BarChartSeries[] = [
  { key: "articles", label: "文章", color: "var(--chart-1)" },
  { key: "projects", label: "项目", color: "var(--chart-2)" },
  { key: "gallery", label: "图库", color: "var(--chart-3)" },
];

const KIND_META: Record<AdminDashboardKind, { label: string; color: string }> = {
  article: { label: "文章", color: "var(--chart-1)" },
  project: { label: "项目", color: "var(--chart-2)" },
  gallery: { label: "图库", color: "var(--chart-3)" },
};

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function formatBytes(bytes: number): string {
  if (bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function DashboardLoadingSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="正在加载仪表盘数据">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-7 w-36" />
          <Skeleton className="h-4 w-72" />
        </div>
        <Skeleton className="h-9 w-56" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((idx) => (
          <Card key={idx}>
            <CardHeader className="gap-3">
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-8 w-16" />
              <Skeleton className="h-3.5 w-28" />
            </CardHeader>
          </Card>
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-12">
        <Skeleton className="h-72 rounded-2xl lg:col-span-7" />
        <Skeleton className="h-72 rounded-2xl lg:col-span-5" />
      </div>
    </div>
  );
}

function AdminDashboardPage() {
  const initialData = Route.useLoaderData();
  const [scope, setScope] = useState<AdminDashboardScope>("all");
  const [chartMonths, setChartMonths] = useState<6 | 12>(6);
  const [selectedKind, setSelectedKind] = useState<AdminDashboardKind | null>(null);
  const [manualRefreshed, setManualRefreshed] = useState(false);

  const dashboardQuery = useQuery<AdminDashboardSummary>({
    queryKey: ["admin-dashboard"],
    queryFn: async () => {
      const payload = await getAdminDashboardPayload();
      if (!payload) {
        throw new Error("未获取到仪表盘数据，请重新登录后重试");
      }
      return payload;
    },
    initialData: initialData ?? undefined,
    staleTime: 30_000,
  });

  const data = dashboardQuery.data;

  const [healthDetailsOpen, setHealthDetailsOpen] = useState(() => {
    if (!initialData) return false;
    return (
      initialData.health.articlesMissingCover > 0 ||
      initialData.health.articlesMissingTags > 0 ||
      initialData.health.projectsMissingUrl > 0
    );
  });

  const scopeCounts = data ? data.ranges[scope] : null;

  const barBuckets: BarChartBucket[] = useMemo(() => {
    if (!data) return [];
    return data.monthlySeries.slice(-chartMonths).map((point) => ({
      id: point.id,
      label: point.label,
      fullLabel: point.fullLabel,
      values: {
        articles: point.articles,
        projects: point.projects,
        gallery: point.gallery,
      },
    }));
  }, [data, chartMonths]);

  const donutSegments: DonutSegment[] = useMemo(() => {
    if (!scopeCounts || !data) return [];
    return [
      {
        id: "article",
        name: "文章",
        color: "var(--chart-1)",
        value: scopeCounts.articles,
        detail:
          data.health.articlesMissingCover > 0
            ? `${data.health.articlesMissingCover} 篇待补封面`
            : "封面状态良好",
      },
      {
        id: "project",
        name: "项目",
        color: "var(--chart-2)",
        value: scopeCounts.projects,
        detail:
          data.health.projectsMissingUrl > 0
            ? `${data.health.projectsMissingUrl} 个未填链接`
            : "链接配置完整",
      },
      {
        id: "gallery",
        name: "图库",
        color: "var(--chart-3)",
        value: scopeCounts.gallery,
        detail:
          data.health.uploadsFileCount > 0
            ? `本地 ${data.health.uploadsFileCount} 文件 · ${formatBytes(data.health.uploadsTotalBytes)}`
            : "暂无本地上传文件",
      },
    ];
  }, [scopeCounts, data]);

  const filteredActivity = useMemo(() => {
    if (!data) return [];
    const referenceMs = new Date(data.generatedAt).getTime();
    const cutoffMs =
      scope === "last30Days"
        ? referenceMs - 30 * MS_PER_DAY
        : scope === "last90Days"
          ? referenceMs - 90 * MS_PER_DAY
          : Number.NEGATIVE_INFINITY;

    return data.recentActivity
      .filter((item) => {
        if (selectedKind && item.kind !== selectedKind) return false;
        const itemMs = new Date(item.date).getTime();
        return Number.isNaN(itemMs) || itemMs >= cutoffMs;
      })
      .slice(0, 6);
  }, [data, scope, selectedKind]);

  async function handleRefresh() {
    setManualRefreshed(false);
    const result = await dashboardQuery.refetch();
    if (result.isSuccess) {
      setManualRefreshed(true);
    }
  }

  if (dashboardQuery.isPending && !data) {
    return <DashboardLoadingSkeleton />;
  }

  if (dashboardQuery.isError && !data) {
    return (
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-1">
          <h1 className="font-heading text-2xl font-semibold tracking-tight text-foreground">
            站点仪表盘
          </h1>
          <p className="text-muted-foreground text-sm">选择左侧菜单开始管理您的网站内容。</p>
        </div>
        <Alert variant="error">
          <AlertTitle>仪表盘数据加载失败</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            <span>
              {dashboardQuery.error instanceof Error
                ? dashboardQuery.error.message
                : "请检查服务状态后重试。"}
            </span>
            <Button size="sm" variant="outline" onClick={() => void handleRefresh()}>
              重试加载
            </Button>
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  if (!data || !scopeCounts) {
    return <DashboardLoadingSkeleton />;
  }

  const readinessChecks = [
    {
      id: "home",
      label: "首页每日前言",
      status: data.health.homeGeneratedToday ? ("success" as const) : ("warning" as const),
      badge: data.health.homeGeneratedToday ? "今日已生成" : "今日待生成",
      detail: data.health.homeGeneratedDate
        ? `最近生成：${data.health.homeGeneratedDate}`
        : "尚未生成每日文案",
      href: "/admin/home" as const,
    },
    {
      id: "llm",
      label: "LLM API 连接",
      status: data.health.llmConfigured ? ("success" as const) : ("warning" as const),
      badge: data.health.llmConfigured ? "已配置" : "未配置",
      detail: data.health.llmConfigured
        ? `${data.health.llmModel}${data.health.llmHost ? ` · ${data.health.llmHost}` : ""}`
        : "配置后可启用首页生成与 AI 润色",
      href: "/admin/api" as const,
    },
    {
      id: "agent",
      label: "访客 AI 助手桥接",
      status: data.health.agentBridgeConfigured ? ("success" as const) : ("neutral" as const),
      badge: data.health.agentBridgeConfigured ? "已接入" : "未启用",
      detail: data.health.agentBridgeConfigured
        ? "AGENT_BRIDGE_URL 已配置"
        : "未配置 AGENT_BRIDGE_URL",
      href: "/admin/api" as const,
    },
    {
      id: "about",
      label: "关于页个人资料",
      status: data.health.aboutComplete ? ("success" as const) : ("warning" as const),
      badge: data.health.aboutComplete ? "已完善" : "待补充",
      detail: `${data.health.aboutName || "未设置署名"} · ${data.health.skillsCount} 项技能`,
      href: "/admin/about" as const,
    },
  ];

  const readyCount = readinessChecks.filter((item) => item.status === "success").length;
  const readinessPercent = Math.round((readyCount / readinessChecks.length) * 100);

  const contentGaps = [
    data.health.articlesMissingCover > 0
      ? {
          id: "missing-cover",
          text: `${data.health.articlesMissingCover} 篇文章未设置封面图`,
          href: "/admin/articles" as const,
          action: "去补充",
        }
      : null,
    data.health.articlesMissingTags > 0
      ? {
          id: "missing-tags",
          text: `${data.health.articlesMissingTags} 篇文章缺少标签分类`,
          href: "/admin/articles" as const,
          action: "去标注",
        }
      : null,
    data.health.projectsMissingUrl > 0
      ? {
          id: "missing-url",
          text: `${data.health.projectsMissingUrl} 个项目尚未填写访问链接`,
          href: "/admin/projects" as const,
          action: "去完善",
        }
      : null,
  ].filter((item): item is NonNullable<typeof item> => item !== null);

  const quickModules = [
    {
      href: "/admin/articles" as const,
      title: "文章管理",
      description: "撰写、编辑和发布文章",
      icon: NewspaperIcon,
      meta: `${data.counts.articles} 篇`,
    },
    {
      href: "/admin/projects" as const,
      title: "项目管理",
      description: "添加、编辑和发布项目",
      icon: FileTextIcon,
      meta: `${data.counts.projects} 个`,
    },
    {
      href: "/admin/gallery" as const,
      title: "图库管理",
      description: "上传和管理图片资源",
      icon: ImagesIcon,
      meta: `${data.counts.gallery} 张`,
    },
    {
      href: "/admin/home" as const,
      title: "首页管理",
      description: "编辑前言、引言等首页内容",
      icon: HomeIcon,
      meta: data.health.homeGeneratedToday ? "今日已生成" : "待生成",
    },
    {
      href: "/admin/about" as const,
      title: "关于管理",
      description: "编辑个人简介和联系信息",
      icon: InfoIcon,
      meta: data.health.aboutComplete ? "已完善" : "待补充",
    },
    {
      href: "/admin/api" as const,
      title: "API 管理",
      description: "配置 LLM API 连接和 AI 润色",
      icon: KeyRoundIcon,
      meta: data.health.llmConfigured ? "已配置" : "未配置",
    },
  ];

  const refreshIconKey = dashboardQuery.isFetching ? "loading" : manualRefreshed ? "done" : "idle";

  return (
    <div id="admin-dashboard" className="flex flex-col gap-6">
      {/* Header & scope controls */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="font-heading text-2xl font-semibold tracking-tight text-foreground">
            站点仪表盘
          </h1>
          <p className="text-muted-foreground text-sm">
            查看内容资产与系统运行状态，或选择左侧菜单开始管理您的网站内容。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <MotionPillGroup id="dashboard-scope">
            <div
              role="tablist"
              aria-label="统计时间范围"
              className="inline-flex items-center gap-0.5 rounded-lg border bg-muted/60 p-0.5"
            >
              {SCOPE_OPTIONS.map((option) => {
                const active = scope === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setScope(option.id)}
                    className={`relative isolate cursor-pointer rounded-md px-2.5 py-1.5 font-medium text-xs transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      active ? "text-foreground" : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {active && (
                      <MotionPill className="rounded-md bg-background shadow-xs dark:bg-input" />
                    )}
                    <span className="relative z-10">{option.label}</span>
                  </button>
                );
              })}
            </div>
          </MotionPillGroup>

          <Button
            id="btn-refresh-dashboard"
            type="button"
            variant="outline"
            size="sm"
            disabled={dashboardQuery.isFetching}
            onClick={() => void handleRefresh()}
          >
            <ActionSwapIcon value={refreshIconKey} animation="roll" className="size-3.5">
              {refreshIconKey === "loading" ? (
                <LoaderCircleIcon className="size-3.5 motion-safe:animate-spin" />
              ) : refreshIconKey === "done" ? (
                <CheckIcon className="size-3.5 text-success-foreground" />
              ) : (
                <RefreshCwIcon className="size-3.5" />
              )}
            </ActionSwapIcon>
            <span>{dashboardQuery.isFetching ? "刷新中" : "刷新数据"}</span>
          </Button>
        </div>
      </div>

      {dashboardQuery.isError && (
        <Alert variant="error">
          <AlertDescription>
            刷新失败，当前展示上次同步的数据（{data.syncedTimeLabel}）。
          </AlertDescription>
        </Alert>
      )}

      {/* Real KPI summary cards with DigitSwap */}
      <section aria-label="核心内容指标" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card
          render={<Link to="/admin/articles" />}
          className="group min-w-0 transition-colors hover:border-ring/40 hover:bg-accent/25"
        >
          <CardHeader className="gap-2 pb-4">
            <div className="flex items-center justify-between text-muted-foreground text-xs">
              <span>文章数</span>
              <NewspaperIcon className="size-4 text-muted-foreground/80" />
            </div>
            <div className="font-heading text-3xl font-semibold tracking-tight text-foreground">
              <RollingNumber value={scopeCounts.articles} />
            </div>
            <CardDescription className="text-xs">
              {data.health.articlesMissingCover > 0
                ? `${data.health.articlesMissingCover} 篇待补充封面`
                : `全站累计 ${data.counts.articles} 篇`}
            </CardDescription>
          </CardHeader>
        </Card>

        <Card
          render={<Link to="/admin/projects" />}
          className="group min-w-0 transition-colors hover:border-ring/40 hover:bg-accent/25"
        >
          <CardHeader className="gap-2 pb-4">
            <div className="flex items-center justify-between text-muted-foreground text-xs">
              <span>项目数</span>
              <FolderKanbanIcon className="size-4 text-muted-foreground/80" />
            </div>
            <div className="font-heading text-3xl font-semibold tracking-tight text-foreground">
              <RollingNumber value={scopeCounts.projects} />
            </div>
            <CardDescription className="text-xs">
              {data.health.projectsMissingUrl > 0
                ? `${data.health.projectsMissingUrl} 个待补项目链接`
                : `全站累计 ${data.counts.projects} 个`}
            </CardDescription>
          </CardHeader>
        </Card>

        <Card
          render={<Link to="/admin/gallery" />}
          className="group min-w-0 transition-colors hover:border-ring/40 hover:bg-accent/25"
        >
          <CardHeader className="gap-2 pb-4">
            <div className="flex items-center justify-between text-muted-foreground text-xs">
              <span>图库资源</span>
              <ImagesIcon className="size-4 text-muted-foreground/80" />
            </div>
            <div className="font-heading text-3xl font-semibold tracking-tight text-foreground">
              <RollingNumber value={scopeCounts.gallery} />
            </div>
            <CardDescription className="text-xs">
              上传目录 {data.health.uploadsFileCount} 文件 ·{" "}
              {formatBytes(data.health.uploadsTotalBytes)}
            </CardDescription>
          </CardHeader>
        </Card>

        <Card className="min-w-0">
          <CardHeader className="gap-2 pb-4">
            <div className="flex items-center justify-between text-muted-foreground text-xs">
              <span>创作字数</span>
              <TagIcon className="size-4 text-muted-foreground/80" />
            </div>
            <div className="font-heading text-3xl font-semibold tracking-tight text-foreground">
              <RollingNumber value={scopeCounts.totalWords} />
            </div>
            <CardDescription className="text-xs">
              覆盖 {scopeCounts.uniqueTags} 个独立标签 · 同步于 {data.syncedTimeLabel}
            </CardDescription>
          </CardHeader>
        </Card>
      </section>

      {/* Visual analytics row: publishing rhythm bar chart + content composition donut */}
      <section aria-label="内容趋势与构成" className="grid gap-6 lg:grid-cols-12">
        <Card className="min-w-0 lg:col-span-7">
          <CardHeader className="flex flex-col gap-3 sm:grid">
            <CardTitle className="text-base">内容发布节奏</CardTitle>
            <CardDescription>按月统计文章、项目与图库的实际发布数量。</CardDescription>
            <CardAction className="self-start justify-self-start sm:justify-self-end">
              <MotionPillGroup id="chart-window">
                <div
                  role="tablist"
                  aria-label="图表时间跨度"
                  className="inline-flex items-center gap-0.5 rounded-lg border bg-muted/60 p-0.5"
                >
                  {CHART_WINDOW_OPTIONS.map((option) => {
                    const active = chartMonths === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setChartMonths(option.id)}
                        className={`relative isolate cursor-pointer rounded-md px-2 py-1 font-medium text-xs transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                          active ? "text-foreground" : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {active && (
                          <MotionPill className="rounded-md bg-background shadow-xs dark:bg-input" />
                        )}
                        <span className="relative z-10">{option.label}</span>
                      </button>
                    );
                  })}
                </div>
              </MotionPillGroup>
            </CardAction>
          </CardHeader>
          <CardPanel>
            <MotionBarChart
              buckets={barBuckets}
              series={CHART_SERIES}
              label={`近 ${chartMonths} 个月内容发布节奏`}
              emptyMessage={`近 ${chartMonths} 个月暂无发布记录，可在文章或项目管理中创建新内容。`}
            />
          </CardPanel>
        </Card>

        <Card className="min-w-0 lg:col-span-5">
          <CardHeader>
            <CardTitle className="text-base">内容资产构成</CardTitle>
            <CardDescription>点击扇区或图例可联动筛选下方最近更新列表。</CardDescription>
            {selectedKind && (
              <CardAction>
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  onClick={() => setSelectedKind(null)}
                >
                  清除筛选
                </Button>
              </CardAction>
            )}
          </CardHeader>
          <CardPanel>
            <MotionDonutChart
              segments={donutSegments}
              selectedId={selectedKind}
              onSelect={(id) => setSelectedKind(id ? (id as AdminDashboardKind) : null)}
              totalLabel={scope === "all" ? "全站条目" : "区间条目"}
              emptyLabel="暂无条目"
              label="内容资产构成占比"
            />
          </CardPanel>
        </Card>
      </section>

      {/* Operational readiness + Recent activity */}
      <section aria-label="运行状态与最近更新" className="grid gap-6 lg:grid-cols-12">
        <Card className="min-w-0 lg:col-span-5">
          <CardHeader>
            <CardTitle className="text-base">运行状态与健康度</CardTitle>
            <CardDescription>基于当前 SQLite 内容与服务端配置实时检测。</CardDescription>
            <CardAction>
              <AnimatedBadge
                status={readinessPercent === 100 ? "success" : "info"}
                contentKey={`ready-${readyCount}`}
              >
                {readyCount}/{readinessChecks.length} 就绪
              </AnimatedBadge>
            </CardAction>
          </CardHeader>
          <CardPanel className="flex flex-col gap-4">
            <Progress value={readinessPercent}>
              <div className="flex items-center justify-between gap-2">
                <ProgressLabel className="text-muted-foreground text-xs">
                  站点配置完成度
                </ProgressLabel>
                <ProgressValue className="font-medium text-xs" />
              </div>
              <ProgressTrack>
                <ProgressIndicator />
              </ProgressTrack>
            </Progress>

            <SharedLayoutBg className="flex flex-col gap-1">
              {readinessChecks.map((item) => (
                <SharedLayoutBgItem key={item.id} itemId={item.id}>
                  <Link
                    to={item.href}
                    className="flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-sm text-foreground">{item.label}</p>
                      <p className="truncate text-muted-foreground text-xs">{item.detail}</p>
                    </div>
                    <AnimatedBadge status={item.status} contentKey={`${item.id}-${item.badge}`}>
                      {item.badge}
                    </AnimatedBadge>
                  </Link>
                </SharedLayoutBgItem>
              ))}
            </SharedLayoutBg>

            <Separator />

            <MotionCollapsible open={healthDetailsOpen} onOpenChange={setHealthDetailsOpen}>
              <MotionCollapsibleTrigger className="flex w-full cursor-pointer items-center justify-between rounded-lg px-2 py-1.5 text-left font-medium text-sm text-foreground outline-none transition-colors hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring">
                <span className="flex items-center gap-2">
                  <span>内容完善度检查</span>
                  <Badge variant={contentGaps.length === 0 ? "success" : "warning"} size="sm">
                    {contentGaps.length === 0 ? "无缺项" : `${contentGaps.length} 项待处理`}
                  </Badge>
                </span>
                <MotionCollapsibleIndicator className="text-muted-foreground" />
              </MotionCollapsibleTrigger>
              <MotionCollapsiblePanel className="pt-2">
                {contentGaps.length === 0 ? (
                  <p className="rounded-lg bg-muted/40 px-3 py-2.5 text-muted-foreground text-xs">
                    当前已发布内容的封面、标签和项目链接均无缺漏。
                  </p>
                ) : (
                  <ul className="flex flex-col gap-1.5">
                    {contentGaps.map((gap) => (
                      <li
                        key={gap.id}
                        className="flex items-center justify-between gap-2 rounded-lg border bg-muted/25 px-3 py-2 text-xs"
                      >
                        <span className="text-foreground">{gap.text}</span>
                        <Button size="xs" variant="ghost" render={<Link to={gap.href} />}>
                          <span>{gap.action}</span>
                          <ArrowRightIcon />
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </MotionCollapsiblePanel>
            </MotionCollapsible>
          </CardPanel>
        </Card>

        <Card className="flex min-w-0 flex-col lg:col-span-7">
          <CardHeader className="flex flex-col gap-3 sm:grid">
            <CardTitle className="text-base">最近更新动态</CardTitle>
            <CardDescription>按最近编辑时间排序，点击条目直接前往管理页。</CardDescription>
            <CardAction className="self-start justify-self-start sm:justify-self-end">
              <MotionPillGroup id="activity-filter">
                <div
                  role="tablist"
                  aria-label="筛选动态类型"
                  className="inline-flex items-center gap-0.5 rounded-lg border bg-muted/60 p-0.5"
                >
                  {ACTIVITY_FILTER_OPTIONS.map((option) => {
                    const active =
                      option.id === "all" ? selectedKind === null : selectedKind === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setSelectedKind(option.id === "all" ? null : option.id)}
                        className={`relative isolate cursor-pointer rounded-md px-2 py-1 font-medium text-xs transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                          active ? "text-foreground" : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {active && (
                          <MotionPill className="rounded-md bg-background shadow-xs dark:bg-input" />
                        )}
                        <span className="relative z-10">{option.label}</span>
                      </button>
                    );
                  })}
                </div>
              </MotionPillGroup>
            </CardAction>
          </CardHeader>

          <CardPanel className="flex flex-1 flex-col gap-4">
            {filteredActivity.length > 0 ? (
              <SharedLayoutBg className="flex flex-col gap-1">
                {filteredActivity.map((item) => {
                  const meta = KIND_META[item.kind];
                  return (
                    <SharedLayoutBgItem key={item.id} itemId={item.id}>
                      <Link
                        to={item.adminHref}
                        className="flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-2.5">
                          <span
                            aria-hidden="true"
                            className="size-2 shrink-0 rounded-full"
                            style={{ backgroundColor: meta.color }}
                          />
                          <span className="truncate font-medium text-sm text-foreground">
                            {item.title}
                          </span>
                          <Badge variant="outline" size="sm" className="shrink-0">
                            {meta.label}
                          </Badge>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <div className="hidden items-center gap-1 sm:flex">
                            {item.tags.slice(0, 2).map((tag) => (
                              <Badge key={tag} variant="secondary" size="sm">
                                {tag}
                              </Badge>
                            ))}
                          </div>
                          <time className="text-muted-foreground text-xs tabular-nums">
                            {item.shortUpdatedDate}
                          </time>
                        </div>
                      </Link>
                    </SharedLayoutBgItem>
                  );
                })}
              </SharedLayoutBg>
            ) : (
              <Empty className="my-auto py-8">
                <EmptyMedia variant="icon">
                  <NewspaperIcon />
                </EmptyMedia>
                <EmptyHeader>
                  <EmptyTitle>
                    {selectedKind || scope !== "all" ? "当前筛选下暂无记录" : "还没有发布任何内容"}
                  </EmptyTitle>
                  <EmptyDescription>
                    {selectedKind || scope !== "all"
                      ? "尝试切换时间范围或清空分类筛选查看全部内容。"
                      : "从撰写第一篇文章或添加一个展示项目开始。"}
                  </EmptyDescription>
                </EmptyHeader>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {selectedKind || scope !== "all" ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setSelectedKind(null);
                        setScope("all");
                      }}
                    >
                      查看全部内容
                    </Button>
                  ) : (
                    <>
                      <Button size="sm" render={<Link to="/admin/articles" />}>
                        管理文章
                      </Button>
                      <Button size="sm" variant="outline" render={<Link to="/admin/projects" />}>
                        管理项目
                      </Button>
                    </>
                  )}
                </div>
              </Empty>
            )}
          </CardPanel>

          {data.topTags.length > 0 && (
            <CardFooter className="flex flex-wrap items-center gap-2 border-t pt-4">
              <span className="text-muted-foreground text-xs">高频标签</span>
              {data.topTags.map((item) => (
                <Badge key={item.tag} variant="secondary" size="sm" className="gap-1">
                  <span>{item.tag}</span>
                  <span className="text-muted-foreground tabular-nums">{item.count}</span>
                </Badge>
              ))}
            </CardFooter>
          )}
        </Card>
      </section>

      {/* Quick access module grid */}
      <section aria-label="快捷管理入口" className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="font-heading text-base font-semibold tracking-tight text-foreground">
            管理模块入口
          </h2>
          <span className="text-muted-foreground text-xs">共 {quickModules.length} 个功能区</span>
        </div>

        <SharedLayoutBg
          pillClassName="rounded-2xl bg-accent/55"
          className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
        >
          {quickModules.map((item) => {
            const Icon = item.icon;
            return (
              <SharedLayoutBgItem key={item.href} itemId={item.href}>
                <Card
                  render={<Link to={item.href} />}
                  className="group h-full bg-card/90 transition-colors hover:border-ring/40"
                >
                  <CardHeader className="gap-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex size-9 items-center justify-center rounded-xl border bg-muted/60 text-foreground transition-colors group-hover:bg-background">
                        <Icon className="size-4.5" />
                      </div>
                      <Badge variant="outline" size="sm">
                        {item.meta}
                      </Badge>
                    </div>
                    <div className="flex flex-col gap-1">
                      <CardTitle className="text-base">{item.title}</CardTitle>
                      <CardDescription>{item.description}</CardDescription>
                    </div>
                  </CardHeader>
                </Card>
              </SharedLayoutBgItem>
            );
          })}
        </SharedLayoutBg>
      </section>
    </div>
  );
}
