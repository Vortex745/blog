import { createFileRoute } from "@tanstack/react-router";
import { GallerySort } from "@blog/ui";
import {
  ImageViewer,
  ImageViewerCaption,
  ImageViewerClose,
  ImageViewerContent,
  ImageViewerCounter,
  ImageViewerGallery,
  ImageViewerNext,
  ImageViewerPrevious,
  ImageViewerThumbnail,
  type LightboxImage,
} from "@blog/ui/motion/image-viewer";
import { Button } from "@blog/ui/ui/button";
import { Card, CardPanel } from "@blog/ui/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@blog/ui/ui/empty";
import { DownloadIcon, ImagesIcon } from "@blog/ui/icons";
import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { buildHead } from "../../lib/seo";
import { getGalleryPayload } from "../../lib/server/data";

export const Route = createFileRoute("/gallery/")({
  head: () =>
    buildHead({
      title: "子衿的个人博客网站",
      description: "精心策划的瞬间收藏。探索光、结构与自然形态的交汇。",
    }),
  loader: () => getGalleryPayload(),
  component: GalleryPage,
});

const DOWNLOADS_STORAGE_KEY = "admin-gallery-downloads";

type GalleryImage = {
  id: string;
  url: string;
  title: string;
  name: string;
  filename: string;
  date: string;
  downloadCount: number;
};

type DownloadOverlay = Record<string, number>;

function loadDownloadOverlay(): DownloadOverlay {
  let raw: string | null;
  try {
    raw = localStorage.getItem(DOWNLOADS_STORAGE_KEY);
  } catch {
    return {};
  }
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const overlay: DownloadOverlay = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      const count = Number(value);
      if (Number.isFinite(count) && count >= 0) overlay[key] = count;
    }
    return overlay;
  } catch {
    return {};
  }
}

const EMPTY_OVERLAY: DownloadOverlay = {};
let cachedOverlay: DownloadOverlay | null = null;
const overlayListeners = new Set<() => void>();

function getOverlaySnapshot(): DownloadOverlay {
  if (typeof window === "undefined") return EMPTY_OVERLAY;
  if (cachedOverlay === null) {
    cachedOverlay = loadDownloadOverlay();
  }
  return cachedOverlay;
}

function getOverlayServerSnapshot(): DownloadOverlay {
  return EMPTY_OVERLAY;
}

function subscribeOverlay(listener: () => void): () => void {
  overlayListeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === DOWNLOADS_STORAGE_KEY) {
      cachedOverlay = null;
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    overlayListeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function saveDownloadOverlay(overlay: DownloadOverlay): void {
  try {
    localStorage.setItem(DOWNLOADS_STORAGE_KEY, JSON.stringify(overlay));
  } catch {}
}

function stripExtension(value: string) {
  return String(value || "").replace(/\.[a-z0-9]{2,5}$/i, "");
}

function displayTitle(img: GalleryImage) {
  return String(img?.title || stripExtension(img?.name) || "未命名图片").trim();
}

function getTimestamp(img: GalleryImage) {
  const value = img?.date;
  const time = value ? new Date(String(value)).getTime() : 0;
  return Number.isFinite(time) ? time : 0;
}

function sanitizeFilename(name: string) {
  const cleaned = String(name || "gallery-image")
    .replace(/[\\/:*?"<>|]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || "gallery-image";
}

function inferExtension(url: string) {
  try {
    const pathname = new URL(url, window.location.href).pathname;
    const match = pathname.match(/\.([a-z0-9]{2,5})$/i);
    return match ? match[1].toLowerCase() : "jpg";
  } catch {
    return "jpg";
  }
}

function getDownloadName(img: GalleryImage) {
  const base = sanitizeFilename(img?.filename || img?.name || displayTitle(img));
  if (/\.[a-z0-9]{2,5}$/i.test(base)) return base;
  return `${base}.${inferExtension(img?.url || "")}`;
}

function triggerDownload(url: string, filename: string, openInNewTab = false) {
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  if (openInNewTab) link.target = "_blank";
  document.body.appendChild(link);
  link.click();
  link.remove();
}

function GalleryPage() {
  const loader = Route.useLoaderData();
  const [sortMode, setSortMode] = useState<"latest" | "downloads">("latest");
  const overlay = useSyncExternalStore(
    subscribeOverlay,
    getOverlaySnapshot,
    getOverlayServerSnapshot,
  );
  const [activeImageId, setActiveImageId] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  const images = useMemo(
    () =>
      loader.images.map((img) => {
        const key = String(img?.id || img?.url || "");
        const extra = key ? overlay[key] : undefined;
        return { ...img, downloadCount: Number(img.downloadCount || 0) + (extra || 0) };
      }),
    [loader.images, overlay],
  );

  const sorted = useMemo(() => {
    return [...images].sort((a, b) => {
      if (sortMode === "downloads") {
        const byDownloads = Number(b.downloadCount || 0) - Number(a.downloadCount || 0);
        if (byDownloads !== 0) return byDownloads;
      }
      return getTimestamp(b) - getTimestamp(a);
    });
  }, [images, sortMode]);

  const viewerImages: LightboxImage[] = useMemo(
    () =>
      sorted.map((img, idx) => ({
        id: String(img.id || img.url || idx),
        src: img.url,
        alt: displayTitle(img),
        caption: displayTitle(img),
      })),
    [sorted],
  );

  const currentLightboxImage = useMemo(() => {
    if (!activeImageId) return undefined;
    return sorted.find((img, idx) => String(img.id || img.url || idx) === activeImageId);
  }, [activeImageId, sorted]);

  const bumpDownloadCount = useCallback((img: GalleryImage | undefined) => {
    if (!img) return;
    const targetId = img.id || img.url;
    if (!targetId) return;
    const current = getOverlaySnapshot();
    const next: DownloadOverlay = {
      ...current,
      [String(targetId)]: Number(current[String(targetId)] || 0) + 1,
    };
    cachedOverlay = next;
    saveDownloadOverlay(next);
    for (const listener of overlayListeners) {
      listener();
    }
  }, []);

  async function downloadImage(img: GalleryImage | undefined) {
    if (!img?.url) return;
    const filename = getDownloadName(img);
    setDownloading(true);

    try {
      const response = await fetch(img.url, { mode: "cors" });
      if (!response.ok) throw new Error("download failed");
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      triggerDownload(objectUrl, filename);
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 5000);
    } catch {
      triggerDownload(img.url, filename, true);
    } finally {
      setDownloading(false);
      bumpDownloadCount(img);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardPanel className="flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6">
          <h1 className="font-heading text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            图库展示
          </h1>
          <GallerySort
            onValueChange={(value) => {
              setSortMode(value === "downloads" ? "downloads" : "latest");
            }}
          />
        </CardPanel>
      </Card>

      {sorted.length === 0 ? (
        <Card>
          <CardPanel className="py-10">
            <Empty id="empty-initial">
              <EmptyMedia variant="icon">
                <ImagesIcon />
              </EmptyMedia>
              <EmptyHeader>
                <EmptyTitle>暂无图片</EmptyTitle>
                <EmptyDescription>请在后台图库管理中上传图片。</EmptyDescription>
              </EmptyHeader>
            </Empty>
          </CardPanel>
        </Card>
      ) : (
        <ImageViewer
          images={viewerImages}
          value={activeImageId}
          onValueChange={setActiveImageId}
          label="图库展示"
        >
          <ImageViewerGallery
            id="gallery-grid"
            className="grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4"
          >
            {sorted.map((img, idx) => {
              const title = displayTitle(img);
              const imageId = String(img.id || img.url || idx);
              return (
                <Card
                  key={imageId}
                  data-index={idx}
                  className="group overflow-hidden transition-colors hover:border-ring/40"
                >
                  <ImageViewerThumbnail
                    imageId={imageId}
                    frameClassName="aspect-square w-full bg-muted/40"
                    imageClassName="size-full object-cover"
                    className="gallery-card flex w-full cursor-pointer flex-col rounded-none bg-transparent text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset focus-visible:ring-offset-0"
                  >
                    <div
                      aria-hidden="true"
                      data-slot="gallery-card-caption"
                      className="gallery-caption-overlay pointer-events-none absolute inset-x-0 bottom-0 flex items-end px-3 pt-7 pb-2.5"
                    >
                      <div className="w-full overflow-hidden">
                        <span className="gallery-caption-text block truncate font-sans font-medium text-sm leading-snug text-white">
                          {title}
                        </span>
                      </div>
                    </div>
                  </ImageViewerThumbnail>
                </Card>
              );
            })}
          </ImageViewerGallery>

          <ImageViewerContent
            id="lightbox-root"
            header={
              <>
                <ImageViewerCounter id="lightbox-counter" className="text-white/80" />
                <div className="flex items-center gap-2">
                  <Button
                    id="lightbox-download"
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="下载当前图片"
                    loading={downloading}
                    onClick={() => void downloadImage(currentLightboxImage)}
                    className="size-10 rounded-full bg-white/10 text-white hover:bg-white/20 hover:text-white before:rounded-full focus-visible:ring-white"
                  >
                    <DownloadIcon className="size-4.5" />
                  </Button>
                  <ImageViewerClose id="lightbox-close" />
                </div>
              </>
            }
          >
            {sorted.length > 1 ? (
              <ImageViewerPrevious id="lightbox-prev" />
            ) : (
              <span className="size-10 shrink-0" aria-hidden="true" />
            )}
            <ImageViewerCaption
              id="lightbox-title"
              className="min-w-0 flex-1 truncate px-2 text-center font-medium text-sm text-white"
            />
            {sorted.length > 1 ? (
              <ImageViewerNext id="lightbox-next" />
            ) : (
              <span className="size-10 shrink-0" aria-hidden="true" />
            )}
          </ImageViewerContent>
        </ImageViewer>
      )}
    </div>
  );
}
