import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  MotionCollapsible,
  MotionCollapsibleIndicator,
  MotionCollapsiblePanel,
  MotionCollapsibleTrigger,
} from "@blog/ui/motion/collapsible";
import { Badge } from "@blog/ui/ui/badge";
import { Button } from "@blog/ui/ui/button";
import { Card, CardPanel } from "@blog/ui/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@blog/ui/ui/empty";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@blog/ui/ui/input-group";
import { FilterIcon, SearchIcon, XIcon } from "lucide-react";
import { useRef, useState } from "react";
import { buildHead } from "../lib/seo";
import { getSearchStats } from "../lib/server/data";

export const Route = createFileRoute("/search")({
  head: () => buildHead({ title: "子衿的个人博客网站", description: "搜索文章和项目内容。" }),
  validateSearch: (search: Record<string, unknown>): { q?: string } => ({
    q: typeof search.q === "string" && search.q ? search.q : undefined,
  }),
  loader: () => getSearchStats(),
  component: SearchPage,
});

type SearchItem = {
  url: string;
  type: "article" | "project";
  date: string;
  title: string;
  description: string;
  tags: string[];
};

type SearchResponse = { ok: boolean; items: SearchItem[] };

function formatDate(dateStr: string) {
  const d = new Date(dateStr);
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
}

async function fetchResults(params: {
  query: string;
  type: string;
  year: string;
}): Promise<SearchItem[]> {
  const search = new URLSearchParams();
  if (params.query.trim()) search.set("q", params.query.trim());
  if (params.type !== "all") search.set("type", params.type);
  if (params.year !== "all") search.set("year", params.year);

  try {
    const response = await fetch(`/api/search?${search.toString()}`);
    const data = (await response.json()) as SearchResponse;
    if (data.ok) return data.items;
    return [];
  } catch {
    return [];
  }
}

function SearchPage() {
  const { totalCount, allYears } = Route.useLoaderData();
  const initialQuery = Route.useSearch().q ?? "";

  const [query, setQuery] = useState(initialQuery);
  const [type, setType] = useState("all");
  const [year, setYear] = useState("all");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [debounced, setDebounced] = useState(initialQuery);
  const debounceTimerRef = useRef<number | undefined>(undefined);

  function updateQuery(next: string, immediate = false) {
    setQuery(next);
    window.clearTimeout(debounceTimerRef.current);
    if (immediate) {
      setDebounced(next);
      return;
    }
    debounceTimerRef.current = window.setTimeout(() => {
      setDebounced(next);
    }, 200);
  }

  const resultsQuery = useQuery({
    queryKey: ["search", debounced, type, year],
    queryFn: () => fetchResults({ query: debounced, type, year }),
  });

  const items = resultsQuery.data ?? [];
  const showAllCount = items.length === 0 && !debounced && type === "all" && year === "all";
  const resultsCount = showAllCount
    ? `显示全部 ${totalCount} 条结果`
    : items.length === 0
      ? "找到 0 条结果"
      : `找到 ${items.length} 条结果`;

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:py-14">
      <div className="grid gap-8 lg:grid-cols-[19rem_minmax(0,1fr)] lg:items-start">
        <aside className="flex flex-col gap-4 lg:sticky lg:top-20">
          <div className="flex flex-col gap-1">
            <h1 className="font-heading text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
              搜索
            </h1>
            <p className="text-muted-foreground text-sm">
              在 {totalCount} 条内容中查找你感兴趣的文章和项目。
            </p>
          </div>

          <InputGroup>
            <InputGroupAddon align="inline-start">
              <SearchIcon className="size-4 text-muted-foreground" />
            </InputGroupAddon>
            <InputGroupInput
              id="search-input"
              type="text"
              placeholder="输入关键词搜索…"
              autoComplete="off"
              value={query}
              onChange={(event) => updateQuery(event.target.value)}
            />
            {query && (
              <InputGroupAddon align="inline-end">
                <Button
                  id="search-clear"
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label="清除搜索"
                  onClick={() => updateQuery("", true)}
                >
                  <XIcon className="size-3.5" />
                </Button>
              </InputGroupAddon>
            )}
          </InputGroup>

          <Card>
            <CardPanel className="p-3">
              <MotionCollapsible
                open={filtersOpen}
                onOpenChange={setFiltersOpen}
                panelId="filter-content"
              >
                <MotionCollapsibleTrigger
                  id="filter-toggle"
                  render={
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="w-full justify-between"
                    />
                  }
                >
                  <span className="inline-flex items-center gap-2">
                    <FilterIcon className="size-3.5" />
                    <span>筛选</span>
                  </span>
                  <MotionCollapsibleIndicator />
                </MotionCollapsibleTrigger>

                <MotionCollapsiblePanel id="filter-content" className="pt-3">
                  <div className="flex flex-col gap-4">
                    <div className="flex flex-col gap-2">
                      <span className="font-medium text-xs text-muted-foreground">类型</span>
                      <div id="type-filters" className="flex flex-wrap gap-1.5">
                        {[
                          ["all", "全部"],
                          ["article", "文章"],
                          ["project", "项目"],
                        ].map(([value, label]) => (
                          <Button
                            key={value}
                            type="button"
                            variant={type === value ? "default" : "outline"}
                            size="xs"
                            data-type={value}
                            onClick={() => setType(value)}
                          >
                            {label}
                          </Button>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-col gap-2">
                      <span className="font-medium text-xs text-muted-foreground">年份</span>
                      <div id="year-filters" className="flex flex-wrap gap-1.5">
                        <Button
                          type="button"
                          variant={year === "all" ? "default" : "outline"}
                          size="xs"
                          data-year="all"
                          onClick={() => setYear("all")}
                        >
                          全部
                        </Button>
                        {allYears.map((y) => (
                          <Button
                            key={y}
                            type="button"
                            variant={year === y ? "default" : "outline"}
                            size="xs"
                            data-year={y}
                            onClick={() => setYear(y)}
                          >
                            {y}
                          </Button>
                        ))}
                      </div>
                    </div>
                  </div>
                </MotionCollapsiblePanel>
              </MotionCollapsible>
            </CardPanel>
          </Card>
        </aside>

        <section className="flex min-w-0 flex-col gap-4">
          <div className="flex items-center justify-between">
            <Badge id="results-count" variant="secondary">
              {resultsCount}
            </Badge>
          </div>

          {items.length > 0 ? (
            <div id="results-list" className="flex flex-col gap-3">
              {items.map((item) => (
                <Card
                  key={item.url}
                  render={<a href={item.url} />}
                  className="search-result-card group transition-colors hover:border-ring/40 hover:bg-accent/25"
                >
                  <CardPanel className="flex flex-col gap-2 p-5">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <Badge variant={item.type === "article" ? "default" : "outline"} size="sm">
                        {item.type === "article" ? "文章" : "项目"}
                      </Badge>
                      <span className="text-muted-foreground">{formatDate(item.date)}</span>
                    </div>

                    <h2 className="font-heading text-lg font-semibold tracking-tight text-foreground group-hover:text-primary">
                      {item.title}
                    </h2>

                    <p className="line-clamp-2 text-muted-foreground text-sm leading-relaxed">
                      {item.description}
                    </p>

                    {item.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {item.tags.map((tag) => (
                          <Badge key={tag} variant="secondary" size="sm">
                            {tag}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </CardPanel>
                </Card>
              ))}
            </div>
          ) : (
            <Empty id="results-empty">
              <EmptyMedia variant="icon">
                <SearchIcon />
              </EmptyMedia>
              <EmptyHeader>
                <EmptyTitle>未找到匹配结果</EmptyTitle>
                <EmptyDescription>尝试更换关键词或调整筛选条件</EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
        </section>
      </div>
    </div>
  );
}
