import { Link, createFileRoute } from "@tanstack/react-router";
import { stripMarkdown } from "@blog/core/markdown";
import { COVER_IMAGE_PLACEHOLDER } from "@blog/core/placeholder-images";
import { Avatar, AvatarFallback, AvatarImage } from "@blog/ui/ui/avatar";
import { Badge } from "@blog/ui/ui/badge";
import { Button } from "@blog/ui/ui/button";
import { Card, CardPanel } from "@blog/ui/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@blog/ui/ui/empty";
import { Frame, FramePanel } from "@blog/ui/ui/frame";
import { Separator } from "@blog/ui/ui/separator";
import {
  ArrowRightIcon,
  ExternalLinkIcon,
  FolderKanbanIcon,
  GitBranchIcon,
  NewspaperIcon,
  QuoteIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
import { buildHead } from "../lib/seo";
import { getHomePayload } from "../lib/server/data";

export const Route = createFileRoute("/")({
  head: () => buildHead({ title: "子衿的个人博客网站", description: "子衿的个人博客网站" }),
  loader: () => getHomePayload(),
  component: HomePage,
});

function formatDate(dateIso: string) {
  return new Date(dateIso).toLocaleDateString("zh-CN", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

const SWAP_QUOTES = [
  { text: "代码是思想的外壳，产品是价值观的投射。", author: "" },
  { text: "Stay hungry, stay foolish.", author: "Steve Jobs" },
  { text: "好的设计让使用者感觉不到设计的存在。", author: "Dieter Rams" },
  { text: "Talk is cheap. Show me the code.", author: "Linus Torvalds" },
];

function HomePage() {
  const { profile, home, articles, projects, quote } = Route.useLoaderData();
  const quotes = [quote, ...SWAP_QUOTES];
  const [quoteIdx, setQuoteIdx] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setQuoteIdx((prev) => (prev + 1) % quotes.length);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [quotes.length]);

  const activeQuote = quotes[quoteIdx] ?? quote;
  const coverPlaceholder = COVER_IMAGE_PLACEHOLDER;

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-16 px-4 py-12 sm:px-6 lg:py-16">
      {/* Hero */}
      <section className="grid gap-8 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.85fr)] lg:items-center lg:gap-12">
        <div className="flex flex-col gap-5">
          <h1 className="font-heading text-3xl font-bold tracking-tight text-foreground whitespace-pre-line sm:text-4xl lg:text-5xl">
            {home.heroTitle || "每一次提交都是向前一步。"}
          </h1>

          <p className="max-w-xl text-muted-foreground text-base leading-relaxed sm:text-lg">
            {home.heroLead || profile.bio}
          </p>

          <div className="flex flex-wrap items-center gap-3">
            <Button size="lg" render={<Link to="/projects" />}>
              <span>浏览项目</span>
              <ArrowRightIcon />
            </Button>
            <Button variant="outline" size="lg" render={<Link to="/articles" />}>
              阅读文章
            </Button>
          </div>

          <Card
            render={<Link to="/about" />}
            className="mt-2 w-fit transition-colors hover:border-ring/40 hover:bg-accent/25"
          >
            <CardPanel className="flex items-center gap-3 px-4 py-3">
              <Avatar className="[--avatar-size:2.5rem]">
                <AvatarImage src={profile.avatar} alt={profile.name} />
                <AvatarFallback>{profile.name.slice(0, 1) || "子"}</AvatarFallback>
              </Avatar>
              <div className="flex flex-col">
                <span className="font-medium text-sm text-foreground">{profile.name}</span>
                <span className="text-muted-foreground text-xs">{profile.role}</span>
              </div>
            </CardPanel>
          </Card>
        </div>

        <Frame>
          <FramePanel className="flex min-h-44 flex-col justify-between gap-6 p-6">
            <QuoteIcon className="size-6 text-muted-foreground/60" />
            <div key={quoteIdx} className="quote-swap-enter flex min-w-0 flex-col gap-6">
              <blockquote
                id="quote-text"
                className="font-medium text-lg leading-relaxed text-foreground wrap-break-word"
              >
                {activeQuote.text}
              </blockquote>
              <div className="flex min-w-0 items-center gap-2 text-muted-foreground text-xs">
                <Separator className="w-6" />
                <span id="quote-author" className="min-w-0 wrap-break-word">
                  {activeQuote.author || "随笔"}
                </span>
              </div>
            </div>
          </FramePanel>
        </Frame>
      </section>

      <Separator />

      {/* Latest Articles */}
      <section className="flex flex-col gap-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h2 className="font-heading text-2xl font-semibold tracking-tight text-foreground">
              最新文章
            </h2>
            <p className="text-muted-foreground text-sm">技术、设计与生活的思考</p>
          </div>
          <Button variant="ghost" size="sm" render={<Link to="/articles" />}>
            <span>查看全部</span>
            <ArrowRightIcon />
          </Button>
        </div>

        {articles.length > 0 ? (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {articles.map((article, idx) => (
              <Card
                key={article.href}
                render={<Link to={article.href} />}
                className={`group flex flex-col overflow-hidden transition-colors hover:border-ring/40 hover:bg-accent/25 ${
                  idx === 0 ? "md:col-span-2" : ""
                }`}
              >
                <div className="aspect-[16/9] w-full overflow-hidden border-b bg-muted/40">
                  <img
                    src={article.coverImage || coverPlaceholder}
                    alt={article.coverImage ? `${article.title} 封面` : ""}
                    loading="lazy"
                    className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                  />
                </div>
                <CardPanel className="flex flex-1 flex-col gap-2.5 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-muted-foreground text-xs">
                    <time>{formatDate(article.date)}</time>
                    <div className="flex flex-wrap gap-1">
                      {article.tags.slice(0, 3).map((tag) => (
                        <Badge key={tag} variant="secondary" size="sm">
                          {tag}
                        </Badge>
                      ))}
                    </div>
                  </div>
                  <h3 className="font-heading text-lg font-semibold tracking-tight text-foreground group-hover:text-primary">
                    {article.title}
                  </h3>
                  <p className="line-clamp-2 flex-1 text-muted-foreground text-sm leading-relaxed">
                    {stripMarkdown(article.description)}
                  </p>
                  {idx === 0 && (
                    <span className="mt-1 inline-flex items-center gap-1 font-medium text-xs text-foreground">
                      <span>阅读全文</span>
                      <ArrowRightIcon className="size-3.5" />
                    </span>
                  )}
                </CardPanel>
              </Card>
            ))}
          </div>
        ) : (
          <Empty>
            <EmptyMedia variant="icon">
              <NewspaperIcon />
            </EmptyMedia>
            <EmptyHeader>
              <EmptyTitle>暂无文章</EmptyTitle>
              <EmptyDescription>还没有发布任何文章，请在后台添加内容。</EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </section>

      <Separator />

      {/* Featured Projects */}
      <section className="flex flex-col gap-6 pb-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h2 className="font-heading text-2xl font-semibold tracking-tight text-foreground">
              精选项目
            </h2>
            <p className="text-muted-foreground text-sm">开源作品与个人实践</p>
          </div>
          <Button variant="ghost" size="sm" render={<Link to="/projects" />}>
            <span>查看全部</span>
            <ArrowRightIcon />
          </Button>
        </div>

        {projects.length > 0 ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {projects.map((project) => (
              <Card
                key={project.href}
                render={<Link to={project.href} />}
                className="group flex flex-col overflow-hidden transition-colors hover:border-ring/40 hover:bg-accent/25"
              >
                <div className="aspect-[16/10] w-full overflow-hidden border-b bg-muted/40">
                  <img
                    src={project.coverImage || coverPlaceholder}
                    alt={project.coverImage ? `${project.title} 封面` : ""}
                    loading="lazy"
                    className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                  />
                </div>
                <CardPanel className="flex flex-1 flex-col gap-2.5 p-5">
                  <div className="flex items-center justify-between gap-2 text-muted-foreground text-xs">
                    <div className="flex flex-wrap gap-1">
                      {project.tags.slice(0, 2).map((tag) => (
                        <Badge key={tag} variant="secondary" size="sm">
                          {tag}
                        </Badge>
                      ))}
                    </div>
                    <time>{formatDate(project.date)}</time>
                  </div>
                  <h3 className="font-heading text-lg font-semibold tracking-tight text-foreground group-hover:text-primary">
                    {project.title}
                  </h3>
                  <p className="line-clamp-2 flex-1 text-muted-foreground text-sm leading-relaxed">
                    {stripMarkdown(project.description)}
                  </p>
                  <div className="flex items-center gap-3 pt-1 text-muted-foreground text-xs">
                    {project.githubUrl && (
                      <span className="inline-flex items-center gap-1">
                        <GitBranchIcon className="size-3.5" />
                        <span>GitHub</span>
                      </span>
                    )}
                    {project.demoUrl && (
                      <span className="inline-flex items-center gap-1">
                        <ExternalLinkIcon className="size-3.5" />
                        <span>演示</span>
                      </span>
                    )}
                  </div>
                </CardPanel>
              </Card>
            ))}
          </div>
        ) : (
          <Empty>
            <EmptyMedia variant="icon">
              <FolderKanbanIcon />
            </EmptyMedia>
            <EmptyHeader>
              <EmptyTitle>暂无项目</EmptyTitle>
              <EmptyDescription>还没有添加任何项目，请在后台添加内容。</EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </section>
    </div>
  );
}
