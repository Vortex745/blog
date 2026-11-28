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

export const Route = createFileRoute("/articles/new")({
  head: () => buildHead({ title: "子衿的个人博客网站", description: "生成新文章 Markdown 模板" }),
  component: ArticleNewPage,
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

function ArticleNewPage() {
  const [title, setTitle] = useState("新的文章");
  const [slug, setSlug] = useState("new-article");
  const [description, setDescription] = useState("写下这篇文章的核心内容。");
  const [date, setDate] = useState(today);
  const [tags, setTags] = useState("随笔, 技术");
  const [body, setBody] = useState("## 小标题\n\n从这里开始写正文。");
  const { copyToClipboard, isCopied } = useCopyToClipboard();

  const output = useMemo(() => {
    const parsedTags = parseTags(tags);
    return `---\ntitle: ${quote(title)}\ndescription: ${quote(description)}\ndate: ${date}\ntags: [${parsedTags.map(quote).join(", ")}]\nfeatured: false\n---\n\n${body}\n`;
  }, [title, description, date, tags, body]);

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:py-14">
      <div className="grid gap-8 lg:grid-cols-[0.85fr_1.15fr]">
        <div className="flex min-w-0 flex-col items-start gap-4">
          <Button variant="outline" size="sm" render={<Link to="/articles" />}>
            <ArrowLeftIcon />
            <span>返回文章</span>
          </Button>
          <Badge variant="outline">NEW WRITING</Badge>
          <h1 className="font-heading text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
            添加文章
          </h1>
          <p className="text-muted-foreground text-sm leading-relaxed">
            填写后复制右侧内容，新建到{" "}
            <code className="rounded bg-muted px-1.5 py-0.5 text-xs">
              src/content/articles/{slug || "your-slug"}.md
            </code>{" "}
            即可。
          </p>
        </div>

        <Card className="min-w-0">
          <CardPanel className="flex min-w-0 flex-col gap-6 p-6">
            <form
              id="article-form"
              className="flex flex-col gap-4"
              onSubmit={(event) => event.preventDefault()}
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
                  <code id="article-output">{output}</code>
                </pre>
                <p id="copy-status" className="text-muted-foreground text-xs" aria-live="polite">
                  {isCopied ? "已复制。请保存到 src/content/articles/ 对应文件。" : ""}
                </p>
              </FramePanel>
            </Frame>
          </CardPanel>
        </Card>
      </div>
    </div>
  );
}
