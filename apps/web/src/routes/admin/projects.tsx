import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { readContentProjects } from "@blog/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { ADMIN_IMAGE_PLACEHOLDER } from "@blog/core/placeholder-images";
import {
  initMarkdownRenderers,
  refreshMarkdownRendererFor,
} from "../../scripts/admin-markdown-renderer";
import {
  PROJECT_POLISH_PROMPTS,
  ensureLlmSettings,
  runAiPolish,
} from "../../scripts/admin-ai-polish";
import { requestLlmChat } from "../../scripts/admin-llm";
import { uploadImageWithProgress } from "../../scripts/admin-upload";
import { showElementStatus } from "../../scripts/admin-status";
import { showToast } from "../../scripts/admin-toast";
import { escapeHtml, formatDate, type AdminProject } from "../../lib/admin-content";
import { buildHead } from "../../lib/seo";
import "../../styles/pages/admin-projects.css";

export const Route = createFileRoute("/admin/projects")({
  head: () => buildHead({ title: "子衿的个人博客后台", description: "项目管理" }),
  loader: () => getAdminProjects(),
  component: AdminProjectsPage,
});

type ProjectsResponse = { ok: boolean; projects?: AdminProject[]; message?: string };

const getAdminProjects = createServerFn({ method: "GET" }).handler(async () => {
  const projects = await readContentProjects().catch(() => []);
  return {
    projects: projects.map((p) => ({
      id: p.id,
      title: p.title,
      category: p.category,
      tech: p.tech,
      url: p.url,
      description: p.description,
      coverImage: p.coverImage,
      imageData: p.imageData,
      date: p.date.toISOString(),
      updatedAt: p.updatedAt?.toISOString(),
    })),
  };
});

function renderListHtml(projects: AdminProject[]): string {
  if (projects.length === 0) {
    return '<div class="empty-state">暂无项目，点击上方按钮添加。</div>';
  }
  return projects
    .map((p, idx) => {
      const allTags = [
        ...(p.tech || "")
          .split(/[,，]/)
          .map((t) => t.trim())
          .filter(Boolean),
        ...(p.category ? [p.category] : []),
      ];
      return `
    <div class="admin-list-card" data-index="${idx}">
      <div class="admin-list-card-main">
        <div class="admin-list-card-meta">
          <span class="admin-info-row">
            <span class="admin-field-label">创建时间</span>
            <time class="admin-list-card-date admin-field-value" datetime="${escapeHtml(p.date || "")}">${p.date ? formatDate(p.date, "iso") : "-"}</time>
          </span>
          ${
            allTags.length
              ? `<div class="admin-info-row">
            <span class="admin-field-label">标签</span>
            <span class="admin-tag-list">
              ${allTags.map((t) => `<span class="admin-tag">${escapeHtml(t)}</span>`).join("")}
            </span>
          </div>`
              : ""
          }
        </div>
        <div class="admin-list-card-title admin-info-row">
          <span class="admin-field-label">项目名称</span>
          <span class="admin-field-value">${escapeHtml(p.title)}</span>
        </div>
        <div class="admin-list-card-desc admin-info-row">
          <span class="admin-field-label">简介</span>
          <span class="admin-field-value">${escapeHtml(p.description?.substring(0, 120) || "")}...</span>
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
}

function AdminProjectsPage() {
  const queryClient = useQueryClient();

  const projectsQuery = useQuery({
    queryKey: ["admin-projects"],
    queryFn: async (): Promise<{ projects: AdminProject[] }> => {
      const response = await fetch("/api/projects", { cache: "no-store" });
      const data = (await response.json()) as ProjectsResponse;
      return { projects: Array.isArray(data.projects) ? data.projects : [] };
    },
    initialData: Route.useLoaderData() as { projects: AdminProject[] },
    staleTime: 0,
  });

  const projectsRef = useRef<AdminProject[]>([]);

  useEffect(() => {
    projectsRef.current = projectsQuery.data?.projects ?? [];
  }, [projectsQuery.data]);

  const listRef = useRef<HTMLDivElement | null>(null);
  const countRef = useRef<HTMLSpanElement | null>(null);

  // 数据到达 / 服务端归一化后重绘列表（唯一的列表渲染出口）。
  useEffect(() => {
    const listEl = listRef.current;
    if (!listEl) return;
    const projects = projectsRef.current;
    if (countRef.current) countRef.current.textContent = `${projects.length} 个项目`;
    listEl.innerHTML = renderListHtml(projects);
  }, [projectsQuery.data]);

  useEffect(() => {
    const listEl = listRef.current;
    if (!listEl) return;

    // Elements
    const modal = document.getElementById("project-modal")!;
    const modalTitle = document.getElementById("modal-title") as HTMLElement;
    const form = document.getElementById("project-form") as HTMLFormElement;
    const statusMsg = document.getElementById("status-msg");
    let handlingInvalid = false;

    // Image upload elements
    const imageInput = document.getElementById("p-image") as HTMLInputElement | null;
    const imagePreviewArea = document.getElementById("image-preview-area") as HTMLElement | null;
    const imagePreview = document.getElementById("image-preview") as HTMLImageElement | null;
    const imageDataInput = document.getElementById("p-image-data") as HTMLInputElement | null;
    const btnRemoveImage = document.getElementById("btn-remove-image") as HTMLElement | null;
    const coverProgress = document.getElementById("cover-progress");
    const coverProgressFill = document.getElementById("cover-progress-fill") as HTMLElement | null;
    const coverProgressText = document.getElementById("cover-progress-text");
    const projectTagInput = document.getElementById("project-tag-input") as HTMLInputElement | null;
    const projectTagList = document.getElementById("project-tag-list");
    const projectTagsHidden = document.getElementById("p-tech") as HTMLInputElement | null;
    const projectDescInput = document.getElementById("p-desc") as HTMLTextAreaElement | null;
    initMarkdownRenderers();

    const PROJECT_TAG_LIMIT = 8;
    let currentProjectTags: string[] = [];
    let currentPolishPreset = "polite";
    let polishedProjectDescription = "";

    function getProjects(): AdminProject[] {
      return projectsRef.current;
    }

    async function saveProjects(next: AdminProject[]): Promise<boolean> {
      try {
        const response = await fetch("/api/projects", {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ projects: next }),
        });
        const result = (await response.json().catch(() => ({}))) as ProjectsResponse;
        if (!response.ok || !result.ok) {
          throw new Error(result.message || "云端同步失败");
        }
        if (Array.isArray(result.projects)) {
          projectsRef.current = result.projects;
          queryClient.setQueryData(["admin-projects"], { projects: result.projects });
        }
        await queryClient.invalidateQueries({ queryKey: ["admin-projects"] });
        return true;
      } catch (err) {
        const message = err instanceof Error ? err.message : "云端同步失败";
        showToast(`云端同步失败：${message}`, "error");
        showStatus(`云端同步失败：${message}`, "error");
        return false;
      }
    }

    function showStatus(text: string, type: string) {
      showElementStatus(statusMsg, text, type);
    }

    // ===== Markdown Toolbar =====
    function insertText(before: string, after = "") {
      if (!projectDescInput) return;
      const start = projectDescInput.selectionStart;
      const end = projectDescInput.selectionEnd;
      const text = projectDescInput.value;
      const selected = text.substring(start, end);
      const replacement = before + selected + after;
      projectDescInput.value = text.substring(0, start) + replacement + text.substring(end);
      projectDescInput.selectionStart = start + before.length;
      projectDescInput.selectionEnd = start + before.length + selected.length;
      projectDescInput.focus();
      refreshMarkdownRendererFor(projectDescInput);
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

    // ===== Project Tags =====
    function splitProjectTags(value: string | undefined) {
      return (value || "")
        .split(/[,，]/)
        .map((item) => item.trim().replace(/^#+/, "").trim())
        .filter(Boolean);
    }

    function parseHashTagInput(value: string) {
      const raw = (value || "").trim();
      if (!raw) return "";
      if (!raw.startsWith("#")) return null;
      return raw.replace(/^#+/, "").trim();
    }

    function renderProjectTags() {
      if (!projectTagList) return;
      projectTagList.innerHTML = currentProjectTags
        .map(
          (tag, idx) => `
        <span class="tag-chip">
          #${escapeHtml(tag)}
          <button type="button" class="tag-remove" data-idx="${idx}" aria-label="移除 ${escapeHtml(tag)}">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
          </button>
        </span>
      `,
        )
        .join("");
      if (projectTagsHidden) projectTagsHidden.value = currentProjectTags.join(",");
      if (projectTagInput)
        projectTagInput.disabled = currentProjectTags.length >= PROJECT_TAG_LIMIT;
      if (projectTagInput) {
        projectTagInput.placeholder =
          currentProjectTags.length >= PROJECT_TAG_LIMIT
            ? `已达 ${PROJECT_TAG_LIMIT} 个上限`
            : "输入 #Astro 后按回车添加";
      }
    }

    function addProjectTagFromInput() {
      if (!projectTagInput) return;
      const tag = parseHashTagInput(projectTagInput.value);
      if (tag === "") return;
      if (tag === null) {
        showToast("请以 # 开始输入标签", "error");
        showStatus("请以 # 开始输入标签", "error");
        return;
      }
      if (currentProjectTags.length >= PROJECT_TAG_LIMIT) {
        showToast(`最多 ${PROJECT_TAG_LIMIT} 个标签`, "error");
        showStatus(`最多 ${PROJECT_TAG_LIMIT} 个标签`, "error");
        return;
      }
      if (currentProjectTags.includes(tag)) {
        showToast("标签已存在", "error");
        showStatus("标签已存在", "error");
        return;
      }
      currentProjectTags.push(tag);
      projectTagInput.value = "";
      renderProjectTags();
    }

    const onTagKeydown = (e: KeyboardEvent) => {
      if (!projectTagInput) return;
      if (e.key === "Enter") {
        e.preventDefault();
        addProjectTagFromInput();
      }
      if (e.key === "Backspace" && !projectTagInput.value && currentProjectTags.length > 0) {
        currentProjectTags.pop();
        renderProjectTags();
      }
    };
    projectTagInput?.addEventListener("keydown", onTagKeydown);

    const onTagListClick = (e: MouseEvent) => {
      const btn = e.target instanceof Element ? e.target.closest(".tag-remove") : null;
      if (!btn) return;
      const idx = Number.parseInt((btn as HTMLElement).dataset.idx ?? "-1", 10);
      currentProjectTags.splice(idx, 1);
      renderProjectTags();
    };
    projectTagList?.addEventListener("click", onTagListClick);

    // ===== Project Polish =====
    const btnPolishProject = document.getElementById("btn-polish-project");
    const projectPolishOptions = document.getElementById("project-polish-options");
    const btnProjectPolishRun = document.getElementById(
      "btn-project-polish-run",
    ) as HTMLButtonElement | null;
    const btnProjectPolishCancel = document.getElementById("btn-project-polish-cancel");
    const projectPolishCustom = document.getElementById(
      "project-polish-custom",
    ) as HTMLInputElement | null;
    const projectPolishStatus = document.getElementById("project-polish-status");
    const projectPolishDiff = document.getElementById("project-polish-diff");
    const projectPolishDiffBody = document.getElementById("project-polish-diff-body");
    const btnProjectPolishApply = document.getElementById("btn-project-polish-apply");
    const btnProjectPolishDiscard = document.getElementById("btn-project-polish-discard");

    function showProjectPolishStatus(text: string, type: string) {
      showElementStatus(projectPolishStatus, text, type, {
        className: "polish-status",
        clearMs: 0,
      });
    }

    function renderProjectPolishDiff(original: string, polished: string) {
      if (!projectPolishDiffBody) return;
      projectPolishDiffBody.innerHTML = `
        <div class="diff-content">
          <div class="diff-section">
            <div class="diff-section-label">润色后</div>
            <pre class="diff-pre diff-new">${escapeHtml(polished)}</pre>
          </div>
          <div class="diff-section">
            <div class="diff-section-label">原始内容</div>
            <pre class="diff-pre diff-old">${escapeHtml(original)}</pre>
          </div>
        </div>
      `;
    }

    function getProjectValidationMessage(
      field: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement,
    ) {
      const fieldName = (
        {
          "p-title": "请填写项目名称",
          "p-category": "请选择项目分类",
          "p-tech": "请填写技术栈",
          "p-url": "请输入有效的项目地址",
          "p-desc": "请填写项目介绍",
        } as Record<string, string>
      )[field.id];
      if (field.validity?.typeMismatch && field.id === "p-url") return "请输入有效的项目地址";
      return fieldName || field.validationMessage || "请检查表单内容";
    }

    function focusInvalidField(field: HTMLElement | null) {
      if (!field) return;
      const wrapper = field.closest(".field-group") || field;
      wrapper.scrollIntoView({ behavior: "smooth", block: "center" });
      setTimeout(() => field.focus({ preventScroll: true }), 120);
    }

    // ===== Modal controls =====
    function openModal(isEdit: boolean) {
      modalTitle.textContent = isEdit ? "编辑项目" : "添加项目";
      modal.classList.add("is-open");
      document.body.style.overflow = "hidden";
    }
    function closeModal() {
      modal.classList.remove("is-open");
      document.body.style.overflow = "";
      form.reset();
      refreshMarkdownRendererFor(projectDescInput);
      (document.getElementById("project-id") as HTMLInputElement).value = "";
      const githubInput = document.getElementById("p-github") as HTMLInputElement | null;
      if (githubInput) githubInput.value = "";
      currentProjectTags = [];
      renderProjectTags();
      resetImagePreview();
      polishedProjectDescription = "";
      if (projectPolishOptions) projectPolishOptions.classList.add("hidden");
      if (projectPolishDiff) projectPolishDiff.classList.add("hidden");
      showProjectPolishStatus("", "info");
    }

    // ===== Image upload handlers =====
    function resetImagePreview() {
      if (imagePreview) imagePreview.src = "";
      if (imagePreview) imagePreview.style.display = "none";
      if (btnRemoveImage) btnRemoveImage.style.display = "none";
      if (imageDataInput) imageDataInput.value = "";
      const placeholder = imagePreviewArea?.querySelector(
        ".image-upload-placeholder",
      ) as HTMLElement | null;
      if (placeholder) placeholder.style.display = "flex";
    }

    function setCoverProgress(percent: number) {
      if (coverProgressFill) coverProgressFill.style.width = `${percent}%`;
      if (coverProgressText) coverProgressText.textContent = `${percent}%`;
    }

    function showImagePreview(dataUrl: string) {
      if (!imagePreview || !btnRemoveImage) return;
      imagePreview.src = dataUrl;
      imagePreview.style.display = "block";
      btnRemoveImage.style.display = "flex";
      const placeholder = imagePreviewArea?.querySelector(
        ".image-upload-placeholder",
      ) as HTMLElement | null;
      if (placeholder) placeholder.style.display = "none";
    }

    async function processProjectImage(file: File) {
      if (!file.type.startsWith("image/")) {
        showStatus("请上传图片文件", "error");
        return;
      }
      if (coverProgress) coverProgress.classList.remove("hidden");
      setCoverProgress(0);
      showStatus("正在上传封面...", "info");
      try {
        const image = await uploadImageWithProgress("/api/upload/cover", file, setCoverProgress);
        setCoverProgress(100);
        showImagePreview(image.url);
        if (imageDataInput) imageDataInput.value = image.url;
        showStatus("封面上传成功", "success");
        setTimeout(() => {
          if (coverProgress) coverProgress.classList.add("hidden");
        }, 500);
      } catch (err) {
        showStatus(err instanceof Error ? err.message : "封面上传失败", "error");
        if (coverProgress) coverProgress.classList.add("hidden");
      }
    }

    const onImageChange = async (e: Event) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      await processProjectImage(file);
      if (imageInput) imageInput.value = "";
    };
    imageInput?.addEventListener("change", onImageChange);

    // Drag & drop
    const onDragover = (e: DragEvent) => {
      e.preventDefault();
      imagePreviewArea?.classList.add("is-dragover");
    };
    const onDragleave = () => imagePreviewArea?.classList.remove("is-dragover");
    const onDrop = async (e: DragEvent) => {
      e.preventDefault();
      imagePreviewArea?.classList.remove("is-dragover");
      const file = e.dataTransfer?.files?.[0];
      if (!file) return;
      await processProjectImage(file);
    };
    imagePreviewArea?.addEventListener("dragover", onDragover);
    imagePreviewArea?.addEventListener("dragleave", onDragleave);
    imagePreviewArea?.addEventListener("drop", onDrop);

    const onRemoveImage = () => {
      resetImagePreview();
      if (imageInput) imageInput.value = "";
    };
    btnRemoveImage?.addEventListener("click", onRemoveImage);

    // ===== Polish listeners =====
    const presetButtons = Array.from(
      document.querySelectorAll<HTMLElement>("#project-polish-options .polish-preset"),
    );
    const presetListeners: Array<() => void> = [];
    presetButtons.forEach((btn) => {
      const listener = () => {
        presetButtons.forEach((item) => item.classList.remove("active"));
        btn.classList.add("active");
        currentPolishPreset = btn.dataset.preset || "polite";
      };
      btn.addEventListener("click", listener);
      presetListeners.push(() => btn.removeEventListener("click", listener));
    });

    const onPolishProject = async () => {
      if (!projectDescInput?.value?.trim()) {
        showToast("请先填写项目介绍", "error");
        showStatus("请先填写项目介绍", "error");
        focusInvalidField(projectDescInput);
        return;
      }
      if (!(await ensureLlmSettings())) {
        showToast("请先在 API 管理中配置 LLM API", "error");
        showStatus("请先在 API 管理中配置 LLM API", "error");
        return;
      }
      polishedProjectDescription = "";
      if (projectPolishOptions) projectPolishOptions.classList.remove("hidden");
      if (projectPolishDiff) projectPolishDiff.classList.remove("hidden");
      showProjectPolishStatus("", "info");
    };
    btnPolishProject?.addEventListener("click", onPolishProject);

    const onPolishCancel = () => {
      if (projectPolishOptions) projectPolishOptions.classList.add("hidden");
      if (projectPolishDiff) projectPolishDiff.classList.add("hidden");
      polishedProjectDescription = "";
    };
    btnProjectPolishCancel?.addEventListener("click", onPolishCancel);

    const onPolishRun = async () => {
      const content = projectDescInput?.value?.trim();
      if (!content) {
        showProjectPolishStatus("没有可润色的内容", "error");
        return;
      }

      const customPrompt = projectPolishCustom?.value?.trim();
      const systemPrompt =
        customPrompt ||
        PROJECT_POLISH_PROMPTS[currentPolishPreset] ||
        PROJECT_POLISH_PROMPTS.polite;

      if (btnProjectPolishRun) btnProjectPolishRun.disabled = true;
      showProjectPolishStatus("正在润色中，请稍候...", "info");

      try {
        polishedProjectDescription = await runAiPolish({
          content,
          systemPrompt,
          onSlow: () => showProjectPolishStatus("API 响应较慢，请继续等待...", "info"),
        });
        renderProjectPolishDiff(content, polishedProjectDescription);
        if (projectPolishDiff) projectPolishDiff.classList.remove("hidden");
        showProjectPolishStatus("润色完成，请预览对比", "success");
      } catch (err) {
        showProjectPolishStatus(
          "润色失败: " + (err instanceof Error ? err.message : String(err)),
          "error",
        );
      } finally {
        if (btnProjectPolishRun) btnProjectPolishRun.disabled = false;
      }
    };
    btnProjectPolishRun?.addEventListener("click", onPolishRun);

    const onPolishApply = () => {
      if (polishedProjectDescription && projectDescInput) {
        projectDescInput.value = polishedProjectDescription;
        projectDescInput.dispatchEvent(new Event("input", { bubbles: true }));
        refreshMarkdownRendererFor(projectDescInput);
        showToast("已应用润色结果", "success");
        showStatus("已应用润色结果", "success");
      }
      if (projectPolishOptions) projectPolishOptions.classList.add("hidden");
      if (projectPolishDiff) projectPolishDiff.classList.add("hidden");
      polishedProjectDescription = "";
    };
    btnProjectPolishApply?.addEventListener("click", onPolishApply);

    const onPolishDiscard = () => {
      if (projectPolishDiff) projectPolishDiff.classList.add("hidden");
      polishedProjectDescription = "";
      showProjectPolishStatus("已放弃润色结果", "info");
    };
    btnProjectPolishDiscard?.addEventListener("click", onPolishDiscard);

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
      if (
        !(
          field instanceof HTMLInputElement ||
          field instanceof HTMLSelectElement ||
          field instanceof HTMLTextAreaElement
        )
      )
        return;
      if (handlingInvalid) return;
      handlingInvalid = true;
      setTimeout(() => {
        handlingInvalid = false;
      }, 0);
      showToast(getProjectValidationMessage(field), "error");
      focusInvalidField(field);
    };
    form?.addEventListener("invalid", onInvalid, true);

    // ===== Edit / Delete handlers (delegation) =====
    const onListClick = async (e: MouseEvent) => {
      const btn = e.target instanceof Element ? e.target.closest("[data-action]") : null;
      if (!btn) return;
      const projects = getProjects();
      const card = btn.closest(".admin-list-card");
      const idx = Number.parseInt(card?.getAttribute("data-index") ?? "-1", 10);
      if (idx < 0 || idx >= projects.length) return;

      if ((btn as HTMLElement).dataset.action === "delete") {
        if (await window.showConfirmDialog(`确定要删除项目 "${projects[idx].title}" 吗？`)) {
          const next = projects.slice();
          next.splice(idx, 1);
          await saveProjects(next);
          showStatus("已删除", "success");
        }
        return;
      }

      if ((btn as HTMLElement).dataset.action === "edit") {
        const p = projects[idx];
        (document.getElementById("project-id") as HTMLInputElement).value = String(idx);
        (document.getElementById("p-title") as HTMLInputElement).value = p.title || "";
        (document.getElementById("p-category") as HTMLSelectElement).value = p.category || "";
        currentProjectTags = splitProjectTags(p.tech);
        renderProjectTags();
        (document.getElementById("p-url") as HTMLInputElement).value = p.url || "";
        if (projectDescInput) projectDescInput.value = p.description || "";
        refreshMarkdownRendererFor(projectDescInput);
        if (p.imageData) {
          showImagePreview(p.imageData);
          if (imageDataInput) imageDataInput.value = p.imageData;
        } else {
          resetImagePreview();
        }
        openModal(true);
      }
    };
    listEl.addEventListener("click", onListClick);

    // ===== Form submit =====
    const onSubmit = async (e: Event) => {
      e.preventDefault();
      const projects = getProjects();
      const fd = new FormData(form);
      const idxRaw = (fd.get("id") || "").toString().trim();
      const payload = {
        title: (fd.get("title") || "").toString().trim(),
        category: (fd.get("category") || "").toString().trim(),
        tech: (fd.get("tech") || "").toString().trim(),
        url: (fd.get("url") || "").toString().trim(),
        description: (fd.get("description") || "").toString().trim(),
        imageData: (fd.get("imageData") || "").toString(),
      };

      if (!payload.title || !payload.category || !payload.description) {
        showToast("请填写所有必填项", "error");
        showStatus("请填写所有必填项", "error");
        return;
      }
      if (!payload.tech) {
        showToast("请用 # 添加至少一个技术标签", "error");
        showStatus("请用 # 添加至少一个技术标签", "error");
        focusInvalidField(projectTagInput);
        return;
      }

      const now = new Date().toISOString();
      const next = projects.slice();

      if (idxRaw !== "") {
        const idx = Number.parseInt(idxRaw, 10);
        const existing = next[idx] || {};
        next[idx] = {
          ...existing,
          ...payload,
          id: existing.id || Date.now().toString(36),
          date: existing.date || now,
          updatedAt: now,
        };
        showToast("项目已保存", "success");
        showStatus("已保存修改", "success");
      } else {
        next.push({
          ...payload,
          id: Date.now().toString(36),
          date: now,
          updatedAt: now,
        });
        showToast("项目已添加", "success");
        showStatus("已添加项目", "success");
      }

      await saveProjects(next);
      closeModal();
    };
    form?.addEventListener("submit", onSubmit);

    // ===== GitHub auto-fill =====
    function parseGithubUrl(url: string) {
      try {
        const u = new URL(url);
        if (u.hostname !== "github.com") return null;
        const parts = u.pathname.split("/").filter(Boolean);
        if (parts.length < 2) return null;
        return { owner: parts[0], repo: parts[1] };
      } catch {
        return null;
      }
    }

    async function fetchGithubRepo(owner: string, repo: string) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      try {
        const res = await fetch(
          `/api/github-repo?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(repo)}`,
          {
            signal: controller.signal,
            headers: { accept: "application/json" },
          },
        );
        if (!res.ok) return null;
        const data = await res.json();
        return data.ok ? data.repo : null;
      } catch {
        return null;
      } finally {
        clearTimeout(timeout);
      }
    }

    function fillProjectFromGithub(repo: any) {
      const titleInput = document.getElementById("p-title") as HTMLInputElement | null;
      const descInput = document.getElementById("p-desc") as HTMLTextAreaElement | null;
      const urlInput = document.getElementById("p-url") as HTMLInputElement | null;

      // Fill title if empty
      if (titleInput && !titleInput.value.trim() && repo.name) {
        titleInput.value = repo.name;
        titleInput.dispatchEvent(new Event("input", { bubbles: true }));
      }

      // Fill description if empty — prefer README summary over short description
      if (descInput && !descInput.value.trim()) {
        const desc = repo.readme_summary || repo.description;
        if (desc) {
          descInput.value = desc;
          descInput.dispatchEvent(new Event("input", { bubbles: true }));
          refreshMarkdownRendererFor(descInput);
        }
      }

      // Fill URL if empty
      if (urlInput && !urlInput.value.trim() && repo.html_url) {
        urlInput.value = repo.html_url;
      }

      // Add tech tags (language + topics)
      if (repo.language && !currentProjectTags.includes(repo.language)) {
        currentProjectTags.push(repo.language);
      }
      if (Array.isArray(repo.topics)) {
        for (const topic of repo.topics) {
          if (currentProjectTags.length >= PROJECT_TAG_LIMIT) break;
          if (!currentProjectTags.includes(topic)) {
            currentProjectTags.push(topic);
          }
        }
      }
      renderProjectTags();
    }

    const README_SUMMARIZE_PROMPT =
      "你是一位技术文档摘要专家。请用简洁的中文总结以下项目 README 内容，概括项目的核心功能和定位（150字以内）。只输出总结内容，不要解释。如果不是中文项目名，保留英文原名。";

    async function summarizeReadmeWithLLM(
      cleaned: string,
      descInput: HTMLTextAreaElement | null,
    ): Promise<string | null> {
      if (!(await ensureLlmSettings())) return null;

      const summary = await requestLlmChat({
        messages: [
          { role: "system", content: README_SUMMARIZE_PROMPT },
          { role: "user", content: cleaned },
        ],
        temperature: 0.3,
        onSlow: () => showStatus("AI 响应较慢，请继续等待...", "info"),
      });

      if (summary && descInput) {
        descInput.value = summary;
        descInput.dispatchEvent(new Event("input", { bubbles: true }));
        refreshMarkdownRendererFor(descInput);
      }
      return summary || null;
    }

    const githubInputEl = document.getElementById("p-github") as HTMLInputElement | null;
    const btnGithubFill = document.getElementById("btn-github-fill") as HTMLButtonElement | null;

    const onGithubFill = async () => {
      const url = githubInputEl?.value?.trim();
      if (!url) {
        showStatus("请输入 GitHub 链接", "error");
        return;
      }
      const parsed = parseGithubUrl(url);
      if (!parsed) {
        showStatus("请输入有效的 GitHub 仓库链接，如 https://github.com/owner/repo", "error");
        return;
      }

      if (!btnGithubFill) return;
      btnGithubFill.disabled = true;
      btnGithubFill.textContent = "获取中...";
      showStatus("正在获取仓库信息...", "info");

      const repo = await fetchGithubRepo(parsed.owner, parsed.repo);

      if (!repo) {
        btnGithubFill.disabled = false;
        btnGithubFill.textContent = "自动填充";
        showStatus("无法获取仓库信息，请检查链接是否正确", "error");
        return;
      }

      // First pass: fill basic info (title, url, tags, rule-based summary)
      fillProjectFromGithub(repo);
      showStatus("已自动填充仓库信息", "success");

      // Second pass: use LLM to summarize README if available
      if (repo.readme_cleaned && repo.readme_cleaned.length > 50) {
        btnGithubFill.textContent = "AI 总结中...";
        showStatus("正在用 AI 总结 README 生成项目介绍...", "info");

        try {
          const summarized = await summarizeReadmeWithLLM(repo.readme_cleaned, projectDescInput);
          if (summarized) {
            showStatus("已用 AI 生成项目介绍", "success");
          } else {
            showStatus("AI 未配置，已使用基础 README 摘要", "info");
          }
        } catch {
          showStatus("AI 总结失败，已使用基础 README 摘要", "info");
        }
      }

      btnGithubFill.disabled = false;
      btnGithubFill.textContent = "自动填充";
    };
    btnGithubFill?.addEventListener("click", onGithubFill);

    // ===== Init =====
    renderProjectTags();

    return () => {
      imageInput?.removeEventListener("change", onImageChange);
      imagePreviewArea?.removeEventListener("dragover", onDragover);
      imagePreviewArea?.removeEventListener("dragleave", onDragleave);
      imagePreviewArea?.removeEventListener("drop", onDrop);
      btnRemoveImage?.removeEventListener("click", onRemoveImage);
      projectTagInput?.removeEventListener("keydown", onTagKeydown);
      projectTagList?.removeEventListener("click", onTagListClick);
      btnPolishProject?.removeEventListener("click", onPolishProject);
      btnProjectPolishCancel?.removeEventListener("click", onPolishCancel);
      btnProjectPolishRun?.removeEventListener("click", onPolishRun);
      btnProjectPolishApply?.removeEventListener("click", onPolishApply);
      btnProjectPolishDiscard?.removeEventListener("click", onPolishDiscard);
      document.getElementById("btn-add")?.removeEventListener("click", onAddClick);
      document.getElementById("btn-close")?.removeEventListener("click", onCloseClick);
      document.getElementById("btn-cancel")?.removeEventListener("click", onCancelClick);
      modal.querySelector(".modal-backdrop")?.removeEventListener("click", onBackdropClick);
      form?.removeEventListener("invalid", onInvalid, true);
      form?.removeEventListener("submit", onSubmit);
      listEl.removeEventListener("click", onListClick);
      btnGithubFill?.removeEventListener("click", onGithubFill);
      toolbarListeners.forEach((off) => off());
      presetListeners.forEach((off) => off());
    };
  }, [queryClient]);

  const projects = projectsQuery.data?.projects ?? [];

  return (
    <div>
      <div className="admin-page-header">
        <h1 className="admin-page-title">项目管理</h1>
        <p className="admin-page-desc">管理项目列表，支持添加、编辑、删除项目和可选封面上传。</p>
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
          添加项目
        </button>
        <span id="status-msg" className="save-status"></span>
      </div>

      {/* Project List */}
      <section className="form-section">
        <div className="section-header">
          <h2 className="section-title">项目列表</h2>
          <span id="project-count" className="section-badge" ref={countRef}>
            {projects.length} 个项目
          </span>
        </div>
        {/* 列表内容完全由 data-effect 渲染（innerHTML），React 不管理其子节点。 */}
        <div id="project-list" className="article-list" ref={listRef} />
      </section>

      {/* Add/Edit Modal */}
      <div id="project-modal" className="modal">
        <div className="modal-backdrop"></div>
        <div className="modal-panel glass">
          <div className="modal-header">
            <h3 id="modal-title" className="modal-title">
              添加项目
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
          <form id="project-form" className="admin-form">
            <input type="hidden" id="project-id" name="id" defaultValue="" />
            <div className="field-row">
              <div className="field-group field-group-large">
                <label htmlFor="p-title" className="field-label">
                  项目名称 <span className="required">*</span>
                </label>
                <input
                  id="p-title"
                  name="title"
                  type="text"
                  className="field-input"
                  placeholder="输入项目名称"
                  required
                />
              </div>
              <div className="field-group field-group-small">
                <label htmlFor="p-category" className="field-label">
                  分类 <span className="required">*</span>
                </label>
                <select
                  id="p-category"
                  name="category"
                  className="field-input"
                  required
                  defaultValue=""
                >
                  <option value="">请选择</option>
                  <option value="Web">Web</option>
                  <option value="App">App</option>
                  <option value="工具">工具</option>
                  <option value="开源">开源</option>
                  <option value="其他">其他</option>
                </select>
              </div>
            </div>
            <div className="field-row">
              <div className="field-group field-group-large">
                <label className="field-label">
                  技术标签 <span className="required">*</span>{" "}
                  <span className="field-hint-inline">输入 # 后回车添加</span>
                </label>
                <div className="tag-input-wrap">
                  <div id="project-tag-list" className="tag-list"></div>
                  <input
                    id="project-tag-input"
                    type="text"
                    className="tag-input"
                    placeholder="输入 #Astro 后按回车添加"
                  />
                </div>
                <input type="hidden" id="p-tech" name="tech" defaultValue="" />
              </div>
              <div className="field-group field-group-small">
                <label htmlFor="p-url" className="field-label">
                  项目地址
                </label>
                <input
                  id="p-url"
                  name="url"
                  type="url"
                  className="field-input"
                  placeholder="https://example.com"
                />
              </div>
            </div>
            <div className="field-row" style={{ alignItems: "end" }}>
              <div className="field-group" style={{ flex: 1 }}>
                <label htmlFor="p-github" className="field-label">
                  GitHub 链接 <span className="field-hint-inline">自动填充项目信息</span>
                </label>
                <input
                  id="p-github"
                  name="github"
                  type="url"
                  className="field-input"
                  placeholder="https://github.com/owner/repo"
                />
              </div>
              <button
                type="button"
                id="btn-github-fill"
                className="btn-secondary"
                style={{ marginBottom: 0, height: "44px", whiteSpace: "nowrap" }}
              >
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
                  <path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4" />
                  <path d="M9 18c-4.51 2-5-2-7-2" />
                </svg>
                自动填充
              </button>
            </div>
            <div className="field-group">
              <div className="editor-toolbar">
                <label htmlFor="p-desc" className="field-label">
                  项目介绍 <span className="required">*</span>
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
                    id="btn-polish-project"
                    title="AI 润色"
                    aria-label="AI 润色"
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
                  <textarea
                    id="p-desc"
                    name="description"
                    className="field-input field-textarea"
                    rows={8}
                    placeholder="使用 Markdown 输入项目详细介绍"
                    required
                    data-markdown-source
                  ></textarea>
                </div>
              </div>
              <div className="polish-options hidden" id="project-polish-options">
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
                  </div>
                  <div className="polish-actions">
                    <button
                      type="button"
                      id="btn-project-polish-run"
                      className="btn-primary btn-small"
                    >
                      执行润色
                    </button>
                    <button
                      type="button"
                      id="btn-project-polish-cancel"
                      className="btn-secondary btn-small"
                    >
                      取消
                    </button>
                  </div>
                </div>
                <div className="polish-custom-prompt">
                  <input
                    id="project-polish-custom"
                    type="text"
                    className="field-input"
                    placeholder="自定义润色指令，如：更偏作品集介绍语气（可选）"
                  />
                </div>
                <div id="project-polish-status" className="polish-status"></div>
                <div className="polish-diff hidden" id="project-polish-diff">
                  <div className="diff-header">
                    <span className="diff-label">润色结果预览</span>
                    <div className="diff-actions">
                      <button
                        type="button"
                        id="btn-project-polish-apply"
                        className="btn-primary btn-small"
                      >
                        应用
                      </button>
                      <button
                        type="button"
                        id="btn-project-polish-discard"
                        className="btn-secondary btn-small"
                      >
                        放弃
                      </button>
                    </div>
                  </div>
                  <div className="diff-body" id="project-polish-diff-body"></div>
                </div>
              </div>
            </div>
            {/* Image Upload */}
            <div className="field-group">
              <label className="field-label">
                项目封面 <span className="field-hint-inline">可选</span>
              </label>
              <div className="image-upload-wrap">
                <input
                  type="file"
                  id="p-image"
                  name="imageFile"
                  accept="image/jpeg,image/png,image/gif,image/webp,image/bmp,image/tiff"
                  className="image-upload-input"
                />
                <div id="image-preview-area" className="image-preview-area">
                  <div className="image-upload-placeholder">
                    <img
                      src={ADMIN_IMAGE_PLACEHOLDER}
                      alt=""
                      loading="lazy"
                      className="admin-placeholder-art"
                    />
                    <span>点击上传或拖拽图片到此处</span>
                    <small>可不上传；前台将使用默认占位图</small>
                  </div>
                  <img id="image-preview" className="image-preview" alt="预览" />
                  <button
                    type="button"
                    id="btn-remove-image"
                    className="btn-remove-image"
                    title="移除图片"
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
              </div>
              <input type="hidden" id="p-image-data" name="imageData" defaultValue="" />
            </div>
            <div className="form-actions">
              <button type="submit" className="btn-primary">
                保存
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
