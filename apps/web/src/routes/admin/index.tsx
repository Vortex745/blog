import { Link, createFileRoute } from "@tanstack/react-router";
import { Card, CardDescription, CardHeader, CardTitle } from "@blog/ui/ui/card";
import {
  FileTextIcon,
  HomeIcon,
  ImagesIcon,
  InfoIcon,
  KeyRoundIcon,
  NewspaperIcon,
} from "lucide-react";

export const Route = createFileRoute("/admin/")({
  head: () => ({ meta: [{ title: "子衿的个人博客后台" }] }),
  component: AdminDashboardPage,
});

const dashboardCards = [
  {
    href: "/admin/home",
    title: "首页管理",
    description: "编辑前言、引言等首页内容",
    icon: HomeIcon,
  },
  {
    href: "/admin/projects",
    title: "项目管理",
    description: "添加、编辑和发布项目",
    icon: FileTextIcon,
  },
  {
    href: "/admin/articles",
    title: "文章管理",
    description: "撰写、编辑和发布文章",
    icon: NewspaperIcon,
  },
  {
    href: "/admin/gallery",
    title: "图库管理",
    description: "上传和管理图片资源",
    icon: ImagesIcon,
  },
  {
    href: "/admin/about",
    title: "关于管理",
    description: "编辑个人简介和联系信息",
    icon: InfoIcon,
  },
  {
    href: "/admin/api",
    title: "API 管理",
    description: "配置 LLM API 连接和 AI 润色",
    icon: KeyRoundIcon,
  },
] as const;

function AdminDashboardPage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="font-heading text-2xl font-semibold tracking-tight text-foreground">
          欢迎回来
        </h1>
        <p className="text-muted-foreground text-sm">选择左侧菜单开始管理您的网站内容。</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {dashboardCards.map((item) => {
          const Icon = item.icon;
          return (
            <Card
              key={item.href}
              render={<Link to={item.href} />}
              className="group transition-colors hover:border-ring/40 hover:bg-accent/30"
            >
              <CardHeader className="gap-3">
                <div className="flex size-10 items-center justify-center rounded-xl border bg-muted/60 text-foreground transition-colors group-hover:bg-background">
                  <Icon className="size-5" />
                </div>
                <div className="flex flex-col gap-1">
                  <CardTitle className="text-base">{item.title}</CardTitle>
                  <CardDescription>{item.description}</CardDescription>
                </div>
              </CardHeader>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
