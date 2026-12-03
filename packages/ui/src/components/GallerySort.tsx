import { Radio as RadioPrimitive } from "@base-ui/react/radio";
import { RadioGroup as RadioGroupPrimitive } from "@base-ui/react/radio-group";
import { useState } from "react";
import { MotionPill, MotionPillGroup } from "../motion/layout-pill";

export type GallerySortMode = "latest" | "downloads";

const SORT_OPTIONS: ReadonlyArray<{ value: GallerySortMode; label: string }> = [
  { value: "latest", label: "最新" },
  { value: "downloads", label: "下载量" },
];

export function GallerySort({
  defaultValue = "latest",
  onValueChange,
}: {
  defaultValue?: GallerySortMode;
  onValueChange?: (value: GallerySortMode) => void;
}) {
  const [sortMode, setSortMode] = useState<GallerySortMode>(defaultValue);

  return (
    <MotionPillGroup>
      <RadioGroupPrimitive
        aria-label="图库排序"
        className="relative z-0 flex w-fit items-center justify-center gap-0.5 rounded-full bg-muted p-0.5"
        data-slot="segmented-control"
        value={sortMode}
        onValueChange={(value) => {
          const next: GallerySortMode = value === "downloads" ? "downloads" : "latest";
          setSortMode(next);
          onValueChange?.(next);
        }}
      >
        {SORT_OPTIONS.map((option) => (
          <RadioPrimitive.Root
            key={option.value}
            value={option.value}
            data-slot="segmented-control-item"
            className="relative isolate inline-flex h-8.5 shrink-0 cursor-pointer select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-transparent px-3 font-medium text-base text-muted-foreground/72 outline-2 outline-transparent transition-[color,outline-color] hover:text-muted-foreground focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-64 data-checked:text-foreground data-disabled:pointer-events-none data-disabled:opacity-64 sm:h-7.5 sm:text-sm"
          >
            {sortMode === option.value && (
              <MotionPill className="rounded-full bg-background shadow-sm/5 dark:bg-input" />
            )}
            {option.label}
          </RadioPrimitive.Root>
        ))}
      </RadioGroupPrimitive>
    </MotionPillGroup>
  );
}
