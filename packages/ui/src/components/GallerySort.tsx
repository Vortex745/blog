import { SegmentedControl } from "glisse";
import "glisse/styles.css";

export type GallerySortMode = "latest" | "downloads";

export function GallerySort({
  onValueChange,
}: {
  onValueChange?: (value: GallerySortMode) => void;
}) {
  return (
    <SegmentedControl
      aria-label="图库排序"
      defaultValue="latest"
      onValueChange={(value) => {
        onValueChange?.(value === "downloads" ? "downloads" : "latest");
      }}
      items={[
        { value: "latest", label: "最新" },
        { value: "downloads", label: "下载量" },
      ]}
    />
  );
}
