import { RadioGroupPrimitive, RadioPrimitive } from "../ui/radio-group";
import { SegmentedControl, SegmentedControlItem } from "../ui/segmented-control";

export type GallerySortMode = "latest" | "downloads";

export function GallerySort({
  onValueChange,
}: {
  onValueChange?: (value: GallerySortMode) => void;
}) {
  return (
    <SegmentedControl
      aria-label="图库排序"
      render={
        <RadioGroupPrimitive
          defaultValue="latest"
          onValueChange={(value) => {
            onValueChange?.(value === "downloads" ? "downloads" : "latest");
          }}
        />
      }
    >
      <SegmentedControlItem render={<RadioPrimitive.Root value="latest" />}>
        最新
      </SegmentedControlItem>
      <SegmentedControlItem render={<RadioPrimitive.Root value="downloads" />}>
        下载量
      </SegmentedControlItem>
    </SegmentedControl>
  );
}
