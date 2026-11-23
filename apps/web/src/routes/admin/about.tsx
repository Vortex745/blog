import { createFileRoute } from "@tanstack/react-router";
import { ABOUT_AVATAR_PLACEHOLDER } from "@blog/core/placeholder-images";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { confirmDialog, toastManager } from "@blog/ui";
import { Alert, AlertDescription } from "@blog/ui/ui/alert";
import { Badge } from "@blog/ui/ui/badge";
import { Button } from "@blog/ui/ui/button";
import {
  Card,
  CardAction,
  CardDescription,
  CardHeader,
  CardPanel,
  CardTitle,
} from "@blog/ui/ui/card";
import { Field, FieldDescription, FieldLabel } from "@blog/ui/ui/field";
import { Input } from "@blog/ui/ui/input";
import { Textarea } from "@blog/ui/ui/textarea";
import { SaveIcon } from "lucide-react";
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
  type MarkdownToolbarAction,
} from "../../components/admin/AdminMarkdownEditor";
import { AdminTagInput } from "../../components/admin/AdminTagInput";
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
  { key: "polite", label: "润色修饰", systemPrompt: PRESET_PROMPTS.polite },
  { key: "concise", label: "精简紧凑", systemPrompt: PRESET_PROMPTS.concise },
  { key: "expand", label: "扩写丰富", systemPrompt: PRESET_PROMPTS.expand },
  { key: "translate", label: "翻译为英文", systemPrompt: PRESET_PROMPTS.translate },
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
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [bio, setBio] = useState("");
  const [description, setDescription] = useState("");
  const [philosophy, setPhilosophy] = useState("");
  const [skills, setSkills] = useState<string[]>([]);
  const [polishOpen, setPolishOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<StatusBanner | null>(null);

  // 云端数据到达后同步工作副本（渲染期派生调整，替代 imperatively 回填 DOM）。
  const [lastSyncedAbout, setLastSyncedAbout] = useState(aboutQuery.data);
  if (aboutQuery.data && aboutQuery.data !== lastSyncedAbout) {
    const incoming = aboutQuery.data;
    setLastSyncedAbout(incoming);
    setAvatar(incoming.avatar || DEFAULT_AVATAR);
    setName(typeof incoming.name === "string" ? incoming.name : "");
    setRole(typeof incoming.role === "string" ? incoming.role : "");
    setBio(typeof incoming.bio === "string" ? incoming.bio : "");
    setDescription(typeof incoming.description === "string" ? incoming.description : "");
    setPhilosophy(Array.isArray(incoming.philosophy) ? incoming.philosophy.join("\n\n") : "");
    setSkills(Array.isArray(incoming.skills) ? [...incoming.skills] : []);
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
        text: `云端同步失败：${err instanceof Error ? err.message : "云端同步失败"}`,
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
      setStatus({ text: "已保存到 SQLite", variant: "success" });
      toastManager.add({ title: "关于页信息已保存", type: "success" });
    }
  }

  async function handleReset() {
    if (!(await confirmDialog("确定要重置为默认内容吗？"))) return;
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
    if (ok) {
      setAvatar(DEFAULT_AVATAR);
      setName("");
      setRole("");
      setBio("");
      setDescription("");
      setPhilosophy("");
      setSkills([]);
      setPolishOpen(false);
      setStatus({ text: "已重置为默认内容", variant: "success" });
      toastManager.add({ title: "已重置为默认内容", type: "success" });
    }
  }

  async function handleTogglePolish() {
    if (!philosophy.trim()) {
      setStatus({ text: "请先输入理念内容", variant: "error" });
      return;
    }
    if (!(await ensureLlmSettings())) {
      setStatus({ text: "请先在 API 管理中配置 LLM API", variant: "error" });
      return;
    }
    setPolishOpen((prev) => !prev);
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="font-heading text-2xl font-semibold tracking-tight text-foreground">
          关于管理
        </h1>
        <p className="text-muted-foreground text-sm">编辑个人资料、头像、理念与技能标签。</p>
      </div>

      <form id="about-form" className="flex flex-col gap-6" onSubmit={handleSubmit}>
        {/* Avatar */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">头像</CardTitle>
            <CardDescription>
              前台关于页面左上角显示的头像，建议使用正方形或接近正方形的图片。
            </CardDescription>
            <CardAction>
              <Badge variant="outline">固定位置</Badge>
            </CardAction>
          </CardHeader>
          <CardPanel>
            <AdminImageUploadField
              id="avatar-input"
              previewUrl={avatar}
              placeholderUrl={DEFAULT_AVATAR}
              onChangeUrl={setAvatar}
              endpoint="/api/upload/cover"
              maxSize={AVATAR_IMAGE_MAX_SIZE}
              variant="avatar"
              title="点击更换头像"
              hint="支持 JPG、PNG 格式，最大 5MB"
              removeLabel="恢复默认头像"
              supportsDragDrop={false}
            />
          </CardPanel>
        </Card>

        {/* Basic Info */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">基本信息</CardTitle>
            <CardAction>
              <Badge variant="outline">元数据</Badge>
            </CardAction>
          </CardHeader>
          <CardPanel className="flex flex-col gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field className="w-full">
                <FieldLabel htmlFor="about-name">名字</FieldLabel>
                <Input
                  id="about-name"
                  name="name"
                  type="text"
                  placeholder="显示名称"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
              </Field>

              <Field className="w-full">
                <FieldLabel htmlFor="about-role">角色</FieldLabel>
                <Input
                  id="about-role"
                  name="role"
                  type="text"
                  placeholder="职业身份"
                  value={role}
                  onChange={(event) => setRole(event.target.value)}
                />
              </Field>
            </div>

            <Field className="w-full">
              <FieldLabel htmlFor="about-bio">简介（首页 Hero 使用）</FieldLabel>
              <Textarea
                id="about-bio"
                name="bio"
                rows={2}
                placeholder="简短的个人简介"
                value={bio}
                onChange={(event) => setBio(event.target.value)}
              />
            </Field>

            <Field className="w-full">
              <FieldLabel htmlFor="about-desc">描述（关于页面使用）</FieldLabel>
              <Textarea
                id="about-desc"
                name="description"
                rows={3}
                placeholder="详细的个人描述"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
              />
            </Field>
          </CardPanel>
        </Card>

        {/* Philosophy Markdown */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">理念</CardTitle>
            <CardDescription>支持 Markdown 格式，每段理念之间用空行分隔。</CardDescription>
            <CardAction>
              <Badge variant="outline">Markdown</Badge>
            </CardAction>
          </CardHeader>
          <CardPanel>
            <Field className="w-full gap-3">
              <div className="flex w-full flex-wrap items-center justify-between gap-2">
                <FieldLabel htmlFor="philosophy-content">理念内容</FieldLabel>
                <AdminMarkdownToolbar
                  actions={PHILOSOPHY_TOOLBAR_ACTIONS}
                  onAction={(action) =>
                    applyMarkdownToolbarAction(
                      philosophyRef.current,
                      action,
                      setPhilosophy,
                      "inline-placeholders",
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
                rows={10}
                value={philosophy}
                onValueChange={setPhilosophy}
                placeholder={"在此输入 Markdown 格式的理念内容...\n\n每段之间用空行分隔。"}
                minHeightClassName="min-h-56"
              />

              <AdminAiPolishPanel
                open={polishOpen}
                onOpenChange={setPolishOpen}
                sourceContent={philosophy}
                presets={ABOUT_POLISH_PRESETS}
                customPlaceholder="自定义润色指令，如：用更学术的语气改写（可选）"
                onApply={(polished) => {
                  setPhilosophy(polished);
                  setStatus({ text: "已应用润色结果", variant: "success" });
                  toastManager.add({ title: "已应用润色结果", type: "success" });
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

        {/* Skills */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">技能标签</CardTitle>
            <CardDescription>输入技能名称后按回车添加，点击标签上的 × 移除。</CardDescription>
            <CardAction>
              <Badge variant="outline">标签</Badge>
            </CardAction>
          </CardHeader>
          <CardPanel>
            <Field className="w-full">
              <FieldLabel htmlFor="skill-input">核心能力</FieldLabel>
              <AdminTagInput
                id="skill-input"
                tags={skills}
                onChange={setSkills}
                max={10}
                requireHash={false}
                placeholder="输入技能后按回车添加"
                maxPlaceholder="已达 10 个上限"
                onError={(msg) => setStatus({ text: msg, variant: "error" })}
              />
              <FieldDescription>最多 10 个技能标签</FieldDescription>
            </Field>
          </CardPanel>
        </Card>

        {status && (
          <Alert id="save-status" variant={status.variant}>
            <AlertDescription>{status.text}</AlertDescription>
          </Alert>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" loading={saving}>
            <SaveIcon />
            <span>保存更改</span>
          </Button>
          <Button type="button" id="btn-reset" variant="outline" onClick={() => void handleReset()}>
            重置
          </Button>
        </div>
      </form>
    </div>
  );
}
