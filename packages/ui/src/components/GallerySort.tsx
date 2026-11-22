import { SegmentedControl } from "glisse";
import "glisse/styles.css";
import { GALLERY_SORT_EVENT } from "../lib/gallery-sort";

export function GallerySort() {
  return (
    <SegmentedControl
      aria-label="图库排序"
      defaultValue="latest"
      onValueChange={(value) => {
        document.dispatchEvent(new CustomEvent(GALLERY_SORT_EVENT, { detail: { sort: value } }));
      }}
      items={[
        { value: "latest", label: "最新" },
        { value: "downloads", label: "下载量" },
      ]}
    />
  );
}
