import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { ABOUT_AVATAR_PLACEHOLDER } from "@blog/core/placeholder-images";
import { initMarkdownRenderers } from "../../scripts/admin-markdown-renderer";
import { PRESET_PROMPTS, ensureLlmSettings, runAiPolish } from "../../scripts/admin-ai-polish";
import {
  uploadImageWithProgress,
  validateImageFile,
  AVATAR_IMAGE_MAX_SIZE,
} from "../../scripts/admin-upload";
import { showElementStatus } from "../../scripts/admin-status";
import { buildHead } from "../../lib/seo";
import "../../styles/pages/admin-about.css";

export const Route = createFileRoute("/admin/about")({
  head: () => buildHead({ title: "子衿的个人博客后台", description: "关于管理" }),
  component: AdminAboutPage,
});

const DEFAULT_AVATAR = ABOUT_AVATAR_PLACEHOLDER;

type AboutData = {
  name: string;
  role: string;
  avatar: string;
  bio: string;
  description: string;
  philosophy: string[];
  skills: string[];
};

type AboutResponse = { ok: boolean; about?: Partial<AboutData>; message?: string };

function escapeHtmlText(str: string | undefined) {
  return (str || "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string,
  );
}

function AdminAboutPage() {
  const queryClient = useQueryClient();

  const aboutQuery = useQuery({
    queryKey: ["admin-about"],
    queryFn: async (): Promise<AboutData | null> => {
      const response = await fetch("/api/about", { cache: "no-store" });
      const data = (await response.json()) as AboutResponse;
      if (!response.ok || !data.ok) return null;
      return (data.about as AboutData) ?? null;
    },
  });

  const statusRef = useRef<HTMLElement | null>(null);
  const aboutRef = useRef<AboutData | null>(null);
  const applyFnRef = useRef<(data: Partial<AboutData> | null) => void>(() => {});

  useEffect(() => {
    aboutRef.current = aboutQuery.data ?? null;
  }, [aboutQuery.data]);

  useEffect(() => {
    const form = document.getElementById("about-form");
    if (!form) return;

    const saveStatus = statusRef.current;

    function showStatus(text: string, type: string) {
      showElementStatus(saveStatus, text, type);
    }

    // ===== Elements =====
    const avatarInput = document.getElementById("avatar-input") as HTMLInputElement | null;
    const avatarPreviewImg = document.getElementById(
      "avatar-preview-img",
    ) as HTMLImageElement | null;
    const avatarData = document.getElementById("avatar-data") as HTMLInputElement | null;
    const avatarProgress = document.getElementById("avatar-progress");
    const avatarProgressFill = document.getElementById(
      "avatar-progress-fill",
    ) as HTMLElement | null;
    const avatarProgressText = document.getElementById("avatar-progress-text");
    const avatarStatus = document.getElementById("avatar-status");

    const nameInput = document.getElementById("about-name") as HTMLInputElement | null;
    const roleInput = document.getElementById("about-role") as HTMLInputElement | null;
    const bioInput = document.getElementById("about-bio") as HTMLTextAreaElement | null;
    const descInput = document.getElementById("about-desc") as HTMLTextAreaElement | null;
    const philosophyInput = document.getElementById(
      "philosophy-content",
    ) as HTMLTextAreaElement | null;
    const skillInput = document.getElementById("skill-input") as HTMLInputElement | null;
    const skillList = document.getElementById("skill-list");
    const skillsHidden = document.getElementById("about-skills") as HTMLInputElement | null;

    let currentSkills: string[] = Array.isArray(aboutRef.current?.skills)
      ? [...aboutRef.current!.skills]
      : [];

    function syncPhilosophyPreview() {
      philosophyInput?.dispatchEvent(new Event("input", { bubbles: true }));
    }

    function applyAboutData(data: Partial<AboutData> | null) {
      if (!data || typeof data !== "object") return;

      if (data.avatar && avatarPreviewImg) {
        avatarPreviewImg.src = data.avatar;
        if (avatarData) avatarData.value = data.avatar;
      }
      if (typeof data.name === "string" && nameInput) nameInput.value = data.name;
      if (typeof data.role === "string" && roleInput) roleInput.value = data.role;
      if (typeof data.bio === "string" && bioInput) bioInput.value = data.bio;
      if (typeof data.description === "string" && descInput) descInput.value = data.description;
      if (Array.isArray(data.philosophy) && philosophyInput) {
        philosophyInput.value = data.philosophy.join("\n\n");
        syncPhilosophyPreview();
      }
      if (Array.isArray(data.skills)) {
        currentSkills = data.skills;
        renderSkills();
      }
    }

    async function saveAbout(data: AboutData): Promise<boolean> {
      try {
        const response = await fetch("/api/about", {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ about: data }),
        });
        const result = (await response.json().catch(() => ({}))) as AboutResponse;
        if (!response.ok || !result.ok) {
          throw new Error(result.message || "云端同步失败");
        }
        if (result.about) {
          aboutRef.current = result.about as AboutData;
          queryClient.setQueryData(["admin-about"], result.about);
        }
        await queryClient.invalidateQueries({ queryKey: ["admin-about"] });
        return true;
      } catch (err) {
        showStatus(`云端同步失败：${err instanceof Error ? err.message : "云端同步失败"}`, "error");
        return false;
      }
    }

    // ===== Avatar Upload =====
    function setAvatarProgress(percent: number) {
      if (avatarProgressFill) avatarProgressFill.style.width = percent + "%";
      if (avatarProgressText) avatarProgressText.textContent = percent + "%";
    }

    function showAvatarStatus(text: string, type: string) {
      showElementStatus(avatarStatus, text, type, { className: "cover-status", clearMs: 0 });
    }

    function validateAvatarFile(file: File) {
      const check = validateImageFile(file, AVATAR_IMAGE_MAX_SIZE);
      if (check.valid) return true;
      showAvatarStatus(
        check.reason === "type"
          ? "仅支持 JPG、PNG、GIF、WebP 格式"
          : `文件过大 (${check.sizeMb}MB)，最大支持 ${check.maxSizeMb}MB`,
        "error",
      );
      return false;
    }

    async function processAvatarImage(file: File) {
      if (!validateAvatarFile(file)) return null;
      if (avatarProgress) avatarProgress.classList.remove("hidden");
      setAvatarProgress(0);
      showAvatarStatus("正在上传头像...", "info");

      try {
        const image = await uploadImageWithProgress("/api/upload/cover", file, setAvatarProgress);
        setAvatarProgress(100);
        if (avatarPreviewImg) avatarPreviewImg.src = image.url;
        if (avatarData) avatarData.value = image.url;
        showAvatarStatus("头像上传成功", "success");
        setTimeout(() => {
          if (avatarProgress) avatarProgress.classList.add("hidden");
        }, 500);
        return image.url;
      } catch (err) {
        showAvatarStatus(err instanceof Error ? err.message : "头像上传失败", "error");
        if (avatarProgress) avatarProgress.classList.add("hidden");
        return null;
      }
    }

    const onAvatarChange = async (e: Event) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      await processAvatarImage(file);
      if (avatarInput) avatarInput.value = "";
    };
    avatarInput?.addEventListener("change", onAvatarChange);

    const onAvatarError = () => {
      if (avatarPreviewImg && !avatarPreviewImg.src.endsWith(DEFAULT_AVATAR)) {
        avatarPreviewImg.src = DEFAULT_AVATAR;
        if (avatarData) avatarData.value = DEFAULT_AVATAR;
      }
    };
    avatarPreviewImg?.addEventListener("error", onAvatarError);

    const onRemoveAvatar = () => {
      if (avatarPreviewImg) avatarPreviewImg.src = DEFAULT_AVATAR;
      if (avatarData) avatarData.value = DEFAULT_AVATAR;
      showAvatarStatus("已恢复默认头像", "info");
    };
    document.getElementById("btn-remove-avatar")?.addEventListener("click", onRemoveAvatar);

    // ===== Markdown Toolbar =====
    let lastMarkdownSelection: { start: number; end: number } | null = null;

    function clampSelectionOffset(value: number, min: number, max: number) {
      return Math.min(Math.max(value, min), max);
    }

    function getLiveEditorSelectionOffset(editor: HTMLElement, node: Node, offset: number) {
      const element = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement;
      const line =
        node === editor
          ? editor.querySelector("[data-live-line]")
          : element?.closest("[data-live-line]");
      if (!line) return null;

      let lineStart = 0;
      for (const item of Array.from(editor.querySelectorAll("[data-live-line]"))) {
        if (item === line) break;
        lineStart +=
          ((item as HTMLElement).dataset.prefix || "").length +
          ((item as HTMLElement).textContent || "").length +
          1;
      }

      const range = document.createRange();
      range.selectNodeContents(line);
      try {
        range.setEnd(node, offset);
      } catch {
        return (
          lineStart +
          ((line as HTMLElement).dataset.prefix || "").length +
          ((line as HTMLElement).textContent || "").length
        );
      }

      const textOffset = clampSelectionOffset(
        range.toString().length,
        0,
        ((line as HTMLElement).textContent || "").length,
      );
      return lineStart + ((line as HTMLElement).dataset.prefix || "").length + textOffset;
    }

    function getCurrentLiveMarkdownSelection() {
      const editor = document.querySelector<HTMLElement>("[data-markdown-live-editor]");
      const selection = window.getSelection();
      if (!editor || !selection || selection.rangeCount === 0) return null;

      const range = selection.getRangeAt(0);
      if (!editor.contains(range.startContainer) || !editor.contains(range.endContainer)) {
        return null;
      }

      const start = getLiveEditorSelectionOffset(editor, range.startContainer, range.startOffset);
      const end = getLiveEditorSelectionOffset(editor, range.endContainer, range.endOffset);
      if (start === null || end === null) return null;

      return {
        start: Math.min(start, end),
        end: Math.max(start, end),
      };
    }

    function rememberMarkdownSelection() {
      const selection = getCurrentLiveMarkdownSelection();
      if (selection) lastMarkdownSelection = selection;
    }

    function getMarkdownSelection() {
      const liveSelection = getCurrentLiveMarkdownSelection();
      if (liveSelection) {
        lastMarkdownSelection = liveSelection;
        return liveSelection;
      }

      if (lastMarkdownSelection) return lastMarkdownSelection;

      return {
        start: philosophyInput?.selectionStart || 0,
        end: philosophyInput?.selectionEnd || 0,
      };
    }

    document.addEventListener("selectionchange", rememberMarkdownSelection);
    document
      .querySelector("[data-markdown-live-editor]")
      ?.addEventListener("keyup", rememberMarkdownSelection);
    document
      .querySelector("[data-markdown-live-editor]")
      ?.addEventListener("mouseup", rememberMarkdownSelection);

    const toolbarBtns = Array.from(document.querySelectorAll<HTMLElement>(".toolbar-btn"));
    const onPhilosophyInput = () => {
      lastMarkdownSelection = null;
    };
    philosophyInput?.addEventListener("input", onPhilosophyInput);

    const toolbarListeners: Array<() => void> = [];
    toolbarBtns.forEach((btn) => {
      const onMousedown = (e: MouseEvent) => {
        if (btn.dataset.action) e.preventDefault();
      };
      const onClick = () => {
        const action = btn.dataset.action;
        if (!action || !philosophyInput) return;
        const selection = getMarkdownSelection();
        const text = philosophyInput.value;
        let start = selection.start;
        let end = selection.end;

        if (["heading", "quote", "ul"].includes(action)) {
          start = text.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
          const lineEnd = text.indexOf("\n", end);
          end = lineEnd === -1 ? text.length : lineEnd;
        }

        const selected = text.substring(start, end);
        let replacement = selected;
        let cursorOffset = 0;

        switch (action) {
          case "bold":
            replacement = `**${selected || "粗体文字"}**`;
            cursorOffset = selected ? 0 : -4;
            break;
          case "italic":
            replacement = `*${selected || "斜体文字"}*`;
            cursorOffset = selected ? 0 : -4;
            break;
          case "heading":
            replacement = `\n### ${selected || "标题"}\n`;
            cursorOffset = selected ? 0 : -1;
            break;
          case "quote":
            replacement = `\n> ${selected || "引用文字"}\n`;
            cursorOffset = selected ? 0 : -1;
            break;
          case "link":
            replacement = `[${selected || "链接文字"}](https://)`;
            cursorOffset = selected ? 0 : -10;
            break;
          case "ul":
            replacement = `\n- ${selected || "列表项"}\n`;
            cursorOffset = selected ? 0 : -1;
            break;
        }

        philosophyInput.value = text.substring(0, start) + replacement + text.substring(end);
        philosophyInput.selectionStart = philosophyInput.selectionEnd =
          start + replacement.length + cursorOffset;
        lastMarkdownSelection = {
          start: philosophyInput.selectionStart,
          end: philosophyInput.selectionEnd,
        };
        philosophyInput.focus();
        syncPhilosophyPreview();
      };
      btn.addEventListener("mousedown", onMousedown);
      btn.addEventListener("click", onClick);
      toolbarListeners.push(() => {
        btn.removeEventListener("mousedown", onMousedown);
        btn.removeEventListener("click", onClick);
      });
    });

    // ===== Skills Tag System =====
    function renderSkills() {
      if (!skillList) return;
      skillList.innerHTML = currentSkills
        .map(
          (skill, idx) => `
        <span class="tag-chip">
          ${escapeHtmlText(skill)}
          <button type="button" class="tag-remove" data-idx="${idx}">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
          </button>
        </span>
      `,
        )
        .join("");
      if (skillsHidden) skillsHidden.value = currentSkills.join(",");
      if (skillInput) skillInput.disabled = currentSkills.length >= 10;
      if (skillInput)
        skillInput.placeholder =
          currentSkills.length >= 10 ? "已达 10 个上限" : "输入技能后按回车添加";
    }

    const onSkillKeydown = (e: KeyboardEvent) => {
      if (!skillInput) return;
      if (e.key === "Enter") {
        e.preventDefault();
        const val = skillInput.value.trim();
        if (!val) return;
        if (currentSkills.length >= 10) {
          showStatus("最多 10 个标签", "error");
          return;
        }
        if (currentSkills.includes(val)) {
          showStatus("标签已存在", "error");
          return;
        }
        currentSkills.push(val);
        skillInput.value = "";
        renderSkills();
      }
      if (e.key === "Backspace" && !skillInput.value && currentSkills.length > 0) {
        currentSkills.pop();
        renderSkills();
      }
    };
    skillInput?.addEventListener("keydown", onSkillKeydown);

    const onSkillListClick = (e: MouseEvent) => {
      const btn = e.target instanceof Element ? e.target.closest(".tag-remove") : null;
      if (!btn) return;
      const idx = Number.parseInt((btn as HTMLElement).dataset.idx ?? "-1", 10);
      if (idx >= 0) {
        currentSkills.splice(idx, 1);
        renderSkills();
      }
    };
    skillList?.addEventListener("click", onSkillListClick);

    // ===== Save / Reset =====
    const onSubmit = async (e: Event) => {
      e.preventDefault();

      const philosophyText = philosophyInput?.value || "";
      const philosophyParagraphs = philosophyText
        .split(/\n\n+/)
        .map((p) => p.trim())
        .filter((p) => p.length > 0);

      const data: AboutData = {
        name: nameInput?.value || "",
        role: roleInput?.value || "",
        avatar: avatarData?.value || DEFAULT_AVATAR,
        bio: bioInput?.value || "",
        description: descInput?.value || "",
        philosophy: philosophyParagraphs,
        skills: currentSkills,
      };

      const ok = await saveAbout(data);
      if (ok) showStatus("已保存到 SQLite", "success");
    };
    form?.addEventListener("submit", onSubmit);

    const onReset = async () => {
      if (await window.showConfirmDialog("确定要重置为默认内容吗？")) {
        // 默认内容即当前云端数据恢复为空表单语义：直接保存一份 normalize 默认值。
        await saveAbout({
          name: "",
          role: "",
          avatar: DEFAULT_AVATAR,
          bio: "",
          description: "",
          philosophy: [],
          skills: [],
        });
        applyAboutData({
          name: "",
          role: "",
          avatar: DEFAULT_AVATAR,
          bio: "",
          description: "",
          philosophy: [],
          skills: [],
        });
        showStatus("已重置为默认内容", "success");
      }
    };
    document.getElementById("btn-reset")?.addEventListener("click", onReset);

    // ===== AI Polish =====
    const polishOptions = document.getElementById("polish-options");
    const btnPolish = document.getElementById("btn-polish");
    const btnPolishRun = document.getElementById("btn-polish-run") as HTMLButtonElement | null;
    const btnPolishCancelEl = document.getElementById("btn-polish-cancel");
    const polishCustom = document.getElementById("polish-custom") as HTMLInputElement | null;
    const polishStatusEl = document.getElementById("polish-status");
    const polishDiff = document.getElementById("polish-diff");
    const polishDiffBody = document.getElementById("polish-diff-body");
    const btnApplyPolish = document.getElementById("btn-apply-polish");
    const btnDiscardPolish = document.getElementById("btn-discard-polish");

    let polishedContent = "";
    let currentPreset = "polite";

    function showPolishStatus(text: string, type: string) {
      showElementStatus(polishStatusEl, text, type, { className: "polish-status", clearMs: 0 });
    }

    const presetButtons = Array.from(document.querySelectorAll<HTMLElement>(".polish-preset"));
    const presetListeners: Array<() => void> = [];
    presetButtons.forEach((btn) => {
      const listener = () => {
        presetButtons.forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        currentPreset = btn.dataset.preset || "polite";
      };
      btn.addEventListener("click", listener);
      presetListeners.push(() => btn.removeEventListener("click", listener));
    });

    const onPolish = async () => {
      if (!philosophyInput?.value?.trim()) {
        showStatus("请先输入理念内容", "error");
        return;
      }
      if (!(await ensureLlmSettings())) {
        showStatus("请先在 API 管理中配置 LLM API", "error");
        return;
      }
      if (polishOptions) polishOptions.classList.remove("hidden");
      if (polishDiff) polishDiff.classList.add("hidden");
      polishedContent = "";
    };
    btnPolish?.addEventListener("click", onPolish);

    const onPolishCancel = () => {
      if (polishOptions) polishOptions.classList.add("hidden");
      if (polishDiff) polishDiff.classList.add("hidden");
      polishedContent = "";
    };
    btnPolishCancelEl?.addEventListener("click", onPolishCancel);

    const onPolishRun = async () => {
      const content = philosophyInput?.value?.trim();
      if (!content) {
        showPolishStatus("没有可润色的内容", "error");
        return;
      }
      if (!(await ensureLlmSettings())) {
        showPolishStatus("LLM API 未配置，请前往 API 管理页面配置", "error");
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
      html +=
        '<div class="diff-section"><div class="diff-section-label">润色后</div><pre class="diff-pre diff-new">' +
        escapeHtmlText(polished) +
        "</pre></div>";
      html +=
        '<div class="diff-section"><div class="diff-section-label">原始内容</div><pre class="diff-pre diff-old">' +
        escapeHtmlText(original) +
        "</pre></div>";
      html += "</div>";
      polishDiffBody.innerHTML = html;
    }

    const onApplyPolish = () => {
      if (polishedContent && philosophyInput) {
        philosophyInput.value = polishedContent;
        syncPhilosophyPreview();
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

    // ===== Init =====
    initMarkdownRenderers();
    applyFnRef.current = applyAboutData;
    applyAboutData(aboutRef.current);
    renderSkills();

    return () => {
      avatarInput?.removeEventListener("change", onAvatarChange);
      avatarPreviewImg?.removeEventListener("error", onAvatarError);
      document.getElementById("btn-remove-avatar")?.removeEventListener("click", onRemoveAvatar);
      document.removeEventListener("selectionchange", rememberMarkdownSelection);
      philosophyInput?.removeEventListener("input", onPhilosophyInput);
      skillInput?.removeEventListener("keydown", onSkillKeydown);
      skillList?.removeEventListener("click", onSkillListClick);
      form?.removeEventListener("submit", onSubmit);
      document.getElementById("btn-reset")?.removeEventListener("click", onReset);
      btnPolish?.removeEventListener("click", onPolish);
      btnPolishCancelEl?.removeEventListener("click", onPolishCancel);
      btnPolishRun?.removeEventListener("click", onPolishRun);
      btnApplyPolish?.removeEventListener("click", onApplyPolish);
      btnDiscardPolish?.removeEventListener("click", onDiscardPolish);
      toolbarListeners.forEach((off) => off());
      presetListeners.forEach((off) => off());
    };
  }, [queryClient]);

  // 云端数据到达后回填表单（onHydrate 语义）。
  useEffect(() => {
    if (aboutQuery.data) {
      aboutRef.current = aboutQuery.data;
      applyFnRef.current(aboutQuery.data);
    }
  }, [aboutQuery.data]);

  const initial = aboutQuery.data;

  return (
    <div>
      <div className="admin-page-header">
        <h1 className="admin-page-title">关于管理</h1>
        <p className="admin-page-desc">编辑个人资料、头像、理念与技能标签。</p>
      </div>

      <form id="about-form" className="admin-form">
        {/* Avatar Upload */}
        <section className="form-section">
          <div className="section-header">
            <h2 className="section-title">头像</h2>
            <span className="section-badge">固定位置</span>
          </div>
          <p className="section-desc">
            前台关于页面左上角显示的头像，建议使用正方形或接近正方形的图片。
          </p>

          <div className="avatar-upload-wrap">
            <input
              type="file"
              id="avatar-input"
              accept="image/jpeg,image/png,image/gif,image/webp,image/bmp,image/tiff"
              className="cover-upload-input"
            />
            <div id="avatar-preview-area" className="avatar-preview-area">
              <div className="avatar-placeholder" id="avatar-placeholder">
                <img
                  id="avatar-preview-img"
                  src={initial?.avatar || DEFAULT_AVATAR}
                  alt="头像预览"
                  className="avatar-preview-img"
                />
                <span className="avatar-upload-copy">
                  <span>点击更换头像</span>
                  <small>支持 JPG、PNG 格式，最大 5MB</small>
                </span>
              </div>
              <button
                type="button"
                id="btn-remove-avatar"
                className="btn-remove-avatar"
                title="恢复默认头像"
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
                  <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 12" />
                  <path d="M3 3v9h9" />
                </svg>
              </button>
            </div>
            <div id="avatar-progress" className="cover-progress hidden">
              <div className="progress-bar">
                <div className="progress-fill" id="avatar-progress-fill"></div>
              </div>
              <span className="progress-text" id="avatar-progress-text">
                0%
              </span>
            </div>
            <div id="avatar-status" className="cover-status"></div>
            <input
              type="hidden"
              id="avatar-data"
              name="avatar"
              defaultValue={initial?.avatar || DEFAULT_AVATAR}
            />
          </div>
        </section>

        {/* Basic Info */}
        <section className="form-section">
          <div className="section-header">
            <h2 className="section-title">基本信息</h2>
            <span className="section-badge">元数据</span>
          </div>

          <div className="field-row">
            <div className="field-group">
              <label htmlFor="about-name" className="field-label">
                名字
              </label>
              <input
                id="about-name"
                name="name"
                type="text"
                className="field-input"
                defaultValue={initial?.name}
                placeholder="显示名称"
              />
            </div>
            <div className="field-group">
              <label htmlFor="about-role" className="field-label">
                角色
              </label>
              <input
                id="about-role"
                name="role"
                type="text"
                className="field-input"
                defaultValue={initial?.role}
                placeholder="职业身份"
              />
            </div>
          </div>

          <div className="field-group" style={{ marginTop: 16 }}>
            <label htmlFor="about-bio" className="field-label">
              简介（首页 Hero 使用）
            </label>
            <textarea
              id="about-bio"
              name="bio"
              className="field-input field-textarea"
              rows={2}
              placeholder="简短的个人简介"
            >
              {initial?.bio}
            </textarea>
          </div>

          <div className="field-group" style={{ marginTop: 16 }}>
            <label htmlFor="about-desc" className="field-label">
              描述（关于页面使用）
            </label>
            <textarea
              id="about-desc"
              name="description"
              className="field-input field-textarea"
              rows={3}
              placeholder="详细的个人描述"
            >
              {initial?.description}
            </textarea>
          </div>
        </section>

        {/* Philosophy Markdown Editor */}
        <section className="form-section">
          <div className="section-header">
            <h2 className="section-title">理念</h2>
            <span className="section-badge">Markdown</span>
          </div>
          <p className="section-desc">支持 Markdown 格式，每段理念之间用空行分隔。</p>

          <div className="field-group">
            <div className="editor-toolbar">
              <label className="field-label">理念内容</label>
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
                <textarea
                  id="philosophy-content"
                  name="philosophy"
                  className="field-input field-textarea editor-textarea"
                  rows={10}
                  placeholder={"在此输入 Markdown 格式的理念内容...\n\n每段之间用空行分隔。"}
                  data-markdown-source
                >
                  {initial?.philosophy?.join("\n\n")}
                </textarea>
              </div>
            </div>

            {/* AI Polish Options */}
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
                  <button type="button" id="btn-polish-cancel" className="btn-secondary btn-small">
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
              <div id="polish-status" className="polish-status"></div>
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
        </section>

        {/* Skills */}
        <section className="form-section">
          <div className="section-header">
            <h2 className="section-title">技能标签</h2>
            <span className="section-badge">标签</span>
          </div>
          <p className="section-desc">输入技能名称后按回车添加，点击标签上的 × 移除。</p>

          <div className="field-group">
            <label className="field-label">核心能力</label>
            <div className="tag-input-wrap">
              <div id="skill-list" className="tag-list"></div>
              <input
                id="skill-input"
                type="text"
                className="tag-input"
                placeholder="输入技能后按回车添加"
              />
            </div>
            <input
              type="hidden"
              id="about-skills"
              name="skills"
              defaultValue={initial?.skills?.join(",")}
            />
          </div>
        </section>

        {/* Actions */}
        <div className="form-actions">
          <button type="submit" className="btn-primary">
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
              <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
              <polyline points="17 21 17 13 7 13 7 21" />
              <polyline points="7 3 7 8 15 8" />
            </svg>
            保存更改
          </button>
          <button type="button" id="btn-reset" className="btn-secondary">
            重置
          </button>
          <span id="save-status" className="save-status" ref={statusRef}></span>
        </div>
      </form>
    </div>
  );
}
