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
import { FilterIcon, SearchIcon, XIcon } from "@blog/ui/icons";
import { useCallback, useRef, useState } from "react";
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

function formatIsoDate(dateStr: string) {
  const d = new Date(dateStr);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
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
  const routeQuery = Route.useSearch().q ?? "";

  const [prevRouteQuery, setPrevRouteQuery] = useState(routeQuery);
  const [query, setQuery] = useState(routeQuery);
  const [type, setType] = useState("all");
  const [year, setYear] = useState("all");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [debounced, setDebounced] = useState(routeQuery);
  const debounceTimerRef = useRef<number | undefined>(undefined);

  if (prevRouteQuery !== routeQuery) {
    setPrevRouteQuery(routeQuery);
    setQuery(routeQuery);
    setDebounced(routeQuery);
  }

  const rootRef = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    return () => {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = undefined;
    };
  }, []);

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
    ? `全部 ${totalCount} 条`
    : items.length === 0
      ? "0 条结果"
      : `${items.length} 条结果`;

  return (
    <div ref={rootRef} className="flex flex-col gap-4">
      <Card>
        <CardPanel className="flex flex-col gap-4 p-5 sm:p-6">
          <h1 className="font-heading text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            搜索
          </h1>

          <InputGroup className="rounded-full before:rounded-full">
            <InputGroupAddon align="inline-start">
              <SearchIcon className="size-4 text-muted-foreground" />
            </InputGroupAddon>
            <InputGroupInput
              id="search-input"
              type="text"
              placeholder="输入关键词…"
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

          <div className="border-t border-border pt-3">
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
                    className="w-full justify-between px-1"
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
                <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:gap-6">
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
                          className="rounded-full before:rounded-full"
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
                        className="rounded-full before:rounded-full"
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
                          className="rounded-full before:rounded-full"
                        >
                          {y}
                        </Button>
                      ))}
                    </div>
                  </div>
                </div>
              </MotionCollapsiblePanel>
            </MotionCollapsible>
          </div>
        </CardPanel>
      </Card>

      <Card>
        <CardPanel className="flex flex-col gap-4 p-5 sm:p-6">
          <p id="results-count" className="text-muted-foreground text-xs tabular-nums">
            {resultsCount}
          </p>

          {items.length > 0 ? (
            <div id="results-list" className="divide-y divide-border">
              {items.map((item) => (
                <a
                  key={item.url}
                  href={item.url}
                  className="search-result-card group flex flex-col gap-2 py-4 transition-colors first:pt-1 last:pb-1"
                >
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <Badge variant={item.type === "article" ? "default" : "outline"} size="sm">
                      {item.type === "article" ? "文章" : "项目"}
                    </Badge>
                    <span className="font-mono text-muted-foreground tabular-nums">
                      {formatIsoDate(item.date)}
                    </span>
                  </div>

                  <h2 className="font-heading text-lg font-semibold tracking-tight text-foreground group-hover:text-muted-foreground">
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
                </a>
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
        </CardPanel>
      </Card>
    </div>
  );
}
