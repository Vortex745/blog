"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useState } from "react";
import { useHoverCapable } from "../hooks/use-media-query";
import { cn } from "../lib/utils";
import { RollingNumber } from "./digit-swap";
import { EASE_OUT, SPRING_LAYOUT } from "./ease";

export interface DonutSegment {
  id: string;
  name: string;
  color: string;
  value: number;
  detail?: string;
}

export type PlacedDonutSegment = DonutSegment & {
  share: number;
  path: string;
};

export const DONUT_VIEWBOX_SIZE = 200;
const CENTER = DONUT_VIEWBOX_SIZE / 2;

const RING_ORIGIN = {
  transformBox: "view-box",
  transformOrigin: `${CENTER}px ${CENTER}px`,
} as const;

function polarToCartesian(radius: number, degrees: number): [number, number] {
  const radians = (degrees * Math.PI) / 180;
  return [CENTER + radius * Math.sin(radians), CENTER - radius * Math.cos(radians)];
}

/**
 * Pure arc layout adapted from beui.dev/charts/donut-chart.
 * Lays segments clockwise from 12 o'clock as round-capped arcs.
 */
export function buildDonutSegments(
  segments: readonly DonutSegment[],
  { radius, thickness, gap }: { radius: number; thickness: number; gap: number },
): { placed: PlacedDonutSegment[]; total: number } {
  const valid = segments.filter((segment) => Number.isFinite(segment.value) && segment.value > 0);
  const total = valid.reduce((sum, segment) => sum + segment.value, 0);
  const capDegrees = (thickness / 2 / radius) * (180 / Math.PI);
  const single = valid.length === 1;
  let cursor = 0;

  const placed: PlacedDonutSegment[] = valid.map((segment) => {
    const share = total > 0 ? segment.value / total : 0;
    const sweep = share * 360;
    const inset = single ? 0 : gap / 2 + capDegrees;
    const start = cursor + inset;
    const end = Math.max(start + 0.01, cursor + sweep - inset);
    cursor += sweep;

    let path: string;
    if (single) {
      const [x1, y1] = polarToCartesian(radius, 0);
      const [x2, y2] = polarToCartesian(radius, 180);
      path = `M ${x1} ${y1} A ${radius} ${radius} 0 1 1 ${x2} ${y2} A ${radius} ${radius} 0 1 1 ${x1} ${y1}`;
    } else {
      const [x1, y1] = polarToCartesian(radius, start);
      const [x2, y2] = polarToCartesian(radius, end);
      path = `M ${x1} ${y1} A ${radius} ${radius} 0 ${end - start > 180 ? 1 : 0} 1 ${x2} ${y2}`;
    }

    return { ...segment, share, path };
  });

  return { placed, total };
}

export interface MotionDonutChartProps {
  segments: readonly DonutSegment[];
  thickness?: number;
  gap?: number;
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
  formatValue?: (value: number) => string;
  totalLabel?: string;
  emptyLabel?: string;
  label?: string;
  className?: string;
}

const DEFAULT_FORMAT = (value: number) => value.toLocaleString("zh-CN");

export function MotionDonutChart({
  segments,
  thickness = 20,
  gap = 4,
  selectedId = null,
  onSelect,
  formatValue = DEFAULT_FORMAT,
  totalLabel = "内容总计",
  emptyLabel = "暂无内容",
  label = "内容构成占比",
  className,
}: MotionDonutChartProps) {
  const reduce = useReducedMotion() ?? false;
  const canHover = useHoverCapable();
  const radius = 100 - thickness / 2 - 10;
  const { placed, total } = buildDonutSegments(segments, { radius, thickness, gap });
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const rawActive = hoveredId ?? selectedId;
  const activeId = rawActive && placed.some((item) => item.id === rawActive) ? rawActive : null;
  const activeSegment = activeId ? (placed.find((item) => item.id === activeId) ?? null) : null;
  const readoutValue = activeSegment ? activeSegment.value : total;

  return (
    <div
      data-slot="motion-donut-chart"
      className={cn("grid items-center gap-5 sm:grid-cols-[minmax(0,10.5rem)_1fr]", className)}
    >
      <div className="relative mx-auto aspect-square w-full max-w-42">
        <svg
          viewBox={`0 0 ${DONUT_VIEWBOX_SIZE} ${DONUT_VIEWBOX_SIZE}`}
          role="img"
          aria-label={label}
          className="size-full overflow-visible"
        >
          <circle
            cx={CENTER}
            cy={CENTER}
            r={radius}
            fill="none"
            strokeWidth={thickness}
            className="stroke-muted"
            opacity={0.7}
          />
          {placed.map((segment) => {
            const focused = activeId === segment.id;
            const dimmed = activeId !== null && !focused;
            return (
              <motion.path
                key={segment.id}
                d={segment.path}
                fill="none"
                stroke={segment.color}
                strokeWidth={thickness}
                strokeLinecap="round"
                style={RING_ORIGIN}
                initial={false}
                animate={{
                  opacity: dimmed ? 0.32 : 1,
                  scale: focused && !reduce ? 1.04 : 1,
                }}
                transition={
                  reduce
                    ? { duration: 0 }
                    : {
                        opacity: { duration: 0.2, ease: EASE_OUT },
                        scale: SPRING_LAYOUT,
                      }
                }
              />
            );
          })}
          {/* Static hit arcs prevent hover flicker while animated segments scale */}
          {placed.map((segment) => (
            <path
              key={`hit-${segment.id}`}
              d={segment.path}
              fill="none"
              stroke="transparent"
              strokeWidth={thickness + 10}
              strokeLinecap="round"
              className="cursor-pointer"
              onPointerEnter={canHover ? () => setHoveredId(segment.id) : undefined}
              onPointerLeave={canHover ? () => setHoveredId(null) : undefined}
              onClick={() => onSelect?.(selectedId === segment.id ? null : segment.id)}
            />
          ))}
        </svg>

        <div
          aria-live="polite"
          className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-4 text-center"
        >
          <p className="font-heading text-2xl font-semibold tracking-tight text-foreground tabular-nums">
            <RollingNumber value={readoutValue} format={formatValue} />
          </p>
          <div className="relative mt-1 h-4 w-full overflow-hidden">
            <AnimatePresence initial={false} mode="popLayout">
              <motion.p
                key={activeSegment?.id ?? (total > 0 ? "total" : "empty")}
                initial={reduce ? { opacity: 0 } : { opacity: 0, y: "100%" }}
                animate={{ opacity: 1, y: "0%" }}
                exit={reduce ? { opacity: 0 } : { opacity: 0, y: "-100%" }}
                transition={{ duration: reduce ? 0.1 : 0.2, ease: EASE_OUT }}
                className="flex items-center justify-center gap-1.5 whitespace-nowrap text-xs leading-4 text-muted-foreground"
              >
                {activeSegment ? (
                  <>
                    <span
                      aria-hidden="true"
                      className="size-2 shrink-0 rounded-full"
                      style={{ backgroundColor: activeSegment.color }}
                    />
                    <span className="truncate">
                      {activeSegment.name} · {Math.round(activeSegment.share * 100)}%
                    </span>
                  </>
                ) : total > 0 ? (
                  totalLabel
                ) : (
                  emptyLabel
                )}
              </motion.p>
            </AnimatePresence>
          </div>
        </div>
      </div>

      <ul className="flex flex-col gap-1.5" aria-label={`${label}图例`}>
        {segments.map((segment, index) => {
          const placedMatch = placed.find((item) => item.id === segment.id);
          const share = placedMatch?.share ?? 0;
          const focused = activeId === segment.id;
          const selected = selectedId === segment.id;

          return (
            <li key={segment.id}>
              <button
                type="button"
                data-donut-legend
                aria-pressed={onSelect ? selected : undefined}
                onClick={() => onSelect?.(selected ? null : segment.id)}
                onPointerEnter={canHover ? () => setHoveredId(segment.id) : undefined}
                onPointerLeave={canHover ? () => setHoveredId(null) : undefined}
                onFocus={() => setHoveredId(segment.id)}
                onBlur={() => setHoveredId(null)}
                onKeyDown={(event) => {
                  const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
                  if (!step) return;
                  event.preventDefault();
                  const rows = event.currentTarget
                    .closest("ul")
                    ?.querySelectorAll<HTMLButtonElement>("[data-donut-legend]");
                  rows?.[(index + step + segments.length) % segments.length]?.focus();
                }}
                className={cn(
                  "flex w-full cursor-pointer flex-col gap-1.5 rounded-xl px-3 py-2 text-left outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring",
                  focused ? "bg-muted" : "hover:bg-muted/60",
                  selected && "ring-1 ring-border",
                )}
              >
                <span className="flex items-center gap-2.5">
                  <span
                    aria-hidden="true"
                    className="size-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: segment.color }}
                  />
                  <span className="min-w-0 flex-1 truncate font-medium text-sm text-foreground">
                    {segment.name}
                  </span>
                  <span className="shrink-0 text-right text-xs tabular-nums">
                    <span className="font-medium text-foreground">
                      {formatValue(segment.value)}
                    </span>
                    <span className="ml-1.5 text-muted-foreground">
                      {total > 0 ? `${Math.round(share * 100)}%` : "0%"}
                    </span>
                  </span>
                </span>
                {segment.detail && (
                  <span className="pl-5 text-muted-foreground text-xs">{segment.detail}</span>
                )}
                <span
                  aria-hidden="true"
                  className="ml-5 block h-1.5 overflow-hidden rounded-full bg-muted"
                >
                  <motion.span
                    className="block h-full origin-left rounded-full"
                    style={{ backgroundColor: segment.color }}
                    initial={false}
                    animate={{ scaleX: share > 0 ? Math.max(share, 0.02) : 0 }}
                    transition={reduce ? { duration: 0 } : SPRING_LAYOUT}
                  />
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      <div className="sr-only">
        <table>
          <caption>{label}</caption>
          <thead>
            <tr>
              <th scope="col">类别</th>
              <th scope="col">数量</th>
              <th scope="col">占比</th>
            </tr>
          </thead>
          <tbody>
            {segments.map((segment) => {
              const share = total > 0 ? Math.round((segment.value / total) * 100) : 0;
              return (
                <tr key={segment.id}>
                  <th scope="row">{segment.name}</th>
                  <td>{formatValue(segment.value)}</td>
                  <td>{share}%</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
