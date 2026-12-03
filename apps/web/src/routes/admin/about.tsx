import { createFileRoute } from "@tanstack/react-router";
import { ABOUT_AVATAR_PLACEHOLDER } from "@blog/core/placeholder-images";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { confirmDialog, toastManager } from "@blog/ui";
import { Alert, AlertDescription } from "@blog/ui/ui/alert";
import { Button } from "@blog/ui/ui/button";
import { Card, CardPanel } from "@blog/ui/ui/card";
import { Field, FieldLabel } from "@blog/ui/ui/field";
import { Input } from "@blog/ui/ui/input";
import { Textarea } from "@blog/ui/ui/textarea";
import { SaveIcon } from "@blog/ui/icons";
import { useRef, useState } from "react";
import {
  AdminAiPolishPanel,
  type PolishPresetItem,
} from "../../components/admin/AdminAiPolishPanel";
import { AdminImageUploadField } from "../../components/admin/AdminImageUploadField";
import {
  AdminMarkdownEditor,
  AdminMarkdownToolbar,
  applyMarkdownToolbarAction,
  type MarkdownEditorMode,
  type MarkdownToolbarAction,
} from "../../components/admin/AdminMarkdownEditor";
import { AdminTagInput } from "../../components/admin/AdminTagInput";
import { useUndoableTags, useUndoableText } from "../../lib/admin-undo";
import { buildHead } from "../../lib/seo";
import { PRESET_PROMPTS, ensureLlmSettings } from "../../scripts/admin-ai-polish";
import { AVATAR_IMAGE_MAX_SIZE } from "../../scripts/admin-upload";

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
type StatusBanner = { text: string; variant: "info" | "success" | "error" };

const PHILOSOPHY_TOOLBAR_ACTIONS: readonly MarkdownToolbarAction[] = [
  "bold",
  "italic",
  "heading",
  "quote",
  "link",
  "ul",
];

const ABOUT_POLISH_PRESETS: readonly PolishPresetItem[] = [
  { key: "polite", label: "润色", systemPrompt: PRESET_PROMPTS.polite },
  { key: "concise", label: "精简", systemPrompt: PRESET_PROMPTS.concise },
  { key: "expand", label: "扩写", systemPrompt: PRESET_PROMPTS.expand },
  { key: "translate", label: "译英", systemPrompt: PRESET_PROMPTS.translate },
];

function AdminAboutPage() {
  const queryClient = useQueryClient();
  const philosophyRef = useRef<HTMLTextAreaElement | null>(null);

  const aboutQuery = useQuery({
    queryKey: ["admin-about"],
    queryFn: async (): Promise<AboutData | null> => {
      const response = await fetch("/api/about", { cache: "no-store" });
      const data = (await response.json()) as AboutResponse;
      if (!response.ok || !data.ok) return null;
      return (data.about as AboutData) ?? null;
    },
  });

  const [avatar, setAvatar] = useState(DEFAULT_AVATAR);
  const nameField = useUndoableText("");
  const roleField = useUndoableText("");
  const bioField = useUndoableText("");
  const descField = useUndoableText("");
  const philosophyField = useUndoableText("");
  const skillsField = useUndoableTags([]);
  const name = nameField.value;
  const role = roleField.value;
  const bio = bioField.value;
  const description = descField.value;
  const philosophy = philosophyField.value;
  const skills = skillsField.tags;
  const [editorMode, setEditorMode] = useState<MarkdownEditorMode>("edit");
  const [polishOpen, setPolishOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<StatusBanner | null>(null);

  // 云端数据到达后同步工作副本（渲染期派生调整，替代 imperatively 回填 DOM）。
  const [lastSyncedAbout, setLastSyncedAbout] = useState<AboutData | null | undefined>(undefined);
  if (aboutQuery.data && aboutQuery.data !== lastSyncedAbout) {
    const incoming = aboutQuery.data;
    setLastSyncedAbout(incoming);
    setAvatar(incoming.avatar || DEFAULT_AVATAR);
    nameField.reset(typeof incoming.name === "string" ? incoming.name : "");
    roleField.reset(typeof incoming.role === "string" ? incoming.role : "");
    bioField.reset(typeof incoming.bio === "string" ? incoming.bio : "");
    descField.reset(typeof incoming.description === "string" ? incoming.description : "");
    philosophyField.reset(
      Array.isArray(incoming.philosophy) ? incoming.philosophy.join("\n\n") : "",
    );
    skillsField.reset(Array.isArray(incoming.skills) ? [...incoming.skills] : []);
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
        queryClient.setQueryData(["admin-about"], result.about);
      }
      await queryClient.invalidateQueries({ queryKey: ["admin-about"] });
      return true;
    } catch (err) {
      setStatus({
        text: `保存失败：${err instanceof Error ? err.message : "云端同步失败"}`,
        variant: "error",
      });
      return false;
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    const philosophyParagraphs = philosophy
      .split(/\n\n+/)
      .map((p) => p.trim())
      .filter((p) => p.length > 0);

    const ok = await saveAbout({
      name,
      role,
      avatar: avatar || DEFAULT_AVATAR,
      bio,
      description,
      philosophy: philosophyParagraphs,
      skills,
    });
    setSaving(false);

    if (ok) {
      setStatus({ text: "已保存", variant: "success" });
      toastManager.add({ title: "关于信息已保存", type: "success" });
    }
  }

  async function handleReset() {
    if (!(await confirmDialog("确定重置关于页内容？"))) return;
    setSaving(true);
    const emptyAbout: AboutData = {
      name: "",
      role: "",
      avatar: DEFAULT_AVATAR,
      bio: "",
      description: "",
      philosophy: [],
      skills: [],
    };
    const ok = await saveAbout(emptyAbout);
    setSaving(false);
    if (ok) {
      setAvatar(DEFAULT_AVATAR);
      nameField.reset("");
      roleField.reset("");
      bioField.reset("");
      descField.reset("");
      philosophyField.reset("");
      skillsField.reset([]);
      setEditorMode("edit");
      setPolishOpen(false);
      setStatus({ text: "已重置", variant: "success" });
      toastManager.add({ title: "已重置", type: "success" });
    }
  }

  async function handleTogglePolish() {
    if (!philosophy.trim()) {
      setStatus({ text: "请先输入理念内容", variant: "error" });
      return;
    }
    if (!(await ensureLlmSettings())) {
      setStatus({ text: "请先在 API 管理中配置 LLM", variant: "error" });
      return;
    }
    setPolishOpen((prev) => !prev);
  }

  return (
    <form id="about-form" className="flex flex-col gap-4" onSubmit={handleSubmit}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-heading text-2xl font-semibold tracking-tight text-foreground">
          关于管理
        </h1>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            id="btn-reset"
            size="sm"
            variant="outline"
            disabled={saving}
            onClick={() => void handleReset()}
          >
            重置
          </Button>
          <Button type="submit" size="sm" loading={saving}>
            <SaveIcon />
            <span>保存</span>
          </Button>
        </div>
      </div>

      {status && (
        <Alert id="save-status" variant={status.variant}>
          <AlertDescription>{status.text}</AlertDescription>
        </Alert>
      )}

      {/* Profile + Skills */}
      <Card>
        <CardPanel className="flex flex-col gap-3.5 p-4 sm:p-5">
          <div className="grid gap-3.5 md:grid-cols-3 md:items-start">
            <Field className="w-full">
              <FieldLabel>头像</FieldLabel>
              <AdminImageUploadField
                id="avatar-input"
                previewUrl={avatar}
                placeholderUrl={DEFAULT_AVATAR}
                onChangeUrl={setAvatar}
                endpoint="/api/upload/cover"
                maxSize={AVATAR_IMAGE_MAX_SIZE}
                variant="avatar"
                title="更换头像"
                removeLabel="恢复默认头像"
                supportsDragDrop={false}
              />
            </Field>

            <Field className="w-full">
              <FieldLabel htmlFor="about-name">名字</FieldLabel>
              <Input
                id="about-name"
                name="name"
                type="text"
                placeholder="署名"
                {...nameField.bind}
              />
            </Field>

            <Field className="w-full">
              <FieldLabel htmlFor="about-role">角色</FieldLabel>
              <Input
                id="about-role"
                name="role"
                type="text"
                placeholder="身份"
                {...roleField.bind}
              />
            </Field>
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2">
            <Field className="w-full">
              <FieldLabel htmlFor="about-bio">简介</FieldLabel>
              <Textarea
                id="about-bio"
                name="bio"
                rows={2}
                placeholder="一句话简介"
                {...bioField.bind}
              />
            </Field>

            <Field className="w-full">
              <FieldLabel htmlFor="about-desc">描述</FieldLabel>
              <Textarea
                id="about-desc"
                name="description"
                rows={2}
                placeholder="关于页说明"
                {...descField.bind}
              />
            </Field>
          </div>

          <Field className="w-full">
            <div className="flex w-full items-center justify-between gap-2">
              <FieldLabel htmlFor="skill-input">技能</FieldLabel>
              <span className="font-mono text-xs text-muted-foreground tabular-nums">
                {skills.length}/10
              </span>
            </div>
            <AdminTagInput
              id="skill-input"
              controller={skillsField}
              max={10}
              requireHash={false}
              placeholder="输入技能回车添加"
              maxPlaceholder="已达上限"
              onError={(msg) => setStatus({ text: msg, variant: "error" })}
            />
          </Field>
        </CardPanel>
      </Card>

      {/* Philosophy Markdown */}
      <Card>
        <CardPanel className="p-4 sm:p-5">
          <Field className="w-full gap-2.5">
            <div className="flex w-full flex-wrap items-center justify-between gap-2">
              <FieldLabel htmlFor="philosophy-content">理念</FieldLabel>
              <AdminMarkdownToolbar
                actions={PHILOSOPHY_TOOLBAR_ACTIONS}
                mode={editorMode}
                onModeChange={setEditorMode}
                onAction={(action, tableSize) =>
                  applyMarkdownToolbarAction(
                    philosophyRef.current,
                    action,
                    philosophyField.commitDiscrete,
                    "inline-placeholders",
                    tableSize,
                  )
                }
                onTogglePolish={() => void handleTogglePolish()}
                polishActive={polishOpen}
                polishButtonId="btn-polish"
              />
            </div>

            <AdminMarkdownEditor
              id="philosophy-content"
              name="philosophy"
              textareaRef={philosophyRef}
              mode={editorMode}
              toolbarVariant="inline-placeholders"
              rows={7}
              value={philosophy}
              onChange={philosophyField.onChange}
              onDiscreteChange={philosophyField.commitDiscrete}
              onKeyDown={philosophyField.onKeyDown}
              placeholder="Markdown，空行分段"
              editorMinHeight="10rem"
              editorMaxHeight="20rem"
            />

            <AdminAiPolishPanel
              open={polishOpen}
              onOpenChange={setPolishOpen}
              sourceContent={philosophy}
              presets={ABOUT_POLISH_PRESETS}
              customPlaceholder="自定义指令（可选）"
              onApply={(polished) => {
                philosophyField.commitDiscrete(polished);
                if (editorMode !== "preview") {
                  requestAnimationFrame(() => philosophyRef.current?.focus());
                }
                setStatus({ text: "已应用润色", variant: "success" });
                toastManager.add({ title: "已应用润色", type: "success" });
              }}
              ids={{
                panel: "polish-options",
                run: "btn-polish-run",
                cancel: "btn-polish-cancel",
                custom: "polish-custom",
                status: "polish-status",
                diff: "polish-diff",
                apply: "btn-apply-polish",
                discard: "btn-discard-polish",
              }}
            />
          </Field>
        </CardPanel>
      </Card>
    </form>
  );
}
