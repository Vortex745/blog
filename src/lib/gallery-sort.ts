// 图库排序 island（GallerySort.tsx）与页面 vanilla 脚本之间的事件通道：
// island 派发 { detail: { sort: "latest" | "downloads" } }，页面据此重排。
export const GALLERY_SORT_EVENT = "gallery-sort:changed";
