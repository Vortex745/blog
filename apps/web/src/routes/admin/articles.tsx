import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { readContentArticles } from "@blog/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { ADMIN_IMAGE_PLACEHOLDER } from "@blog/core/placeholder-images";
import {
  initMarkdownRenderers,
  refreshMarkdownRendererFor,
} from "../../scripts/admin-markdown-renderer";
import { PRESET_PROMPTS, ensureLlmSettings, runAiPolish } from "../../scripts/admin-ai-polish";
import {
  uploadImageWithProgress,
  validateImageFile,
  validateImageUrl,
  COVER_IMAGE_MAX_SIZE,
} from "../../scripts/admin-upload";
import { showElementStatus } from "../../scripts/admin-status";
import { showToast } from "../../scripts/admin-toast";
import { escapeHtml, formatDate, type AdminArticle } from "../../lib/admin-content";
import { buildHead } from "../../lib/seo";
import "../../styles/pages/admin-articles.css";

export const Route = createFileRoute("/admin/articles")({
  head: () => buildHead({ title: "子衿的个人博客后台", description: "文章管理" }),
  loader: () => getAdminArticles(),
  component: AdminArticlesPage,
});

const getAdminArticles = createServerFn({ method: "GET" }).handler(async () => {
  const articles = await readContentArticles().catch(() => []);
  return {
    articles: articles.map((a) => ({
      id: a.id,
      title: a.title,
      content: a.content,
      description: a.description,
      coverImage: a.coverImage,
      tags: a.tags,
      date: a.date.toISOString(),
      updatedAt: a.updatedAt?.toISOString(),
    })),
  };
});

type ArticlesResponse = {
  ok: boolean;
  articles?: AdminArticle[];
  storage?: string;
  message?: string;
};
type ArticlesPayload = { articles: AdminArticle[] };

function AdminArticlesPage() {
  const queryClient = useQueryClient();

  const articlesQuery = useQuery({
    queryKey: ["admin-articles"],
    queryFn: async (): Promise<ArticlesPayload> => {
      const response = await fetch("/api/articles", { cache: "no-store" });
      const data = (await response.json()) as ArticlesResponse;
      return { articles: Array.isArray(data.articles) ? data.articles : [] };
    },
    initialData: Route.useLoaderData() as ArticlesPayload,
    staleTime: 0,
  });

  const articlesRef = useRef<AdminArticle[]>([]);

  useEffect(() => {
    articlesRef.current = articlesQuery.data?.articles ?? [];
  }, [articlesQuery.data]);

  const listRef = useRef<HTMLDivElement | null>(null);
  const countRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    const listEl = listRef.current;
    if (!listEl) return;

    // ===== Elements =====
    const modal = document.getElementById("article-modal")!;
    const modalTitle = document.getElementById("modal-title") as HTMLElement;
    const form = document.getElementById("article-form") as HTMLFormElement;
    const statusMsg = document.getElementById("status-msg");
    let handlingInvalid = false;

    // Tag elements
    const tagInput = document.getElementById("tag-input") as HTMLInputElement | null;
    const tagList = document.getElementById("tag-list");
    const tagsHidden = document.getElementById("a-tags") as HTMLInputElement | null;
    let currentTags: string[] = [];

    // Content editor
    const contentTextarea = document.getElementById("a-content") as HTMLTextAreaElement | null;
    initMarkdownRenderers();

    // ===== Helpers =====
    function getArticles(): AdminArticle[] {
      return articlesRef.current;
    }

    function showStatus(text: string, type: string) {
      showElementStatus(statusMsg, text, type);
    }

    async function saveArticles(next: AdminArticle[]): Promise<boolean> {
      try {
        const response = await fetch("/api/articles", {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ articles: next }),
        });
        const result = (await response.json().catch(() => ({}))) as ArticlesResponse;
        if (!response.ok || !result.ok) {
          throw new Error(result.message || "云端同步失败");
        }
        if (Array.isArray(result.articles)) {
          articlesRef.current = result.articles;
          // 服务端归一化数据直接进缓存：列表由 data-effect 统一重绘。
          queryClient.setQueryData(["admin-articles"], { articles: result.articles });
        }
        await queryClient.invalidateQueries({ queryKey: ["admin-articles"] });
        return true;
      } catch (err) {
        const message = err instanceof Error ? err.message : "云端同步失败";
        showToast(`云端同步失败：${message}`, "error");
        showStatus(`云端同步失败：${message}`, "error");
        return false;
      }
    }

    function getArticleValidationMessage(field: HTMLElement) {
      if (field.id === "a-title") {
        if ((field as HTMLInputElement).validity?.valueMissing) return "请填写文章标题";
        if ((field as HTMLInputElement).validity?.tooShort) return "文章标题至少需要 5 个字符";
        return "请检查文章标题";
      }
      if (field.id === "a-content") return "请输入文章内容";
      return (field as HTMLInputElement).validationMessage || "请检查表单内容";
    }

    function focusInvalidField(field: HTMLElement | null) {
      if (!field) return;
      const wrapper = field.closest(".field-group") || field;
      wrapper.scrollIntoView({ behavior: "smooth", block: "center" });
      setTimeout(() => field.focus({ preventScroll: true }), 120);
    }

    // ===== Cover Image Upload Module =====
    const coverImageInput = document.getElementById("cover-image-input") as HTMLInputElement | null;
    const coverPreview = document.getElementById("cover-preview") as HTMLImageElement | null;
    const coverPlaceholder = document.getElementById("cover-placeholder");
    const btnRemoveCover = document.getElementById("btn-remove-cover") as HTMLElement | null;
    const coverImageData = document.getElementById("cover-image-data") as HTMLInputElement | null;
    const coverProgress = document.getElementById("cover-progress");
    const coverProgressFill = document.getElementById("cover-progress-fill") as HTMLElement | null;
    const coverProgressText = document.getElementById("cover-progress-text");
    const coverStatus = document.getElementById("cover-status");

    function resetCoverUpload() {
      if (coverPreview) coverPreview.src = "";
      if (coverPreview) coverPreview.style.display = "none";
      if (btnRemoveCover) btnRemoveCover.style.display = "none";
      if (coverPlaceholder) coverPlaceholder.style.display = "flex";
      if (coverImageData) coverImageData.value = "";
      if (coverProgress) coverProgress.classList.add("hidden");
      if (coverStatus) coverStatus.textContent = "";
      if (coverStatus) coverStatus.className = "cover-status";
    }

    function showCoverPreview(dataUrl: string) {
      if (!coverPreview || !btnRemoveCover) return;
      coverPreview.src = dataUrl;
      coverPreview.style.display = "block";
      btnRemoveCover.style.display = "flex";
      if (coverPlaceholder) coverPlaceholder.style.display = "none";
    }

    function setCoverProgress(percent: number) {
      if (coverProgressFill) coverProgressFill.style.width = percent + "%";
      if (coverProgressText) coverProgressText.textContent = percent + "%";
    }

    function showCoverStatus(text: string, type: string) {
      showElementStatus(coverStatus, text, type, { className: "cover-status", clearMs: 0 });
    }

    function validateCoverFile(file: File) {
      const check = validateImageFile(file, COVER_IMAGE_MAX_SIZE);
      if (check.valid) return true;
      showCoverStatus(
        check.reason === "type"
          ? "仅支持 JPG、PNG、GIF、WebP 格式"
          : `文件过大 (${check.sizeMb}MB)，最大支持 ${check.maxSizeMb}MB`,
        "error",
      );
      return false;
    }

    async function processCoverImage(file: File) {
      if (!validateCoverFile(file)) return null;

      if (coverProgress) coverProgress.classList.remove("hidden");
      setCoverProgress(0);
      showCoverStatus("正在上传封面图片...", "info");

      try {
        const image = await uploadImageWithProgress("/api/upload/cover", file, setCoverProgress);
        setCoverProgress(100);
        showCoverPreview(image.url);
        if (coverImageData) coverImageData.value = image.url;
        showCoverStatus("封面图片上传成功", "success");
        setTimeout(() => {
          if (coverProgress) coverProgress.classList.add("hidden");
        }, 500);
        return image.url;
      } catch (err) {
        showCoverStatus(err instanceof Error ? err.message : "封面图片上传失败", "error");
        if (coverProgress) coverProgress.classList.add("hidden");
        return null;
      }
    }

    const onCoverChange = async (e: Event) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      await processCoverImage(file);
      if (coverImageInput) coverImageInput.value = "";
    };
    coverImageInput?.addEventListener("change", onCoverChange);

    const onRemoveCover = () => resetCoverUpload();
    btnRemoveCover?.addEventListener("click", onRemoveCover);

    // ===== Content Image Module (Paste + URL) =====
    const pasteArea = document.getElementById("paste-area");
    const pasteProgress = document.getElementById("paste-progress");
    const pasteProgressFill = document.getElementById("paste-progress-fill") as HTMLElement | null;
    const pasteProgressText = document.getElementById("paste-progress-text");
    const pasteStatus = document.getElementById("paste-status");
    const contentImagesList = document.getElementById("content-images-list");

    // Tab switching
    const contentImageTabs = Array.from(
      document.querySelectorAll<HTMLElement>(".content-image-tab"),
    );
    const contentImagePanels = Array.from(
      document.querySelectorAll<HTMLElement>(".content-image-panel"),
    );

    const tabListeners: Array<() => void> = [];
    contentImageTabs.forEach((tab) => {
      const listener = () => {
        const targetPanel = tab.dataset.tab;
        contentImageTabs.forEach((t) => t.classList.remove("active"));
        tab.classList.add("active");
        contentImagePanels.forEach((p) => {
          if (p.id === "tab-panel-" + targetPanel) {
            p.classList.remove("hidden");
          } else {
            p.classList.add("hidden");
          }
        });
      };
      tab.addEventListener("click", listener);
      tabListeners.push(() => tab.removeEventListener("click", listener));
    });

    function setPasteProgress(percent: number) {
      if (pasteProgressFill) pasteProgressFill.style.width = percent + "%";
      if (pasteProgressText) pasteProgressText.textContent = percent + "%";
    }

    function showPasteStatus(text: string, type: string) {
      showElementStatus(pasteStatus, text, type, { className: "cover-status", clearMs: 0 });
    }

    function insertMarkdownImage(url: string, altText: string) {
      if (!contentTextarea || !url) return;
      const markdown = `\n![${altText || "图片"}](${url})\n`;
      const start = contentTextarea.selectionStart;
      const text = contentTextarea.value;
      contentTextarea.value = text.substring(0, start) + markdown + text.substring(start);
      contentTextarea.selectionStart = contentTextarea.selectionEnd = start + markdown.length;
      contentTextarea.focus();
      refreshMarkdownRendererFor(contentTextarea);
    }

    function addContentImageItem(url: string, label: string, altText: string) {
      const imgId = "content-img-" + Date.now() + "-" + Math.random().toString(36).slice(2, 9);
      const imgItem = document.createElement("div");
      imgItem.className = "content-image-item";
      imgItem.dataset.id = imgId;
      imgItem.innerHTML = `
        <img src="${url}" alt="${escapeHtml(altText || label)}" class="content-image-thumb" />
        <span class="content-image-name">${escapeHtml(label || url)}</span>
        <button type="button" class="btn-remove-content-img" data-id="${imgId}">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
        </button>
      `;
      contentImagesList?.appendChild(imgItem);
    }

    function validateContentFile(file: File) {
      const check = validateImageFile(file, COVER_IMAGE_MAX_SIZE);
      if (check.valid) return true;
      showPasteStatus(
        check.reason === "type"
          ? "正文图片仅支持 JPG、PNG、GIF、WebP 格式"
          : `图片过大 (${check.sizeMb}MB)，最大支持 ${check.maxSizeMb}MB`,
        "error",
      );
      return false;
    }

    async function uploadContentImage(file: File, label: string) {
      if (!validateContentFile(file)) return;
      if (pasteProgress) pasteProgress.classList.remove("hidden");
      setPasteProgress(0);
      showPasteStatus("正在上传正文图片...", "info");

      try {
        const image = await uploadImageWithProgress("/api/upload/content", file, setPasteProgress);
        setPasteProgress(100);
        insertMarkdownImage(image.url, label || file.name || "正文图片");
        addContentImageItem(
          image.url,
          file.name || label || "正文图片",
          label || file.name || "正文图片",
        );
        showPasteStatus("正文图片上传并插入成功", "success");
        setTimeout(() => {
          if (pasteProgress) pasteProgress.classList.add("hidden");
        }, 500);
      } catch (err) {
        showPasteStatus(err instanceof Error ? err.message : "正文图片上传失败", "error");
        if (pasteProgress) pasteProgress.classList.add("hidden");
      }
    }

    async function handleClipboardPaste(event: Event) {
      const items = (event as ClipboardEvent).clipboardData?.items;
      if (!items) return;

      const imageFiles = Array.from(items)
        .filter((item) => item.type.startsWith("image/"))
        .map((item) => item.getAsFile())
        .filter(Boolean) as File[];

      if (imageFiles.length === 0) return;
      event.preventDefault();

      for (const file of imageFiles) {
        await uploadContentImage(file, "粘贴图片");
      }
    }

    const rendererEl = contentTextarea?.closest("[data-markdown-renderer]");
    rendererEl?.addEventListener("paste", handleClipboardPaste);
    pasteArea?.addEventListener("paste", handleClipboardPaste);
    pasteArea?.addEventListener("click", () => {
      pasteArea.focus();
      showPasteStatus("请复制图片后按 Ctrl+V 粘贴上传", "info");
    });

    const onContentImagesClick = (e: MouseEvent) => {
      const btn = e.target instanceof Element ? e.target.closest(".btn-remove-content-img") : null;
      if (!btn) return;
      const item = btn.closest(".content-image-item");
      if (item) item.remove();
    };
    contentImagesList?.addEventListener("click", onContentImagesClick);

    // ===== URL Image Insert =====
    const imageUrlInput = document.getElementById("image-url-input") as HTMLInputElement | null;
    const btnInsertUrl = document.getElementById("btn-insert-url");
    const urlPreview = document.getElementById("url-preview");
    const urlPreviewImg = document.getElementById("url-preview-img") as HTMLImageElement | null;
    const urlPreviewStatus = document.getElementById("url-preview-status");
    const btnConfirmUrl = document.getElementById("btn-confirm-url") as HTMLButtonElement | null;
    const urlStatus = document.getElementById("url-status");

    let currentUrlImage = "";
    let currentUrlImageValid = false;

    function showUrlStatus(text: string, type: string) {
      showElementStatus(urlStatus, text, type, { className: "cover-status", clearMs: 0 });
    }

    const onInsertUrl = async () => {
      const url = imageUrlInput?.value.trim();
      if (!url) {
        showUrlStatus("请输入图片 URL", "error");
        return;
      }

      if (!url.match(/^https?:\/\/.+/i)) {
        showUrlStatus("URL 必须以 http:// 或 https:// 开头", "error");
        return;
      }

      currentUrlImage = "";
      currentUrlImageValid = false;
      if (btnConfirmUrl) btnConfirmUrl.disabled = true;
      if (urlPreview) urlPreview.classList.remove("hidden");
      if (urlPreviewImg) urlPreviewImg.src = url;
      if (urlPreviewStatus) urlPreviewStatus.textContent = "验证中...";
      if (urlPreviewStatus) urlPreviewStatus.className = "url-status";
      showUrlStatus("正在验证图片链接...", "info");

      const result = await validateImageUrl(url);
      if (result.valid) {
        currentUrlImage = url;
        currentUrlImageValid = true;
        if (btnConfirmUrl) btnConfirmUrl.disabled = false;
        if (urlPreviewStatus) {
          urlPreviewStatus.textContent = `验证通过 (${result.type})`;
          urlPreviewStatus.className = "url-status is-success";
        }
        showUrlStatus("图片链接验证通过，可以插入", "success");
      } else {
        currentUrlImage = "";
        currentUrlImageValid = false;
        if (btnConfirmUrl) btnConfirmUrl.disabled = true;
        if (urlPreviewStatus) {
          urlPreviewStatus.textContent = "验证失败: " + result.error;
          urlPreviewStatus.className = "url-status is-error";
        }
        showUrlStatus("图片链接验证失败", "error");
      }
    };
    btnInsertUrl?.addEventListener("click", onInsertUrl);

    const onConfirmUrl = () => {
      if (!currentUrlImage || !currentUrlImageValid || !contentTextarea) return;
      insertMarkdownImage(currentUrlImage, "图床图片");
      addContentImageItem(currentUrlImage, "图床链接", "图床图片");

      // Reset URL panel
      if (imageUrlInput) imageUrlInput.value = "";
      if (urlPreview) urlPreview.classList.add("hidden");
      if (urlPreviewImg) urlPreviewImg.src = "";
      currentUrlImage = "";
      currentUrlImageValid = false;
      if (btnConfirmUrl) btnConfirmUrl.disabled = true;
      showUrlStatus("图片已插入正文", "success");
    };
    btnConfirmUrl?.addEventListener("click", onConfirmUrl);

    // ===== Tag System =====
    function parseHashTagInput(value: string) {
      const raw = (value || "").trim();
      if (!raw) return "";
      if (!raw.startsWith("#")) return null;
      return raw.replace(/^#+/, "").trim();
    }

    function renderTags() {
      if (!tagList) return;
      tagList.innerHTML = currentTags
        .map(
          (tag, idx) => `
        <span class="tag-chip">
          #${escapeHtml(tag)}
          <button type="button" class="tag-remove" data-idx="${idx}">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
          </button>
        </span>
      `,
        )
        .join("");
      if (tagsHidden) tagsHidden.value = currentTags.join(",");
      if (tagInput) tagInput.disabled = currentTags.length >= 5;
      if (tagInput)
        tagInput.placeholder =
          currentTags.length >= 5 ? "已达 5 个上限" : "输入 #标签 后按回车添加";
    }

    const onTagKeydown = (e: KeyboardEvent) => {
      if (!tagInput) return;
      if (e.key === "Enter") {
        e.preventDefault();
        const val = parseHashTagInput(tagInput.value);
        if (val === "") return;
        if (val === null) {
          showToast("请以 # 开始输入标签", "error");
          showStatus("请以 # 开始输入标签", "error");
          return;
        }
        if (currentTags.length >= 5) {
          showToast("最多 5 个标签", "error");
          showStatus("最多 5 个标签", "error");
          return;
        }
        if (currentTags.includes(val)) {
          showToast("标签已存在", "error");
          showStatus("标签已存在", "error");
          return;
        }
        currentTags.push(val);
        tagInput.value = "";
        renderTags();
      }
      if (e.key === "Backspace" && !tagInput.value && currentTags.length > 0) {
        currentTags.pop();
        renderTags();
      }
    };
    tagInput?.addEventListener("keydown", onTagKeydown);

    const onTagListClick = (e: MouseEvent) => {
      const btn = e.target instanceof Element ? e.target.closest(".tag-remove") : null;
      if (!btn) return;
      const idx = Number.parseInt((btn as HTMLElement).dataset.idx ?? "-1", 10);
      currentTags.splice(idx, 1);
      renderTags();
    };
    tagList?.addEventListener("click", onTagListClick);

    // ===== Title Character Count =====
    const titleInput = document.getElementById("a-title") as HTMLInputElement | null;
    const titleHint = document.getElementById("title-hint");
    const onTitleInput = () => {
      if (!titleInput) return;
      const len = titleInput.value.length;
      if (titleHint) titleHint.textContent = `${len} / 100 字符`;
      if (len < 5) {
        titleHint?.classList.add("is-error");
      } else {
        titleHint?.classList.remove("is-error");
      }
    };
    titleInput?.addEventListener("input", onTitleInput);

    // ===== AI Polish =====
    const polishOptions = document.getElementById("polish-options");
    const btnPolish = document.getElementById("btn-polish");
    const btnPolishRun = document.getElementById("btn-polish-run") as HTMLButtonElement | null;
    const btnPolishCancelEl = document.getElementById("btn-polish-cancel");
    const polishCustom = document.getElementById("polish-custom") as HTMLInputElement | null;
    const polishStatus = document.getElementById("polish-status");
    const polishDiff = document.getElementById("polish-diff");
    const polishDiffBody = document.getElementById("polish-diff-body");
    const btnApplyPolish = document.getElementById("btn-apply-polish");
    const btnDiscardPolish = document.getElementById("btn-discard-polish");

    let polishedContent = "";
    let currentPreset = "polite";

    const presetButtons = Array.from(document.querySelectorAll<HTMLElement>(".polish-preset"));
    const presetListeners: Array<() => void> = [];
    presetButtons.forEach((btn) => {
      const listener = () => {
        presetButtons.forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        currentPreset = btn.dataset.preset ?? "polite";
      };
      btn.addEventListener("click", listener);
      presetListeners.push(() => btn.removeEventListener("click", listener));
    });

    const onPolishClick = async () => {
      if (!contentTextarea?.value?.trim()) {
        showStatus("请先输入文章内容", "error");
        return;
      }
      if (!(await ensureLlmSettings())) {
        const go = await window.showConfirmDialog(
          "尚未配置大模型 API，无法使用 AI 润色功能。\n\n是否现在前往 API 管理页面进行配置？",
          { title: "提示", confirmText: "前往配置", cancelText: "稍后再说" },
        );
        if (go) {
          window.location.href = "/admin/api";
        }
        return;
      }
      if (polishOptions) polishOptions.classList.remove("hidden");
      if (polishDiff) polishDiff.classList.add("hidden");
      polishedContent = "";
    };
    btnPolish?.addEventListener("click", onPolishClick);

    const onPolishCancel = () => {
      if (polishOptions) polishOptions.classList.add("hidden");
      if (polishDiff) polishDiff.classList.add("hidden");
      polishedContent = "";
    };
    btnPolishCancelEl?.addEventListener("click", onPolishCancel);

    function showPolishStatus(text: string, type: string) {
      showElementStatus(polishStatus, text, type, { className: "cover-status", clearMs: 0 });
    }

    const onPolishRun = async () => {
      const content = contentTextarea?.value?.trim();
      if (!content) {
        showPolishStatus("没有可润色的内容", "error");
        return;
      }
      if (!(await ensureLlmSettings())) {
        showPolishStatus("LLM API 未配置", "error");
        return;
      }

      const customPrompt = polishCustom?.value?.trim();
      const systemPrompt = customPrompt || PRESET_PROMPTS[currentPreset] || PRESET_PROMPTS.polite;

      if (btnPolishRun) btnPolishRun.disabled = true;
      showPolishStatus("正在润色中，请稍候...", "info");

      try {
        polishedContent = await runAiPolish({
          content,
          systemPrompt,
          onSlow: () => showPolishStatus("API 响应较慢，请继续等待...", "info"),
        });

        showPolishStatus("润色完成，请预览对比", "success");
        // Show diff
        renderDiff(content, polishedContent);
        if (polishDiff) polishDiff.classList.remove("hidden");
      } catch (err) {
        showPolishStatus(
          "润色失败: " + (err instanceof Error ? err.message : String(err)),
          "error",
        );
      } finally {
        if (btnPolishRun) btnPolishRun.disabled = false;
      }
    };
    btnPolishRun?.addEventListener("click", onPolishRun);

    function renderDiff(original: string, polished: string) {
      if (!polishDiffBody) return;
      let html = '<div class="diff-content">';
      // Show full polished version with highlights
      html +=
        '<div class="diff-section"><div class="diff-section-label">润色后</div><pre class="diff-pre diff-new">' +
        escapeHtml(polished) +
        "</pre></div>";
      html +=
        '<div class="diff-section"><div class="diff-section-label">原始内容</div><pre class="diff-pre diff-old">' +
        escapeHtml(original) +
        "</pre></div>";
      html += "</div>";
      polishDiffBody.innerHTML = html;
    }

    const onApplyPolish = () => {
      if (polishedContent && contentTextarea) {
        contentTextarea.value = polishedContent;
        contentTextarea.dispatchEvent(new Event("input", { bubbles: true }));
        refreshMarkdownRendererFor(contentTextarea);
        showStatus("已应用润色结果", "success");
      }
      if (polishOptions) polishOptions.classList.add("hidden");
      if (polishDiff) polishDiff.classList.add("hidden");
      polishedContent = "";
    };
    btnApplyPolish?.addEventListener("click", onApplyPolish);

    const onDiscardPolish = () => {
      if (polishDiff) polishDiff.classList.add("hidden");
      polishedContent = "";
      showPolishStatus("已放弃润色结果", "info");
    };
    btnDiscardPolish?.addEventListener("click", onDiscardPolish);

    // ===== Markdown Toolbar =====
    function insertText(before: string, after = "") {
      if (!contentTextarea) return;
      const start = contentTextarea.selectionStart;
      const end = contentTextarea.selectionEnd;
      const text = contentTextarea.value;
      const selected = text.substring(start, end);
      const replacement = before + selected + after;
      contentTextarea.value = text.substring(0, start) + replacement + text.substring(end);
      contentTextarea.selectionStart = start + before.length;
      contentTextarea.selectionEnd = start + before.length + selected.length;
      contentTextarea.focus();
      refreshMarkdownRendererFor(contentTextarea);
    }

    const toolbarButtons = Array.from(
      document.querySelectorAll<HTMLElement>(".toolbar-btn[data-action]"),
    );
    const toolbarListeners: Array<() => void> = [];
    toolbarButtons.forEach((btn) => {
      const listener = () => {
        const action = btn.dataset.action;
        switch (action) {
          case "bold":
            insertText("**", "**");
            break;
          case "italic":
            insertText("*", "*");
            break;
          case "heading":
            insertText("\n## ");
            break;
          case "code":
            insertText("\n```\n", "\n```\n");
            break;
          case "link":
            insertText("[", "](url)");
            break;
          case "quote":
            insertText("\n> ");
            break;
          case "table":
            insertText("\n| Column A | Column B |\n| --- | --- |\n| Content | Content |\n");
            break;
          case "ul":
            insertText("\n- ");
            break;
          case "ol":
            insertText("\n1. ");
            break;
        }
      };
      btn.addEventListener("click", listener);
      toolbarListeners.push(() => btn.removeEventListener("click", listener));
    });

    // ===== Modal Controls =====
    function openModal(isEdit: boolean) {
      modalTitle.textContent = isEdit ? "编辑文章" : "添加文章";
      modal.classList.add("is-open");
      document.body.style.overflow = "hidden";
    }

    function closeModal() {
      modal.classList.remove("is-open");
      document.body.style.overflow = "";
      form.reset();
      refreshMarkdownRendererFor(contentTextarea);
      (document.getElementById("article-id") as HTMLInputElement).value = "";
      currentTags = [];
      renderTags();
      resetCoverUpload();
      if (contentImagesList) contentImagesList.innerHTML = "";
      if (titleHint) titleHint.textContent = "0 / 100 字符";
      if (titleHint) titleHint.classList.remove("is-error");
      // Reset URL panel
      if (imageUrlInput) imageUrlInput.value = "";
      if (urlPreview) urlPreview.classList.add("hidden");
      currentUrlImage = "";
      currentUrlImageValid = false;
      if (btnConfirmUrl) btnConfirmUrl.disabled = true;
      // Reset paste status
      if (pasteStatus) pasteStatus.textContent = "";
      if (pasteProgress) pasteProgress.classList.add("hidden");
    }

    const onAddClick = () => openModal(false);
    document.getElementById("btn-add")?.addEventListener("click", onAddClick);
    const onCloseClick = () => closeModal();
    document.getElementById("btn-close")?.addEventListener("click", onCloseClick);
    const onCancelClick = () => closeModal();
    document.getElementById("btn-cancel")?.addEventListener("click", onCancelClick);
    const onBackdropClick = () => closeModal();
    modal.querySelector(".modal-backdrop")?.addEventListener("click", onBackdropClick);

    const onInvalid = (e: Event) => {
      e.preventDefault();
      const field = e.target;
      if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return;
      if (handlingInvalid) return;
      handlingInvalid = true;
      setTimeout(() => {
        handlingInvalid = false;
      }, 0);
      showToast(getArticleValidationMessage(field), "error");
      focusInvalidField(field);
    };
    form?.addEventListener("invalid", onInvalid, true);

    const onListClick = async (e: MouseEvent) => {
      const btn = e.target instanceof Element ? e.target.closest("[data-action]") : null;
      if (!btn) return;
      const articles = getArticles();
      const card = btn.closest(".admin-list-card");
      const idx = Number.parseInt(card?.getAttribute("data-index") ?? "-1", 10);
      if (idx < 0 || idx >= articles.length) return;
      if ((btn as HTMLElement).dataset.action === "edit") {
        const a = articles[idx];
        (document.getElementById("article-id") as HTMLInputElement).value = String(idx);
        (document.getElementById("a-title") as HTMLInputElement).value = a.title || "";
        currentTags = Array.isArray(a.tags)
          ? a.tags.map((tag) => String(tag).trim().replace(/^#+/, "").trim()).filter(Boolean)
          : [];
        renderTags();
        if (contentTextarea) contentTextarea.value = a.content || "";
        refreshMarkdownRendererFor(contentTextarea);
        if (a.coverImage) {
          showCoverPreview(a.coverImage);
          if (coverImageData) coverImageData.value = a.coverImage;
        }
        if (titleHint) titleHint.textContent = `${(a.title || "").length} / 100 字符`;
        openModal(true);
      } else if ((btn as HTMLElement).dataset.action === "delete") {
        if (await window.showConfirmDialog("确定要删除这篇文章吗？")) {
          const next = articles.slice();
          next.splice(idx, 1);
          const synced = await saveArticles(next);
          if (synced) showStatus("文章已删除并同步", "success");
        }
      }
    };
    listEl.addEventListener("click", onListClick);

    // ===== Form Submit =====
    const onSubmit = async (e: Event) => {
      e.preventDefault();
      const articles = getArticles();
      const title = (document.getElementById("a-title") as HTMLInputElement)?.value?.trim() || "";
      const content = contentTextarea?.value?.trim() || "";
      const coverImage = coverImageData?.value || "";

      if (title.length < 5) {
        showToast(title ? "文章标题至少需要 5 个字符" : "请填写文章标题", "error");
        showStatus("标题至少需要 5 个字符", "error");
        focusInvalidField(document.getElementById("a-title"));
        return;
      }
      if (!content) {
        showToast("请输入文章内容", "error");
        showStatus("请输入文章内容", "error");
        focusInvalidField(contentTextarea);
        return;
      }
      if (currentTags.length === 0) {
        showToast("请至少添加一个标签", "error");
        showStatus("请至少添加一个标签", "error");
        focusInvalidField(tagInput);
        return;
      }

      const article = {
        id: Date.now().toString(36),
        title,
        content,
        description: content
          .replace(/!\[[^\]]*]\([^)]*\)/g, "")
          .replace(/[#>*_`-]/g, "")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 140),
        coverImage,
        tags: [...currentTags],
        date: new Date().toISOString(),
      };

      const editId = (document.getElementById("article-id") as HTMLInputElement)?.value;
      let successMessage = "文章已添加并同步";
      const next = articles.slice();
      if (editId !== undefined && editId !== "") {
        const editIdx = Number.parseInt(editId, 10);
        if (editIdx >= 0 && editIdx < next.length) {
          next[editIdx] = {
            ...next[editIdx],
            ...article,
            id: next[editIdx].id,
            date: next[editIdx].date || article.date,
            updatedAt: new Date().toISOString(),
          };
          successMessage = "文章已更新并同步";
        }
      } else {
        next.unshift(article);
      }

      const synced = await saveArticles(next);
      if (synced) {
        showToast(successMessage, "success");
        showStatus(successMessage, "success");
      }
      closeModal();
    };
    form?.addEventListener("submit", onSubmit);

    return () => {
      coverImageInput?.removeEventListener("change", onCoverChange);
      btnRemoveCover?.removeEventListener("click", onRemoveCover);
      rendererEl?.removeEventListener("paste", handleClipboardPaste);
      pasteArea?.removeEventListener("paste", handleClipboardPaste);
      pasteArea?.removeEventListener("click", () => {});
      contentImagesList?.removeEventListener("click", onContentImagesClick);
      btnInsertUrl?.removeEventListener("click", onInsertUrl);
      btnConfirmUrl?.removeEventListener("click", onConfirmUrl);
      tagInput?.removeEventListener("keydown", onTagKeydown);
      tagList?.removeEventListener("click", onTagListClick);
      titleInput?.removeEventListener("input", onTitleInput);
      btnPolish?.removeEventListener("click", onPolishClick);
      btnPolishCancelEl?.removeEventListener("click", onPolishCancel);
      btnPolishRun?.removeEventListener("click", onPolishRun);
      btnApplyPolish?.removeEventListener("click", onApplyPolish);
      btnDiscardPolish?.removeEventListener("click", onDiscardPolish);
      tabListeners.forEach((off) => off());
      presetListeners.forEach((off) => off());
      toolbarListeners.forEach((off) => off());
      document.getElementById("btn-add")?.removeEventListener("click", onAddClick);
      document.getElementById("btn-close")?.removeEventListener("click", onCloseClick);
      document.getElementById("btn-cancel")?.removeEventListener("click", onCancelClick);
      modal.querySelector(".modal-backdrop")?.removeEventListener("click", onBackdropClick);
      form?.removeEventListener("invalid", onInvalid, true);
      form?.removeEventListener("submit", onSubmit);
      listEl.removeEventListener("click", onListClick);
    };
  }, [queryClient]);

  // 数据到达 / 服务端归一化后重绘列表。
  useEffect(() => {
    const listEl = listRef.current;
    const articles = articlesRef.current;
    if (!listEl) return;
    if (countRef.current) countRef.current.textContent = `${articles.length} 篇文章`;
    if (articles.length === 0) {
      listEl.innerHTML = '<div class="empty-state">暂无文章，点击上方按钮添加。</div>';
      return;
    }
    listEl.innerHTML = articles
      .map((a, idx) => {
        const tags = Array.isArray(a.tags) ? a.tags : [];
        return `
      <div class="admin-list-card" data-index="${idx}">
        <div class="admin-list-card-main">
          <div class="admin-list-card-meta">
            <span class="admin-info-row">
              <span class="admin-field-label">发布时间</span>
              <time class="admin-list-card-date admin-field-value" datetime="${escapeHtml(a.date || "")}">${formatDate(a.date, "iso")}</time>
            </span>
            ${
              tags.length
                ? `<div class="admin-info-row">
              <span class="admin-field-label">标签</span>
              <span class="admin-tag-list">
                ${tags.map((t) => `<span class="admin-tag">${escapeHtml(t)}</span>`).join("")}
              </span>
            </div>`
                : ""
            }
          </div>
          <div class="admin-list-card-title admin-info-row">
            <span class="admin-field-label">标题</span>
            <span class="admin-field-value">${escapeHtml(a.title)}</span>
          </div>
          <div class="admin-list-card-desc admin-info-row">
            <span class="admin-field-label">摘要</span>
            <span class="admin-field-value">${escapeHtml(a.content?.substring(0, 120) || "").replace(/\n/g, " ")}...</span>
          </div>
        </div>
        <div class="admin-list-card-actions">
          <button type="button" class="btn-icon btn-edit" data-action="edit" title="编辑">
            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>
          </button>
          <button type="button" class="btn-icon btn-delete" data-action="delete" title="删除">
            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>
          </button>
        </div>
      </div>
    `;
      })
      .join("");
  }, [articlesQuery.data]);

  const articles = articlesQuery.data?.articles ?? [];

  return (
    <div>
      <div className="admin-page-header">
        <h1 className="admin-page-title">文章管理</h1>
        <p className="admin-page-desc">
          管理文章列表，支持 Markdown 编辑、可选封面上传和正文图片粘贴。
        </p>
      </div>

      {/* Toolbar */}
      <div className="toolbar">
        <button type="button" id="btn-add" className="btn-primary">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <line x1="12" y1="5" x2="12" y2="19" />
            <line x1="5" y1="12" x2="19" y2="12" />
          </svg>
          添加文章
        </button>
        <span id="status-msg" className="save-status"></span>
      </div>

      {/* Article List */}
      <section className="form-section">
        <div className="section-header">
          <h2 className="section-title">文章列表</h2>
          <span id="article-count" className="section-badge" ref={countRef}>
            {articles.length} 篇文章
          </span>
        </div>
        {/* 列表内容完全由 data-effect 渲染（innerHTML），React 不管理其子节点。 */}
        <div id="article-list" className="article-list" ref={listRef} />
      </section>

      {/* Add/Edit Modal */}
      <div id="article-modal" className="modal">
        <div className="modal-backdrop"></div>
        <div className="modal-panel modal-panel-large glass">
          <div className="modal-header">
            <h3 id="modal-title" className="modal-title">
              添加文章
            </h3>
            <button type="button" id="btn-close" className="btn-icon btn-close">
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
          <form id="article-form" className="admin-form">
            <input type="hidden" id="article-id" name="id" defaultValue="" />

            {/* Title */}
            <div className="field-group">
              <label htmlFor="a-title" className="field-label">
                文章标题 <span className="required">*</span>
              </label>
              <input
                id="a-title"
                name="title"
                type="text"
                className="field-input"
                placeholder="输入文章标题，5-100字符"
                required
                minLength={5}
                maxLength={100}
              />
              <span className="field-hint" id="title-hint">
                0 / 100 字符
              </span>
            </div>

            {/* Cover Image Upload */}
            <div className="field-group">
              <label className="field-label">
                封面图片 <span className="field-hint-inline">可选</span>
              </label>
              <div className="cover-upload-wrap">
                <input
                  type="file"
                  id="cover-image-input"
                  accept="image/jpeg,image/png,image/gif,image/webp,image/bmp,image/tiff"
                  className="cover-upload-input"
                />
                <div id="cover-preview-area" className="cover-preview-area">
                  <div className="cover-placeholder" id="cover-placeholder">
                    <img
                      src={ADMIN_IMAGE_PLACEHOLDER}
                      alt=""
                      loading="lazy"
                      className="admin-placeholder-art"
                    />
                    <span>点击选择封面图片</span>
                    <small>可不上传；前台将使用默认占位图</small>
                  </div>
                  <img id="cover-preview" className="cover-preview" alt="封面预览" />
                  <button
                    type="button"
                    id="btn-remove-cover"
                    className="btn-remove-cover glass"
                    data-kind="dark"
                    title="移除封面"
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="14"
                      height="14"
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
                {/* Upload Progress */}
                <div id="cover-progress" className="cover-progress hidden">
                  <div className="progress-bar">
                    <div className="progress-fill" id="cover-progress-fill"></div>
                  </div>
                  <span className="progress-text" id="cover-progress-text">
                    0%
                  </span>
                </div>
                {/* Upload Status */}
                <div id="cover-status" className="cover-status"></div>
              </div>
              <input type="hidden" id="cover-image-data" name="coverImage" defaultValue="" />
            </div>

            {/* Tags */}
            <div className="field-group">
              <label className="field-label">
                标签 <span className="required">*</span>{" "}
                <span className="field-hint-inline">最多 5 个，输入 # 后回车添加</span>
              </label>
              <div className="tag-input-wrap">
                <div id="tag-list" className="tag-list"></div>
                <input
                  id="tag-input"
                  type="text"
                  className="tag-input"
                  placeholder="输入 #标签 后按回车添加"
                />
              </div>
              <input type="hidden" id="a-tags" name="tags" defaultValue="" />
            </div>

            {/* Markdown Editor */}
            <div className="field-group">
              <div className="editor-toolbar">
                <label className="field-label">
                  文章内容 <span className="required">*</span>
                </label>
                <div className="editor-actions">
                  <button type="button" className="toolbar-btn" data-action="bold" title="粗体">
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                    >
                      <path d="M6 4h8a4 4 0 0 1 4 4 4 4 0 0 1-4 4H6z" />
                      <path d="M6 12h9a4 4 0 0 1 4 4 4 4 0 0 1-4 4H6z" />
                    </svg>
                  </button>
                  <button type="button" className="toolbar-btn" data-action="italic" title="斜体">
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                    >
                      <line x1="19" y1="4" x2="10" y2="4" />
                      <line x1="14" y1="20" x2="5" y2="20" />
                      <line x1="15" y1="4" x2="9" y2="20" />
                    </svg>
                  </button>
                  <button type="button" className="toolbar-btn" data-action="heading" title="标题">
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                    >
                      <path d="M6 12h12" />
                      <path d="M6 20V4" />
                      <path d="M18 20V4" />
                    </svg>
                  </button>
                  <button type="button" className="toolbar-btn" data-action="code" title="代码块">
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                    >
                      <polyline points="16 18 22 12 16 6" />
                      <polyline points="8 6 2 12 8 18" />
                    </svg>
                  </button>
                  <button type="button" className="toolbar-btn" data-action="link" title="链接">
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
                  </button>
                  <button type="button" className="toolbar-btn" data-action="quote" title="引用">
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                    >
                      <path d="M3 21c3 0 7-1 7-8V5c0-1.25-.756-2.017-2-2H4c-1.25 0-2 .75-2 1.972V11c0 1.25.75 2 2 2 1 0 1 0 1 1v1c0 1-1 2-2 2s-1 .008-1 1.031V21" />
                      <path d="M15 21c3 0 7-1 7-8V5c0-1.25-.757-2.017-2-2h-4c-1.25 0-2 .75-2 1.972V11c0 1.25.75 2 2 2 1 0 1 0 1 1v1c0 1-1 2-2 2s-1 .008-1 1.031V21" />
                    </svg>
                  </button>
                  <button type="button" className="toolbar-btn" data-action="table" title="表格">
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                    >
                      <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
                      <line x1="3" x2="21" y1="9" y2="9" />
                      <line x1="3" x2="21" y1="15" y2="15" />
                      <line x1="12" x2="12" y1="3" y2="21" />
                    </svg>
                  </button>
                  <button type="button" className="toolbar-btn" data-action="ul" title="无序列表">
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                    >
                      <line x1="8" x2="21" y1="6" y2="6" />
                      <line x1="8" x2="21" y1="12" y2="12" />
                      <line x1="8" x2="21" y1="18" y2="18" />
                      <line x1="3" x2="3.01" y1="6" y2="6" />
                      <line x1="3" x2="3.01" y1="12" y2="12" />
                      <line x1="3" x2="3.01" y1="18" y2="18" />
                    </svg>
                  </button>
                  <button type="button" className="toolbar-btn" data-action="ol" title="有序列表">
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                    >
                      <line x1="10" x2="21" y1="6" y2="6" />
                      <line x1="10" x2="21" y1="12" y2="12" />
                      <line x1="10" x2="21" y1="18" y2="18" />
                      <path d="M4 6h1v4" />
                      <path d="M4 10h2" />
                      <path d="M6 18H4c0-1 2-2 2-3s-1-1.5-2-1" />
                    </svg>
                  </button>
                  <span className="toolbar-divider"></span>
                  <button
                    type="button"
                    className="toolbar-btn toolbar-btn-polish"
                    id="btn-polish"
                    title="AI 润色"
                  >
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z" />
                    </svg>
                  </button>
                </div>
              </div>
              <div className="markdown-renderer" data-markdown-renderer>
                <div className="markdown-renderer-pane is-active" data-markdown-edit-pane>
                  <div className="editor-wrap">
                    <textarea
                      id="a-content"
                      name="content"
                      className="field-input field-textarea editor-textarea"
                      rows={16}
                      placeholder={
                        "在此输入 Markdown 格式的文章内容...\n\n支持直接粘贴图片，图片会自动上传并插入到正文中。"
                      }
                      required
                      data-markdown-source
                    ></textarea>
                  </div>
                </div>
              </div>

              {/* Polish Options (inline) */}
              <div className="polish-options hidden" id="polish-options">
                <div className="polish-options-bar">
                  <label className="field-label" style={{ marginBottom: 0 }}>
                    AI 润色
                  </label>
                  <div className="polish-presets">
                    <button type="button" className="polish-preset active" data-preset="polite">
                      润色修饰
                    </button>
                    <button type="button" className="polish-preset" data-preset="concise">
                      精简紧凑
                    </button>
                    <button type="button" className="polish-preset" data-preset="expand">
                      扩写丰富
                    </button>
                    <button type="button" className="polish-preset" data-preset="translate">
                      翻译为英文
                    </button>
                  </div>
                  <div className="polish-actions">
                    <button type="button" id="btn-polish-run" className="btn-primary btn-small">
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        width="14"
                        height="14"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z" />
                      </svg>
                      执行润色
                    </button>
                    <button
                      type="button"
                      id="btn-polish-cancel"
                      className="btn-secondary btn-small"
                    >
                      取消
                    </button>
                  </div>
                </div>
                <div className="polish-custom-prompt">
                  <input
                    id="polish-custom"
                    type="text"
                    className="field-input"
                    placeholder="自定义润色指令，如：用更学术的语气改写（可选）"
                  />
                </div>
                <div id="polish-status" className="cover-status"></div>
                {/* Diff Preview */}
                <div className="polish-diff hidden" id="polish-diff">
                  <div className="diff-header">
                    <span className="diff-label">润色结果预览</span>
                    <div className="diff-actions">
                      <button type="button" id="btn-apply-polish" className="btn-primary btn-small">
                        应用
                      </button>
                      <button
                        type="button"
                        id="btn-discard-polish"
                        className="btn-secondary btn-small"
                      >
                        放弃
                      </button>
                    </div>
                  </div>
                  <div className="diff-body" id="polish-diff-body"></div>
                </div>
              </div>
            </div>

            {/* Content Image Insert Module */}
            <div className="field-group">
              <label className="field-label">插入正文图片</label>
              <div className="content-image-module">
                {/* Tabs */}
                <div className="content-image-tabs">
                  <button type="button" className="content-image-tab active" data-tab="paste">
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                    >
                      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
                      <rect x="8" y="2" width="8" height="4" rx="1" ry="1" />
                    </svg>
                    粘贴上传
                  </button>
                  <button type="button" className="content-image-tab" data-tab="url">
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

                {/* Paste Upload Panel */}
                <div id="tab-panel-paste" className="content-image-panel">
                  <div
                    className="paste-area"
                    id="paste-area"
                    tabIndex={0}
                    role="button"
                    aria-label="粘贴图片上传区域"
                  >
                    <img
                      src={ADMIN_IMAGE_PLACEHOLDER}
                      alt=""
                      loading="lazy"
                      className="admin-placeholder-art admin-placeholder-art-small"
                    />
                    <span>复制图片后在正文编辑器或此区域按 Ctrl+V</span>
                    <small>剪贴板图片会通过正文图片接口上传并自动插入 Markdown</small>
                  </div>
                  {/* Paste Progress */}
                  <div id="paste-progress" className="cover-progress hidden">
                    <div className="progress-bar">
                      <div className="progress-fill" id="paste-progress-fill"></div>
                    </div>
                    <span className="progress-text" id="paste-progress-text">
                      0%
                    </span>
                  </div>
                  {/* Paste Status */}
                  <div id="paste-status" className="cover-status"></div>
                </div>

                {/* URL Panel */}
                <div id="tab-panel-url" className="content-image-panel hidden">
                  <div className="url-input-group">
                    <input
                      type="url"
                      id="image-url-input"
                      className="field-input"
                      placeholder="输入图片 URL，如 https://example.com/image.jpg"
                    />
                    <button type="button" id="btn-insert-url" className="btn-primary">
                      插入
                    </button>
                  </div>
                  <div id="url-preview" className="url-preview hidden">
                    <img id="url-preview-img" src="" alt="预览" />
                    <div className="url-preview-info">
                      <span id="url-preview-status" className="url-status">
                        验证中...
                      </span>
                      <button
                        type="button"
                        id="btn-confirm-url"
                        className="btn-primary btn-small"
                        disabled
                      >
                        确认插入
                      </button>
                    </div>
                  </div>
                  <div id="url-status" className="cover-status"></div>
                </div>
              </div>
              {/* Inserted Content Images List */}
              <div id="content-images-list" className="content-images-list"></div>
            </div>

            <div className="form-actions">
              <button type="submit" className="btn-primary">
                保存文章
              </button>
              <button type="button" id="btn-cancel" className="btn-secondary">
                取消
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
