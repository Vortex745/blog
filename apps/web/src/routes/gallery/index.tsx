import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GallerySort } from "@blog/ui";
import { getGalleryPayload } from "../../lib/server/data";
import { buildHead } from "../../lib/seo";
import "../../styles/pages/gallery.css";

export const Route = createFileRoute("/gallery/")({
  head: () =>
    buildHead({
      title: "子衿的个人博客网站",
      description: "精心策划的瞬间收藏。探索光、结构与自然形态的交汇。",
    }),
  loader: () => getGalleryPayload(),
  component: GalleryPage,
});

// 本机下载计数 overlay（沿用 content-channel 删除前的存储 key 语义）。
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
  const [sortChanged, setSortChanged] = useState(false);
  const [overlay, setOverlay] = useState<DownloadOverlay>({});
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const overlayRef = useRef<DownloadOverlay>({});

  useEffect(() => {
    overlayRef.current = loadDownloadOverlay();
    setOverlay(overlayRef.current);
  }, []);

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
    overlayRef.current = {
      ...overlayRef.current,
      [String(targetId)]: Number(overlayRef.current[String(targetId)] || 0) + 1,
    };
    saveDownloadOverlay(overlayRef.current);
    setOverlay(overlayRef.current);
  }, []);

  async function downloadImage(img: GalleryImage | undefined, trigger: HTMLButtonElement | null) {
    if (!img?.url) return;
    const filename = getDownloadName(img);
    trigger?.setAttribute("aria-busy", "true");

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
      trigger?.removeAttribute("aria-busy");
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

  // 灯箱开启时锁定页面滚动。
  useEffect(() => {
    if (lightboxOpen) {
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = "";
      };
    }
  }, [lightboxOpen]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (lightboxIndex === null) return;
      if (event.key === "Escape") closeLightbox();
      if (event.key === "ArrowRight") goNext();
      if (event.key === "ArrowLeft") goPrev();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [lightboxIndex, closeLightbox, goNext, goPrev]);

  const hasImages = sorted.length > 0;

  return (
    <div className="pg-gallery" style={{ display: "contents" }}>
      <section className="gallery-content">
        <div className="editorial-container">
          <div className="gallery-toolbar" data-animate="fade-up">
            <h1 className="gallery-toolbar-title">图库展示</h1>

            <div className="sort-bar">
              <GallerySort
                onValueChange={(value) => {
                  setSortMode(value === "downloads" ? "downloads" : "latest");
                  setSortChanged(true);
                }}
              />
            </div>
          </div>

          <div
            key={`${sortMode}-${sortChanged ? "sorted" : "initial"}`}
            className={`gallery-grid ${hasImages ? "" : "is-empty"} ${sorted.length === 1 ? "is-single" : ""} ${sortChanged ? "is-refreshing" : ""}`}
            id="gallery-grid"
          >
            {!hasImages && (
              <div className="empty-placeholder" id="empty-initial">
                <svg
                  width="44"
                  height="44"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="empty-icon"
                  aria-hidden="true"
                >
                  <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
                  <circle cx="9" cy="9" r="2" />
                  <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
                </svg>
                <p className="empty-title">暂无图片</p>
                <p className="empty-desc">请在后台图库管理中上传图片。</p>
              </div>
            )}
            {sorted.map((img, idx) => {
              const title = displayTitle(img);
              return (
                <article key={img.id || img.url} className="gallery-item" data-index={idx}>
                  <button
                    className="gallery-card"
                    type="button"
                    aria-label={`查看 ${title}`}
                    onClick={() => setLightboxIndex(idx)}
                  >
                    <span className="gallery-media">
                      <img
                        src={img.url}
                        alt={title}
                        className="gallery-image"
                        loading="lazy"
                        decoding="async"
                      />
                    </span>
                    <span className="gallery-title">{title}</span>
                  </button>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      <div id="lightbox-root" className={lightboxOpen ? "is-open" : ""} aria-hidden={!lightboxOpen}>
        <div className="lightbox-backdrop" id="lightbox-backdrop">
          <div
            className="lightbox-container"
            role="dialog"
            aria-modal="true"
            aria-labelledby="lightbox-title"
          >
            <div className="lightbox-toolbar" aria-label="图片操作">
              <button
                className="lightbox-action glass"
                data-kind="dark"
                id="lightbox-download"
                type="button"
                aria-label="下载当前图片"
                onClick={(event) => {
                  event.stopPropagation();
                  void downloadImage(currentLightboxImage, event.currentTarget);
                }}
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M12 3v12" />
                  <path d="m7 10 5 5 5-5" />
                  <path d="M5 21h14" />
                </svg>
              </button>
              <button
                className="lightbox-action glass"
                data-kind="dark"
                id="lightbox-close"
                type="button"
                aria-label="关闭"
                onClick={(event) => {
                  event.stopPropagation();
                  closeLightbox();
                }}
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M18 6 6 18" />
                  <path d="m6 6 12 12" />
                </svg>
              </button>
            </div>

            <button
              className="lightbox-nav glass lightbox-prev"
              data-kind="dark"
              id="lightbox-prev"
              type="button"
              aria-label="上一张"
              hidden={sorted.length <= 1}
              onClick={(event) => {
                event.stopPropagation();
                goPrev();
              }}
            >
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="m15 18-6-6 6-6" />
              </svg>
            </button>

            <figure className="lightbox-figure">
              <img
                id="lightbox-image"
                className="lightbox-image"
                src={currentLightboxImage?.url ?? ""}
                alt={currentLightboxImage ? displayTitle(currentLightboxImage) : ""}
              />
              <figcaption className="lightbox-info">
                <p id="lightbox-title" className="lightbox-title">
                  {currentLightboxImage ? displayTitle(currentLightboxImage) : ""}
                </p>
              </figcaption>
            </figure>

            <button
              className="lightbox-nav glass lightbox-next"
              data-kind="dark"
              id="lightbox-next"
              type="button"
              aria-label="下一张"
              hidden={sorted.length <= 1}
              onClick={(event) => {
                event.stopPropagation();
                goNext();
              }}
            >
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="m9 18 6-6-6-6" />
              </svg>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
