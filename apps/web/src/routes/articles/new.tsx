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

export const Route = createFileRoute("/articles/new")({
  head: () => buildHead({ title: "子衿的个人博客网站", description: "生成新文章 Markdown 模板" }),
  component: ArticleNewPage,
});

function ArticleNewPage() {
  const [title, setTitle] = useState("新的文章");
  const [slug, setSlug] = useState("new-article");
  const [description, setDescription] = useState("写下这篇文章的核心内容。");
  const [date, setDate] = useState(getTodayIsoDate);
  const [tags, setTags] = useState("随笔, 技术");
  const [body, setBody] = useState("## 小标题\n\n从这里开始写正文。");

  const output = useMemo(() => {
    const parsedTags = parseCsvTags(tags);
    return `---\ntitle: ${quoteYamlString(title)}\ndescription: ${quoteYamlString(description)}\ndate: ${date}\ntags: [${parsedTags.map(quoteYamlString).join(", ")}]\nfeatured: false\n---\n\n${body}\n`;
  }, [title, description, date, tags, body]);

  return (
    <AuthoringScaffold
      backTo="/articles"
      backLabel="返回文章"
      badge="NEW WRITING"
      title="添加文章"
      lead={
        <>
          填写后复制右侧内容，新建到{" "}
          <code className="rounded bg-muted px-1.5 py-0.5 text-xs">
            src/content/articles/{slug || "your-slug"}.md
          </code>{" "}
          即可。
        </>
      }
      formId="article-form"
      outputLabel="Markdown"
      outputId="article-output"
      output={output}
      copiedMessage="已复制。请保存到 src/content/articles/ 对应文件。"
    >
      <Field className="w-full">
        <FieldLabel htmlFor="article-new-title">标题</FieldLabel>
        <Input
          id="article-new-title"
          name="title"
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
        />
      </Field>
      <Field className="w-full">
        <FieldLabel htmlFor="article-new-slug">Slug</FieldLabel>
        <Input
          id="article-new-slug"
          name="slug"
          type="text"
          value={slug}
          onChange={(e) => setSlug(e.target.value)}
          required
        />
      </Field>
      <Field className="w-full">
        <FieldLabel htmlFor="article-new-desc">摘要</FieldLabel>
        <Textarea
          id="article-new-desc"
          name="description"
          rows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          required
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field className="w-full">
          <FieldLabel htmlFor="article-new-date">日期</FieldLabel>
          <Input
            id="article-new-date"
            name="date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            required
          />
        </Field>
        <Field className="w-full">
          <FieldLabel htmlFor="article-new-tags">标签（逗号分隔）</FieldLabel>
          <Input
            id="article-new-tags"
            name="tags"
            type="text"
            value={tags}
            onChange={(e) => setTags(e.target.value)}
          />
        </Field>
      </div>
      <Field className="w-full">
        <FieldLabel htmlFor="article-new-body">正文</FieldLabel>
        <Textarea
          id="article-new-body"
          name="body"
          rows={8}
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
      </Field>
    </AuthoringScaffold>
  );
}
