import { createFileRoute } from "@tanstack/react-router";
import { Field, FieldLabel } from "@blog/ui/ui/field";
import { Input } from "@blog/ui/ui/input";
import { Textarea } from "@blog/ui/ui/textarea";
import { useMemo, useState } from "react";
import {
  AuthoringScaffold,
  getTodayIsoDate,
  parseCsvTags,
  quoteYamlString,
} from "../../components/content/AuthoringScaffold";
import { buildHead } from "../../lib/seo";

export const Route = createFileRoute("/projects/new")({
  head: () => buildHead({ title: "子衿的个人博客网站", description: "生成新项目 Markdown 模板" }),
  component: ProjectNewPage,
});

function optionalUrlLine(key: string, value: string) {
  return value ? `${key}: ${quoteYamlString(value)}\n` : "";
}

function ProjectNewPage() {
  const [title, setTitle] = useState("新的项目");
  const [slug, setSlug] = useState("new-project");
  const [description, setDescription] = useState("写下这个项目解决的问题。");
  const [date, setDate] = useState(getTodayIsoDate);
  const [tags, setTags] = useState("TanStack, TypeScript");
  const [githubUrl, setGithubUrl] = useState("");
  const [demoUrl, setDemoUrl] = useState("");
  const [body, setBody] = useState("## 项目简介\n\n描述项目目标、技术栈和关键功能。");

  const output = useMemo(() => {
    const parsedTags = parseCsvTags(tags);
    return `---\ntitle: ${quoteYamlString(title)}\ndescription: ${quoteYamlString(description)}\ndate: ${date}\ntags: [${parsedTags.map(quoteYamlString).join(", ")}]\n${optionalUrlLine("githubUrl", githubUrl.trim())}${optionalUrlLine("demoUrl", demoUrl.trim())}featured: false\n---\n\n${body}\n`;
  }, [title, description, date, tags, githubUrl, demoUrl, body]);

  return (
    <AuthoringScaffold
      backTo="/projects"
      backLabel="返回项目"
      badge="NEW PROJECT"
      title="添加项目"
      lead={
        <>
          填写后复制右侧内容，新建到{" "}
          <code className="rounded bg-muted px-1.5 py-0.5 text-xs">
            src/content/projects/{slug || "your-slug"}.md
          </code>{" "}
          。GitHub 和 Demo 可以留空。
        </>
      }
      formId="project-form"
      outputLabel="Markdown"
      outputId="project-output"
      output={output}
      copiedMessage="已复制。请保存到 src/content/projects/ 对应文件。"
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
    </AuthoringScaffold>
  );
}
