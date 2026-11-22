import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { readContentGallery } from "@blog/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { uploadImageWithProgress, validateImageUrl } from "../../scripts/admin-upload";
import { showElementStatus } from "../../scripts/admin-status";
import { showToast } from "../../scripts/admin-toast";
import { escapeHtml } from "../../lib/admin-content";
import { buildHead } from "../../lib/seo";
import "../../styles/pages/admin-gallery.css";

export const Route = createFileRoute("/admin/gallery")({
  head: () => buildHead({ title: "子衿的个人博客后台", description: "图库管理" }),
  loader: () => getAdminGallery(),
  component: AdminGalleryPage,
});

type GalleryItem = {
  id?: string;
  url?: string;
  title?: string;
  name?: string;
  filename?: string;
  size?: number;
  type?: string;
  source?: string;
  date?: string;
  downloadCount?: number;
};

type GalleryResponse = { ok: boolean; gallery?: GalleryItem[]; message?: string };

const getAdminGallery = createServerFn({ method: "GET" }).handler(async () => {
  const gallery = await readContentGallery().catch(() => []);
  return {
    gallery: gallery.map((g) => ({
      id: g.id,
      url: g.imageData,
      title: g.title,
      name: g.title,
      filename: g.title,
      size: 0,
      type: "image/unknown",
      source: "sqlite",
      date: g.date.toISOString(),
      downloadCount: 0,
    })),
  };
});

function formatFileSize(bytes?: number) {
  const size = bytes ?? 0;
  if (size < 1024) return size + " B";
  if (size < 1024 * 1024) return (size / 1024).toFixed(1) + " KB";
  return (size / 1024 / 1024).toFixed(1) + " MB";
}

function stripFileExtension(value: string | undefined) {
  return String(value || "").replace(/\.[a-z0-9]{2,5}$/i, "");
}

function normalizeTitle(value: string | undefined, fallback: string | undefined) {
  return String(value || "").trim() || String(fallback || "未命名图片").trim();
}

function getConfiguredUploadTitle(file: File, baseTitle: string, index: number, total: number) {
  const title = normalizeTitle(baseTitle, stripFileExtension(file.name));
  return total > 1 ? `${title} ${index + 1}` : title;
}

function getUrlFallbackTitle(url: string) {
  try {
    const pathname = new URL(url).pathname;
    const filename = decodeURIComponent(pathname.split("/").filter(Boolean).pop() || "");
    return stripFileExtension(filename) || "链接图片";
  } catch {
    return "链接图片";
  }
}

function renderGalleryHtml(gallery: GalleryItem[]): string {
  if (gallery.length === 0) {
    return '<div class="empty-state">暂无图片，使用上方上传功能添加。</div>';
  }
  return gallery
    .map((img, idx) => {
      const title = normalizeTitle(img.title, stripFileExtension(img.name));
      const fileLabel = img.filename || img.name || title;
      return `
    <div class="gallery-item" data-index="${idx}">
      <div class="gallery-item-thumb">
        <img src="${escapeHtml(img.url)}" alt="${escapeHtml(title)}" loading="lazy" />
        <div class="gallery-item-overlay">
          <button type="button" class="gallery-btn-view glass" data-kind="dark" data-action="view" title="预览">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>
          </button>
          <button type="button" class="gallery-btn-delete glass" data-kind="dark" data-action="delete" title="删除">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>
          </button>
        </div>
      </div>
      <div class="gallery-item-info">
        <span class="gallery-item-name" title="${escapeHtml(title)}">${escapeHtml(title)}</span>
        <span class="gallery-item-meta">${escapeHtml(fileLabel)} · ${formatFileSize(img.size)}</span>
      </div>
    </div>
  `;
    })
    .join("");
}

function AdminGalleryPage() {
  const queryClient = useQueryClient();

  const galleryQuery = useQuery({
    queryKey: ["admin-gallery"],
    queryFn: async (): Promise<{ gallery: GalleryItem[] }> => {
      const response = await fetch("/api/gallery", { cache: "no-store" });
      const data = (await response.json()) as GalleryResponse;
      return { gallery: Array.isArray(data.gallery) ? data.gallery : [] };
    },
    initialData: Route.useLoaderData() as { gallery: GalleryItem[] },
    staleTime: 0,
  });

  const galleryRef = useRef<GalleryItem[]>([]);

  useEffect(() => {
    galleryRef.current = galleryQuery.data?.gallery ?? [];
  }, [galleryQuery.data]);

  const gridRef = useRef<HTMLDivElement | null>(null);
  const countRef = useRef<HTMLSpanElement | null>(null);

  // 数据到达 / 服务端归一化后重绘列表（唯一的列表渲染出口）。
  useEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const gallery = galleryRef.current;
    if (countRef.current) countRef.current.textContent = `${gallery.length} 张图片`;
    grid.innerHTML = renderGalleryHtml(gallery);
  }, [galleryQuery.data]);

  useEffect(() => {
    const galleryGrid = gridRef.current;
    if (!galleryGrid) return;

    const uploadStatus = document.getElementById("upload-status");
    const uploadProgressList = document.getElementById("upload-progress-list");
    const dropZone = document.getElementById("drop-zone") as HTMLElement | null;
    const localFileInput = document.getElementById("local-file-input") as HTMLInputElement | null;
    const urlInput = document.getElementById("gallery-url-input") as HTMLInputElement | null;
    const urlTitleInput = document.getElementById(
      "gallery-url-title-input",
    ) as HTMLInputElement | null;
    const btnAddUrl = document.getElementById("btn-add-url");
    const urlImportPreview = document.getElementById("url-import-preview");
    const urlImportImg = document.getElementById("url-import-img") as HTMLImageElement | null;
    const urlImportStatus = document.getElementById("url-import-status");
    const btnConfirmImport = document.getElementById(
      "btn-confirm-import",
    ) as HTMLButtonElement | null;
    const urlImportStatusMsg = document.getElementById("url-import-status-msg");

    // Preview modal
    const previewModal = document.getElementById("preview-modal");
    const previewImg = document.getElementById("preview-img") as HTMLImageElement | null;
    const previewName = document.getElementById("preview-name");
    const previewSize = document.getElementById("preview-size");
    const uploadNameModal = document.getElementById("upload-name-modal");
    const uploadNameInput = document.getElementById("upload-name-input") as HTMLInputElement | null;
    const uploadNameSummary = document.getElementById("upload-name-summary");

    function getGallery(): GalleryItem[] {
      return galleryRef.current;
    }

    async function saveGallery(next: GalleryItem[]): Promise<boolean> {
      try {
        const response = await fetch("/api/gallery", {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ gallery: next }),
        });
        const result = (await response.json().catch(() => ({}))) as GalleryResponse;
        if (!response.ok || !result.ok) {
          throw new Error(result.message || "云端同步失败");
        }
        if (Array.isArray(result.gallery)) {
          galleryRef.current = result.gallery;
          queryClient.setQueryData(["admin-gallery"], { gallery: result.gallery });
        }
        await queryClient.invalidateQueries({ queryKey: ["admin-gallery"] });
        return true;
      } catch (err) {
        const message = err instanceof Error ? err.message : "云端同步失败";
        showToast(`云端同步失败：${message}`, "error");
        showUploadStatus(`云端同步失败：${message}`, "error");
        return false;
      }
    }

    function showUploadStatus(text: string, type: string) {
      showElementStatus(uploadStatus, text, type, { className: "upload-status", clearMs: 4000 });
    }

    function showUrlImportStatus(text: string, type: string) {
      showElementStatus(urlImportStatusMsg, text, type, {
        className: "upload-status",
        clearMs: 4000,
      });
    }

    // ===== Upload Progress =====
    function createProgressItem(id: string, filename: string) {
      const item = document.createElement("div");
      item.className = "progress-item";
      item.dataset.id = id;
      item.innerHTML = `
        <span class="progress-item-name">${escapeHtml(filename)}</span>
        <div class="progress-item-bar">
          <div class="progress-item-fill" style="width: 0%"></div>
        </div>
        <span class="progress-item-text">0%</span>
      `;
      uploadProgressList?.appendChild(item);
      return item;
    }

    function updateProgressItem(id: string, percent: number) {
      const item = uploadProgressList?.querySelector(`[data-id="${id}"]`);
      if (!item) return;
      const fill = item.querySelector(".progress-item-fill") as HTMLElement | null;
      const text = item.querySelector(".progress-item-text");
      if (fill) fill.style.width = percent + "%";
      if (text) text.textContent = percent + "%";
    }

    function removeProgressItem(id: string) {
      const item = uploadProgressList?.querySelector(`[data-id="${id}"]`);
      if (item) item.remove();
    }

    // ===== Upload Logic =====
    async function uploadGalleryImage(file: File, title: string) {
      const id = "upload-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6);
      createProgressItem(id, file.name);

      try {
        const image = await uploadImageWithProgress("/api/upload/content", file, (p) =>
          updateProgressItem(id, p),
        );
        updateProgressItem(id, 100);
        setTimeout(() => removeProgressItem(id), 800);

        const item: GalleryItem = {
          id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
          url: image.url,
          title,
          name: title,
          filename: file.name,
          size: file.size,
          type: file.type,
          source: "local",
          date: new Date().toISOString(),
          downloadCount: 0,
        };
        const next = [item, ...getGallery()];
        await saveGallery(next);
        showUploadStatus(`「${title}」上传成功`, "success");
        return item;
      } catch (err) {
        removeProgressItem(id);
        showUploadStatus(err instanceof Error ? err.message : "上传失败", "error");
        return null;
      }
    }

    // ===== Local Upload Events =====
    let pendingLocalUploadFiles: File[] = [];

    function openUploadNameDialog(files: File[]) {
      pendingLocalUploadFiles = files;
      if (uploadNameSummary) {
        uploadNameSummary.textContent =
          files.length > 1 ? `已选择 ${files.length} 张图片` : `已选择 ${files[0]?.name || "图片"}`;
      }
      if (uploadNameInput) {
        uploadNameInput.value = files.length === 1 ? stripFileExtension(files[0]?.name) : "";
      }
      uploadNameModal?.classList.add("is-open");
      document.body.style.overflow = "hidden";
      window.setTimeout(() => {
        uploadNameInput?.focus();
        uploadNameInput?.select();
      }, 0);
    }

    function closeUploadNameDialog() {
      uploadNameModal?.classList.remove("is-open");
      document.body.style.overflow = "";
      pendingLocalUploadFiles = [];
      if (uploadNameInput) uploadNameInput.value = "";
      if (uploadNameSummary) uploadNameSummary.textContent = "";
    }

    async function confirmLocalUpload() {
      const files = pendingLocalUploadFiles.slice();
      if (files.length === 0) return;

      const baseTitle = String(uploadNameInput?.value || "").trim();
      if (!baseTitle) {
        showUploadStatus("请输入图片名称", "error");
        uploadNameInput?.focus();
        return;
      }

      closeUploadNameDialog();
      for (const [index, file] of files.entries()) {
        await uploadGalleryImage(
          file,
          getConfiguredUploadTitle(file, baseTitle, index, files.length),
        );
      }
    }

    function handleLocalFiles(files: File[]) {
      const imageFiles = files.filter((f) => f.type.startsWith("image/"));
      if (imageFiles.length === 0) {
        showUploadStatus("请选择图片文件", "error");
        return;
      }
      openUploadNameDialog(imageFiles);
    }

    const onDragover = (e: DragEvent) => {
      e.preventDefault();
      dropZone?.classList.add("is-dragover");
    };
    const onDragleave = () => dropZone?.classList.remove("is-dragover");
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      dropZone?.classList.remove("is-dragover");
      const files = Array.from(e.dataTransfer?.files || []).filter((f) =>
        f.type.startsWith("image/"),
      );
      handleLocalFiles(files);
    };
    dropZone?.addEventListener("dragover", onDragover);
    dropZone?.addEventListener("dragleave", onDragleave);
    dropZone?.addEventListener("drop", onDrop);

    const onFileChange = (e: Event) => {
      const files = Array.from((e.target as HTMLInputElement).files || []);
      handleLocalFiles(files);
      if (localFileInput) localFileInput.value = "";
    };
    localFileInput?.addEventListener("change", onFileChange);

    const onConfirmName = () => void confirmLocalUpload();
    document.getElementById("btn-confirm-upload-name")?.addEventListener("click", onConfirmName);
    const onCancelName = () => closeUploadNameDialog();
    document.getElementById("btn-cancel-upload-name")?.addEventListener("click", onCancelName);
    const onCloseName = () => closeUploadNameDialog();
    document.getElementById("btn-close-upload-name")?.addEventListener("click", onCloseName);
    const onBackdropName = () => closeUploadNameDialog();
    uploadNameModal?.querySelector(".modal-backdrop")?.addEventListener("click", onBackdropName);

    const onNameKeydown = (e: KeyboardEvent) => {
      if (e.key === "Enter") {
        e.preventDefault();
        void confirmLocalUpload();
      }
      if (e.key === "Escape") {
        closeUploadNameDialog();
      }
    };
    uploadNameInput?.addEventListener("keydown", onNameKeydown);

    // ===== URL Import =====
    let currentImportUrl = "";
    let currentImportValid = false;

    const onAddUrl = async () => {
      const url = urlInput?.value.trim();
      if (!url) {
        showUrlImportStatus("请输入图片 URL", "error");
        return;
      }
      if (!url.match(/^https?:\/\/.+/i)) {
        showUrlImportStatus("URL 必须以 http:// 或 https:// 开头", "error");
        return;
      }

      currentImportUrl = "";
      currentImportValid = false;
      if (btnConfirmImport) btnConfirmImport.disabled = true;
      if (urlImportPreview) urlImportPreview.classList.remove("hidden");
      if (urlImportImg) urlImportImg.src = url;
      if (urlImportStatus) {
        urlImportStatus.textContent = "验证中...";
        urlImportStatus.className = "url-import-status";
      }
      showUrlImportStatus("正在验证图片链接...", "info");

      const result = await validateImageUrl(url);
      if (result.valid) {
        currentImportUrl = url;
        currentImportValid = true;
        if (btnConfirmImport) btnConfirmImport.disabled = false;
        if (urlImportStatus) {
          urlImportStatus.textContent = `验证通过 (${result.type})`;
          urlImportStatus.className = "url-import-status is-success";
        }
        showUrlImportStatus("图片链接验证通过，可以导入", "success");
      } else {
        if (urlImportStatus) {
          urlImportStatus.textContent = "验证失败: " + result.error;
          urlImportStatus.className = "url-import-status is-error";
        }
        showUrlImportStatus("图片链接验证失败", "error");
      }
    };
    btnAddUrl?.addEventListener("click", onAddUrl);

    const onConfirmImport = () => {
      if (!currentImportUrl || !currentImportValid) return;
      const title = normalizeTitle(urlTitleInput?.value, getUrlFallbackTitle(currentImportUrl));

      const item: GalleryItem = {
        id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
        url: currentImportUrl,
        title,
        name: title,
        filename: getUrlFallbackTitle(currentImportUrl),
        size: 0,
        type: "image/unknown",
        source: "url",
        date: new Date().toISOString(),
        downloadCount: 0,
      };
      void saveGallery([item, ...getGallery()]);

      // Reset
      if (urlInput) urlInput.value = "";
      if (urlTitleInput) urlTitleInput.value = "";
      if (urlImportPreview) urlImportPreview.classList.add("hidden");
      if (urlImportImg) urlImportImg.src = "";
      currentImportUrl = "";
      currentImportValid = false;
      if (btnConfirmImport) btnConfirmImport.disabled = true;
      showUrlImportStatus("图片导入成功", "success");
    };
    btnConfirmImport?.addEventListener("click", onConfirmImport);

    // ===== Tab Switching =====
    const uploadTabs = Array.from(document.querySelectorAll<HTMLElement>(".upload-tab"));
    const uploadPanels = Array.from(document.querySelectorAll<HTMLElement>(".upload-panel"));
    const tabListeners: Array<() => void> = [];
    uploadTabs.forEach((tab) => {
      const listener = () => {
        const target = tab.dataset.tab;
        uploadTabs.forEach((t) => t.classList.remove("active"));
        tab.classList.add("active");
        uploadPanels.forEach((p) => {
          if (p.id === "panel-" + target) {
            p.classList.remove("hidden");
          } else {
            p.classList.add("hidden");
          }
        });
      };
      tab.addEventListener("click", listener);
      tabListeners.push(() => tab.removeEventListener("click", listener));
    });

    // ===== Gallery Actions =====
    const onGridClick = async (e: MouseEvent) => {
      const btn = e.target instanceof Element ? e.target.closest("[data-action]") : null;
      if (!btn) return;
      const gallery = getGallery();
      const item = btn.closest(".gallery-item");
      const idx = Number.parseInt(item?.getAttribute("data-index") ?? "-1", 10);
      if (idx < 0 || idx >= gallery.length) return;

      const img = gallery[idx];

      if ((btn as HTMLElement).dataset.action === "view") {
        if (previewImg) previewImg.src = img.url ?? "";
        if (previewName)
          previewName.textContent = normalizeTitle(img.title, stripFileExtension(img.name));
        if (previewSize) previewSize.textContent = formatFileSize(img.size);
        previewModal?.classList.add("is-open");
        document.body.style.overflow = "hidden";
      } else if ((btn as HTMLElement).dataset.action === "delete") {
        if (await window.showConfirmDialog(`确定要删除「${img.name}」吗？`)) {
          const next = gallery.slice();
          next.splice(idx, 1);
          await saveGallery(next);
          showUploadStatus("图片已删除", "success");
        }
      }
    };
    galleryGrid.addEventListener("click", onGridClick);

    // ===== Preview Modal =====
    function closePreviewModal() {
      previewModal?.classList.remove("is-open");
      document.body.style.overflow = "";
      if (previewImg) previewImg.src = "";
    }

    const onClosePreview = () => closePreviewModal();
    document.getElementById("btn-close-preview")?.addEventListener("click", onClosePreview);
    const onPreviewBackdrop = () => closePreviewModal();
    previewModal?.querySelector(".modal-backdrop")?.addEventListener("click", onPreviewBackdrop);

    return () => {
      dropZone?.removeEventListener("dragover", onDragover);
      dropZone?.removeEventListener("dragleave", onDragleave);
      dropZone?.removeEventListener("drop", onDrop);
      localFileInput?.removeEventListener("change", onFileChange);
      document
        .getElementById("btn-confirm-upload-name")
        ?.removeEventListener("click", onConfirmName);
      document.getElementById("btn-cancel-upload-name")?.removeEventListener("click", onCancelName);
      document.getElementById("btn-close-upload-name")?.removeEventListener("click", onCloseName);
      uploadNameModal
        ?.querySelector(".modal-backdrop")
        ?.removeEventListener("click", onBackdropName);
      uploadNameInput?.removeEventListener("keydown", onNameKeydown);
      btnAddUrl?.removeEventListener("click", onAddUrl);
      btnConfirmImport?.removeEventListener("click", onConfirmImport);
      galleryGrid.removeEventListener("click", onGridClick);
      document.getElementById("btn-close-preview")?.removeEventListener("click", onClosePreview);
      previewModal
        ?.querySelector(".modal-backdrop")
        ?.removeEventListener("click", onPreviewBackdrop);
      tabListeners.forEach((off) => off());
    };
  }, [queryClient]);

  const gallery = galleryQuery.data?.gallery ?? [];

  return (
    <div>
      <div className="admin-page-header">
        <h1 className="admin-page-title">图库管理</h1>
        <p className="admin-page-desc">管理图片资源，支持本地上传和图床链接导入。</p>
      </div>

      {/* Upload Section */}
      <section className="form-section upload-section">
        <div className="section-header">
          <h2 className="section-title">上传图片</h2>
        </div>

        {/* Upload Tabs */}
        <div className="upload-tabs">
          <button type="button" className="upload-tab active" data-tab="local">
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="17 8 12 3 7 8" />
              <line x1="12" x2="12" y1="3" y2="15" />
            </svg>
            本地上传
          </button>
          <button type="button" className="upload-tab" data-tab="url">
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
              <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
            </svg>
            图床链接
          </button>
        </div>

        {/* Local Upload Panel */}
        <div id="panel-local" className="upload-panel">
          <div className="drop-zone" id="drop-zone">
            <input
              type="file"
              id="local-file-input"
              accept="image/jpeg,image/png,image/gif,image/webp,image/bmp,image/tiff"
              multiple
              className="file-input"
            />
            <div className="drop-zone-content">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="40"
                height="40"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="17 8 12 3 7 8" />
                <line x1="12" x2="12" y1="3" y2="15" />
              </svg>
              <span className="drop-title">点击或拖拽图片到此处选择</span>
              <span className="drop-hint">选择后填写图片名称并确认上传，单张最大 32MB</span>
            </div>
          </div>
          {/* Upload Progress List */}
          <div id="upload-progress-list" className="upload-progress-list"></div>
          {/* Upload Status */}
          <div id="upload-status" className="upload-status"></div>
        </div>

        {/* URL Import Panel */}
        <div id="panel-url" className="upload-panel hidden">
          <div className="url-import-form">
            <div className="gallery-title-field">
              <label htmlFor="gallery-url-title-input" className="field-label">
                图片标题
              </label>
              <input
                type="text"
                id="gallery-url-title-input"
                className="field-input"
                placeholder="为这张图片添加标题"
              />
            </div>
            <label htmlFor="gallery-url-input" className="field-label">
              图片链接
            </label>
            <div className="url-input-row">
              <input
                type="url"
                id="gallery-url-input"
                className="field-input"
                placeholder="输入图片 URL，如 https://example.com/image.jpg"
              />
              <button type="button" id="btn-add-url" className="btn-primary">
                添加
              </button>
            </div>
            <div id="url-import-preview" className="url-import-preview hidden">
              <img id="url-import-img" src="" alt="预览" />
              <div className="url-import-info">
                <span id="url-import-status" className="url-import-status">
                  验证中...
                </span>
                <button
                  type="button"
                  id="btn-confirm-import"
                  className="btn-primary btn-small"
                  disabled
                >
                  确认导入
                </button>
              </div>
            </div>
            <div id="url-import-status-msg" className="upload-status"></div>
          </div>
        </div>
      </section>

      {/* Gallery Grid */}
      <section className="form-section gallery-section">
        <div className="section-header">
          <h2 className="section-title">图片列表</h2>
          <span id="image-count" className="section-badge" ref={countRef}>
            {gallery.length} 张图片
          </span>
        </div>
        {/* 网格内容完全由 data-effect 渲染（innerHTML），React 不管理其子节点。 */}
        <div id="gallery-grid" className="gallery-grid" ref={gridRef} />
      </section>

      {/* Image Preview Modal */}
      <div id="preview-modal" className="modal">
        <div className="modal-backdrop"></div>
        <div className="modal-panel modal-panel-image">
          <button
            type="button"
            id="btn-close-preview"
            className="btn-icon btn-close-modal glass"
            data-kind="dark"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
          <img id="preview-img" src="" alt="预览" />
          <div className="preview-info">
            <span id="preview-name" className="preview-name"></span>
            <span id="preview-size" className="preview-size"></span>
          </div>
        </div>
      </div>

      {/* Local Upload Name Modal */}
      <div id="upload-name-modal" className="modal upload-name-modal">
        <div className="modal-backdrop"></div>
        <div className="upload-name-panel glass">
          <div className="upload-name-header">
            <h3 className="upload-name-title">配置图片名称</h3>
            <button
              type="button"
              id="btn-close-upload-name"
              className="upload-name-close"
              aria-label="关闭"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M18 6 6 18" />
                <path d="m6 6 12 12" />
              </svg>
            </button>
          </div>
          <div className="upload-name-body">
            <p id="upload-name-summary" className="upload-name-summary"></p>
            <label htmlFor="upload-name-input" className="field-label">
              图片名称
            </label>
            <input
              type="text"
              id="upload-name-input"
              className="field-input"
              maxLength={80}
              autoComplete="off"
            />
            <p className="field-help">多张图片会按输入名称自动追加序号。</p>
          </div>
          <div className="upload-name-footer">
            <button type="button" id="btn-cancel-upload-name" className="btn-secondary">
              取消
            </button>
            <button type="button" id="btn-confirm-upload-name" className="btn-primary">
              确认上传
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
