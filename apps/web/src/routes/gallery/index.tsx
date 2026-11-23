import { createFileRoute } from "@tanstack/react-router";
import { GallerySort } from "@blog/ui";
import { Button } from "@blog/ui/ui/button";
import { Card, CardPanel } from "@blog/ui/ui/card";
import {
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@blog/ui/ui/dialog";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@blog/ui/ui/empty";
import { ChevronLeftIcon, ChevronRightIcon, DownloadIcon, ImagesIcon, XIcon } from "lucide-react";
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
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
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

  const lightboxOpen = lightboxIndex !== null && lightboxIndex < sorted.length;
  const currentLightboxImage = lightboxOpen ? sorted[lightboxIndex!] : undefined;

  const goNext = useCallback(() => {
    setLightboxIndex((index) => {
      if (index === null || sorted.length < 1) return index;
      return (index + 1) % sorted.length;
    });
  }, [sorted.length]);

  const goPrev = useCallback(() => {
    setLightboxIndex((index) => {
      if (index === null || sorted.length < 1) return index;
      return (index - 1 + sorted.length) % sorted.length;
    });
  }, [sorted.length]);

  const closeLightbox = useCallback(() => {
    setLightboxIndex(null);
  }, []);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-10 sm:px-6 lg:py-14">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-heading text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
          图库展示
        </h1>
        <GallerySort
          onValueChange={(value) => {
            setSortMode(value === "downloads" ? "downloads" : "latest");
          }}
        />
      </header>

      {sorted.length === 0 ? (
        <Empty id="empty-initial">
          <EmptyMedia variant="icon">
            <ImagesIcon />
          </EmptyMedia>
          <EmptyHeader>
            <EmptyTitle>暂无图片</EmptyTitle>
            <EmptyDescription>请在后台图库管理中上传图片。</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div
          id="gallery-grid"
          className={
            sorted.length === 1
              ? "grid max-w-md grid-cols-1 gap-4"
              : "grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
          }
        >
          {sorted.map((img, idx) => {
            const title = displayTitle(img);
            return (
              <Card
                key={img.id || img.url}
                data-index={idx}
                className="group overflow-hidden transition-colors hover:border-ring/40"
              >
                <button
                  type="button"
                  aria-label={`查看 ${title}`}
                  onClick={() => setLightboxIndex(idx)}
                  className="gallery-card flex w-full cursor-pointer flex-col text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <div className="aspect-[4/3] w-full overflow-hidden border-b bg-muted/40">
                    <img
                      src={img.url}
                      alt={title}
                      loading="lazy"
                      decoding="async"
                      className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                    />
                  </div>
                  <CardPanel className="p-3.5">
                    <span className="block truncate font-medium text-sm text-foreground">
                      {title}
                    </span>
                  </CardPanel>
                </button>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog
        open={lightboxOpen}
        onOpenChange={(open) => {
          if (!open) closeLightbox();
        }}
      >
        <DialogPopup
          id="lightbox-root"
          className="max-w-4xl"
          showCloseButton={false}
          onKeyDown={(event) => {
            if (event.key === "ArrowRight") {
              event.preventDefault();
              goNext();
            } else if (event.key === "ArrowLeft") {
              event.preventDefault();
              goPrev();
            }
          }}
        >
          <DialogHeader className="flex flex-row items-center justify-between gap-4">
            <DialogTitle id="lightbox-title" className="truncate text-base">
              {currentLightboxImage ? displayTitle(currentLightboxImage) : ""}
            </DialogTitle>
            <div className="flex items-center gap-1.5">
              <Button
                id="lightbox-download"
                type="button"
                variant="outline"
                size="icon-sm"
                aria-label="下载当前图片"
                loading={downloading}
                onClick={() => void downloadImage(currentLightboxImage)}
              >
                <DownloadIcon className="size-4" />
              </Button>
              <Button
                id="lightbox-close"
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="关闭"
                onClick={closeLightbox}
              >
                <XIcon className="size-4" />
              </Button>
            </div>
          </DialogHeader>

          <DialogPanel>
            {currentLightboxImage && (
              <img
                id="lightbox-image"
                src={currentLightboxImage.url}
                alt={displayTitle(currentLightboxImage)}
                className="max-h-[68vh] w-full rounded-xl object-contain"
              />
            )}
          </DialogPanel>

          {sorted.length > 1 && (
            <DialogFooter className="justify-between">
              <Button id="lightbox-prev" type="button" variant="outline" size="sm" onClick={goPrev}>
                <ChevronLeftIcon />
                <span>上一张</span>
              </Button>
              <Button id="lightbox-next" type="button" variant="outline" size="sm" onClick={goNext}>
                <span>下一张</span>
                <ChevronRightIcon />
              </Button>
            </DialogFooter>
          )}
        </DialogPopup>
      </Dialog>
    </div>
  );
}
