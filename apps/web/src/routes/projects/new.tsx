import { Link, createFileRoute } from "@tanstack/react-router";
import { useCopyToClipboard } from "@blog/ui";
import { Badge } from "@blog/ui/ui/badge";
import { Button } from "@blog/ui/ui/button";
import { Card, CardPanel } from "@blog/ui/ui/card";
import { Field, FieldLabel } from "@blog/ui/ui/field";
import { Frame, FramePanel } from "@blog/ui/ui/frame";
import { Input } from "@blog/ui/ui/input";
import { Textarea } from "@blog/ui/ui/textarea";
import { ArrowLeftIcon, CheckIcon, CopyIcon } from "@blog/ui/icons";
import { useMemo, useState } from "react";
import { buildHead } from "../../lib/seo";

export const Route = createFileRoute("/projects/new")({
  head: () => buildHead({ title: "子衿的个人博客网站", description: "生成新项目 Markdown 模板" }),
  component: ProjectNewPage,
});

const today = new Date().toISOString().slice(0, 10);

function quote(value: string) {
  return `"${value.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;
}

function parseTags(value: string) {
  return value
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);
}

function optionalUrlLine(key: string, value: string) {
  return value ? `${key}: ${quote(value)}\n` : "";
}

function ProjectNewPage() {
  const [title, setTitle] = useState("新的项目");
  const [slug, setSlug] = useState("new-project");
  const [description, setDescription] = useState("写下这个项目解决的问题。");
  const [date, setDate] = useState(today);
  const [tags, setTags] = useState("TanStack, TypeScript");
  const [githubUrl, setGithubUrl] = useState("");
  const [demoUrl, setDemoUrl] = useState("");
  const [body, setBody] = useState("## 项目简介\n\n描述项目目标、技术栈和关键功能。");
  const { copyToClipboard, isCopied } = useCopyToClipboard();

  const output = useMemo(() => {
    const parsedTags = parseTags(tags);
    return `---\ntitle: ${quote(title)}\ndescription: ${quote(description)}\ndate: ${date}\ntags: [${parsedTags.map(quote).join(", ")}]\n${optionalUrlLine("githubUrl", githubUrl.trim())}${optionalUrlLine("demoUrl", demoUrl.trim())}featured: false\n---\n\n${body}\n`;
  }, [title, description, date, tags, githubUrl, demoUrl, body]);

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:py-14">
      <div className="grid gap-8 lg:grid-cols-[0.85fr_1.15fr]">
        <div className="flex min-w-0 flex-col items-start gap-4">
          <Button variant="outline" size="sm" render={<Link to="/projects" />}>
            <ArrowLeftIcon />
            <span>返回项目</span>
          </Button>
          <Badge variant="outline">NEW PROJECT</Badge>
          <h1 className="font-heading text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
            添加项目
          </h1>
          <p className="text-muted-foreground text-sm leading-relaxed">
            填写后复制右侧内容，新建到{" "}
            <code className="rounded bg-muted px-1.5 py-0.5 text-xs">
              src/content/projects/{slug || "your-slug"}.md
            </code>{" "}
            。GitHub 和 Demo 可以留空。
          </p>
        </div>

        <Card className="min-w-0">
          <CardPanel className="flex min-w-0 flex-col gap-6 p-6">
            <form
              id="project-form"
              className="flex flex-col gap-4"
              onSubmit={(event) => event.preventDefault()}
            >
              <Field className="w-full">
                <FieldLabel htmlFor="project-new-title">标题</FieldLabel>
                <Input
                  id="project-new-title"
                  name="title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                />
              </Field>
              <Field className="w-full">
                <FieldLabel htmlFor="project-new-slug">Slug</FieldLabel>
                <Input
                  id="project-new-slug"
                  name="slug"
                  type="text"
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  required
                />
              </Field>
              <Field className="w-full">
                <FieldLabel htmlFor="project-new-desc">摘要</FieldLabel>
                <Textarea
                  id="project-new-desc"
                  name="description"
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  required
                />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field className="w-full">
                  <FieldLabel htmlFor="project-new-date">日期</FieldLabel>
                  <Input
                    id="project-new-date"
                    name="date"
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    required
                  />
                </Field>
                <Field className="w-full">
                  <FieldLabel htmlFor="project-new-tags">标签（逗号分隔）</FieldLabel>
                  <Input
                    id="project-new-tags"
                    name="tags"
                    type="text"
                    value={tags}
                    onChange={(e) => setTags(e.target.value)}
                  />
                </Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field className="w-full">
                  <FieldLabel htmlFor="project-new-github">GitHub 地址</FieldLabel>
                  <Input
                    id="project-new-github"
                    name="githubUrl"
                    type="url"
                    placeholder="https://github.com/..."
                    value={githubUrl}
                    onChange={(e) => setGithubUrl(e.target.value)}
                  />
                </Field>
                <Field className="w-full">
                  <FieldLabel htmlFor="project-new-demo">Demo 地址</FieldLabel>
                  <Input
                    id="project-new-demo"
                    name="demoUrl"
                    type="url"
                    placeholder="https://..."
                    value={demoUrl}
                    onChange={(e) => setDemoUrl(e.target.value)}
                  />
                </Field>
              </div>
              <Field className="w-full">
                <FieldLabel htmlFor="project-new-body">正文</FieldLabel>
                <Textarea
                  id="project-new-body"
                  name="body"
                  rows={8}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                />
              </Field>
            </form>

            <Frame className="min-w-0">
              <FramePanel className="flex min-w-0 flex-col gap-3 p-4">
                <div className="flex items-center justify-between gap-3">
                  <span className="font-mono font-medium text-xs text-muted-foreground uppercase">
                    Markdown
                  </span>
                  <Button
                    id="copy-output"
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => copyToClipboard(output)}
                  >
                    {isCopied ? (
                      <CheckIcon className="size-3.5" />
                    ) : (
                      <CopyIcon className="size-3.5" />
                    )}
                    <span>{isCopied ? "已复制" : "复制"}</span>
                  </Button>
                </div>
                <pre className="overflow-x-auto rounded-lg border bg-muted/40 p-3 font-mono text-xs text-foreground">
                  <code id="project-output">{output}</code>
                </pre>
                <p id="copy-status" className="text-muted-foreground text-xs" aria-live="polite">
                  {isCopied ? "已复制。请保存到 src/content/projects/ 对应文件。" : ""}
                </p>
              </FramePanel>
            </Frame>
          </CardPanel>
        </Card>
      </div>
    </div>
  );
}
