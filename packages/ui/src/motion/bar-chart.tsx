"use client";

import { motion, useReducedMotion } from "motion/react";
import { useState } from "react";
import { useHoverCapable } from "../hooks/use-media-query";
import { cn } from "../lib/utils";
import { RollingNumber } from "./digit-swap";
import { EASE_OUT, SPRING_LAYOUT } from "./ease";

export interface BarChartSeries {
  key: string;
  label: string;
  color: string;
}

export interface BarChartBucket {
  id: string;
  label: string;
  fullLabel: string;
  values: Record<string, number>;
}

export interface MotionBarChartProps {
  buckets: readonly BarChartBucket[];
  series: readonly BarChartSeries[];
  label?: string;
  emptyMessage?: string;
  className?: string;
}

/**
 * Interactive stacked bar chart with spring bar scaling, toggleable series,
 * keyboard navigation, and live readout. Adapted from beui.dev/charts/bar-chart
 * patterns with zero useEffect and semantic theme tokens.
 */
export function MotionBarChart({
  buckets,
  series,
  label = "内容发布趋势",
  emptyMessage = "所选时间范围内暂无发布记录。",
  className,
}: MotionBarChartProps) {
  const reduce = useReducedMotion() ?? false;
  const canHover = useHoverCapable();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [hiddenKeys, setHiddenKeys] = useState<string[]>([]);

  const visibleSeries = series.filter((item) => !hiddenKeys.includes(item.key));

  const bucketTotals = buckets.map((bucket) => {
    const total = visibleSeries.reduce((sum, s) => sum + (bucket.values[s.key] ?? 0), 0);
    return { bucket, total };
  });

  const maxTotal = bucketTotals.reduce((max, item) => Math.max(max, item.total), 0);
  const rangeTotal = bucketTotals.reduce((sum, item) => sum + item.total, 0);
  const scaleMax = Math.max(1, maxTotal);

  const focusedEntry =
    (activeId ? bucketTotals.find((item) => item.bucket.id === activeId) : null) ?? null;

  function toggleSeries(key: string) {
    setHiddenKeys((prev) => {
      if (prev.includes(key)) {
        return prev.filter((item) => item !== key);
      }
      // Keep at least one series visible so the chart stays meaningful.
      if (prev.length >= series.length - 1) return prev;
      return [...prev, key];
    });
  }

  return (
    <div data-slot="motion-bar-chart" className={cn("flex min-w-0 flex-col gap-4", className)}>
      {/* Interactive series legend & live readout */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div aria-live="polite" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          <span className="font-medium text-foreground">
            {focusedEntry ? focusedEntry.bucket.fullLabel : "区间合计"}
          </span>
          <span className="font-semibold text-foreground tabular-nums">
            <RollingNumber value={focusedEntry ? focusedEntry.total : rangeTotal} /> 条
          </span>
          {focusedEntry &&
            visibleSeries.map((s) => {
              const count = focusedEntry.bucket.values[s.key] ?? 0;
              return (
                <span key={s.key} className="inline-flex items-center gap-1 text-muted-foreground">
                  <span
                    aria-hidden="true"
                    className="size-2 rounded-full"
                    style={{ backgroundColor: s.color }}
                  />
                  <span>
                    {s.label} {count}
                  </span>
                </span>
              );
            })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="切换统计分类">
          {series.map((s) => {
            const hidden = hiddenKeys.includes(s.key);
            return (
              <button
                key={s.key}
                type="button"
                aria-pressed={!hidden}
                onClick={() => toggleSeries(s.key)}
                className={cn(
                  "inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 text-xs transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  hidden
                    ? "border-transparent bg-muted/40 text-muted-foreground line-through opacity-60"
                    : "border-border bg-background text-foreground hover:bg-accent/50",
                )}
              >
                <span
                  aria-hidden="true"
                  className="size-2 rounded-full"
                  style={{ backgroundColor: s.color }}
                />
                <span>{s.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Bars plot */}
      {rangeTotal === 0 ? (
        <div className="flex h-44 items-center justify-center rounded-xl border border-dashed bg-muted/25 px-4 text-center text-muted-foreground text-sm">
          {emptyMessage}
        </div>
      ) : (
        <div className="relative flex flex-col gap-2">
          <div className="relative h-44 w-full pt-2">
            {/* Horizontal reference guides */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-2 bottom-0 flex flex-col justify-between"
            >
              {[scaleMax, Math.ceil(scaleMax / 2), 0].map((tick, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <span className="w-6 shrink-0 text-right text-[11px] text-muted-foreground/80 tabular-nums">
                    {tick}
                  </span>
                  <div className="h-px flex-1 border-border/60 border-t border-dashed" />
                </div>
              ))}
            </div>

            {/* Interactive bar columns */}
            <div
              role="group"
              aria-label={label}
              style={{ gridTemplateColumns: `repeat(${bucketTotals.length}, minmax(0, 1fr))` }}
              className="relative z-10 grid h-full items-end gap-1 pl-8 sm:gap-2"
              onPointerLeave={canHover ? () => setActiveId(null) : undefined}
            >
              {bucketTotals.map(({ bucket, total }, index) => {
                const isFocused = activeId === bucket.id;
                const isDimmed = activeId !== null && !isFocused;
                const heightPct = total > 0 ? Math.max((total / scaleMax) * 100, 5) : 0;

                return (
                  <button
                    key={bucket.id}
                    type="button"
                    data-bar-column
                    aria-label={`${bucket.fullLabel}：共 ${total} 条`}
                    aria-pressed={isFocused}
                    onPointerEnter={canHover ? () => setActiveId(bucket.id) : undefined}
                    onFocus={() => setActiveId(bucket.id)}
                    onBlur={() => setActiveId(null)}
                    onClick={() => setActiveId((prev) => (prev === bucket.id ? null : bucket.id))}
                    onKeyDown={(event) => {
                      const step =
                        event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
                      if (!step) return;
                      event.preventDefault();
                      const cols = event.currentTarget
                        .closest('[role="group"]')
                        ?.querySelectorAll<HTMLButtonElement>("[data-bar-column]");
                      cols?.[(index + step + bucketTotals.length) % bucketTotals.length]?.focus();
                    }}
                    className={cn(
                      "group relative flex h-full min-w-0 cursor-pointer flex-col items-center justify-end rounded-md pt-1 outline-none transition-opacity duration-150 focus-visible:ring-2 focus-visible:ring-ring sm:px-0.5",
                      isDimmed && "opacity-45",
                    )}
                  >
                    <div
                      className={cn(
                        "flex h-full w-full max-w-8 flex-col justify-end rounded-md transition-colors",
                        isFocused && "bg-accent/55",
                      )}
                    >
                      {total > 0 ? (
                        <motion.div
                          initial={false}
                          animate={{ height: `${heightPct}%` }}
                          transition={reduce ? { duration: 0 } : SPRING_LAYOUT}
                          className="flex w-full flex-col-reverse overflow-hidden rounded-t-md"
                        >
                          {visibleSeries.map((s) => {
                            const count = bucket.values[s.key] ?? 0;
                            if (count <= 0) return null;
                            const sharePct = (count / total) * 100;
                            return (
                              <motion.span
                                key={s.key}
                                initial={false}
                                animate={{ height: `${sharePct}%` }}
                                transition={
                                  reduce ? { duration: 0 } : { duration: 0.22, ease: EASE_OUT }
                                }
                                style={{ backgroundColor: s.color }}
                                className="block min-h-[3px] w-full"
                              />
                            );
                          })}
                        </motion.div>
                      ) : (
                        <span
                          aria-hidden="true"
                          className="mx-auto mb-0.5 block h-1 w-full rounded-full bg-muted"
                        />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Month labels */}
          <div
            style={{ gridTemplateColumns: `repeat(${bucketTotals.length}, minmax(0, 1fr))` }}
            className="grid items-center gap-1 pl-8 sm:gap-2"
          >
            {bucketTotals.map(({ bucket }) => {
              const isFocused = activeId === bucket.id;
              const compactLabel = bucket.label.endsWith("月")
                ? bucket.label.slice(0, -1)
                : bucket.label;
              const hasMonthSuffix = bucket.label.endsWith("月");
              return (
                <span
                  key={bucket.id}
                  className={cn(
                    "min-w-0 truncate text-center text-[10px] tabular-nums transition-colors sm:text-[11px]",
                    isFocused ? "font-medium text-foreground" : "text-muted-foreground",
                  )}
                >
                  {bucketTotals.length > 8 && hasMonthSuffix ? (
                    <>
                      <span>{compactLabel}</span>
                      <span className="hidden sm:inline">月</span>
                    </>
                  ) : (
                    bucket.label
                  )}
                </span>
              );
            })}
          </div>
        </div>
      )}

      {/* Screen-reader full data table */}
      <div className="sr-only">
        <table>
          <caption>{label}</caption>
          <thead>
            <tr>
              <th scope="col">月份</th>
              {series.map((s) => (
                <th key={s.key} scope="col">
                  {s.label}
                </th>
              ))}
              <th scope="col">合计</th>
            </tr>
          </thead>
          <tbody>
            {bucketTotals.map(({ bucket, total }) => (
              <tr key={bucket.id}>
                <th scope="row">{bucket.fullLabel}</th>
                {series.map((s) => (
                  <td key={s.key}>{bucket.values[s.key] ?? 0}</td>
                ))}
                <td>{total}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
