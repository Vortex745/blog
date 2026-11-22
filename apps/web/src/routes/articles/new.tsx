import { createFileRoute } from "@tanstack/react-router";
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
  const [copyStatus, setCopyStatus] = useState("");

  const output = useMemo(() => {
    const parsedTags = parseTags(tags);
    return `---\ntitle: ${quote(title)}\ndescription: ${quote(description)}\ndate: ${date}\ntags: [${parsedTags.map(quote).join(", ")}]\nfeatured: false\n---\n\n${body}\n`;
  }, [title, description, date, tags, body]);

  async function copyOutput() {
    if (!output) return;
    await navigator.clipboard.writeText(output);
    setCopyStatus("已复制。请保存到 src/content/articles/ 对应文件。");
  }

  return (
    <section className="section-light min-h-[100dvh] px-5 py-16 md:py-24">
      <div className="mx-auto grid max-w-[1120px] gap-8 lg:grid-cols-[0.9fr_1.1fr]">
        <div>
          <a href="/articles" className="pill-link mb-8 inline-flex">
            ← 返回文章
          </a>
          <p className="eyebrow mb-3 text-[var(--color-link-blue)]">New Writing</p>
          <h1 className="display-hero text-[var(--color-near-black)]">添加文章</h1>
          <p className="body-text mt-4 text-[var(--color-text-secondary)]">
            当前站点是静态内容集合。填写后复制右侧内容，新建到{" "}
            <code>src/content/articles/你的-slug.md</code> 即可。
          </p>
        </div>

        <div className="apple-card">
          <form
            id="article-form"
            className="content-form space-y-5"
            onSubmit={(event) => event.preventDefault()}
          >
            <label className="content-field">
              <span>标题</span>
              <input
                name="title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </label>
            <label className="content-field">
              <span>Slug</span>
              <input
                name="slug"
                type="text"
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                required
              />
            </label>
            <label className="content-field">
              <span>摘要</span>
              <textarea
                name="description"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                required
              />
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="content-field">
                <span>日期</span>
                <input
                  name="date"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  required
                />
              </label>
              <label className="content-field">
                <span>标签（逗号分隔）</span>
                <input
                  name="tags"
                  type="text"
                  value={tags}
                  onChange={(e) => setTags(e.target.value)}
                />
              </label>
            </div>
            <label className="content-field">
              <span>正文</span>
              <textarea
                name="body"
                rows={8}
                value={body}
                onChange={(e) => setBody(e.target.value)}
              />
            </label>
          </form>

          <div className="mt-8 rounded-[20px] bg-black/[0.04] p-4 dark:bg-white/[0.06]">
            <div className="mb-3 flex items-center justify-between gap-3">
              <p className="eyebrow text-[var(--color-text-secondary)]">Markdown</p>
              <button id="copy-output" className="filter-chip" type="button" onClick={copyOutput}>
                复制
              </button>
            </div>
            <pre className="content-output">
              <code id="article-output">{output}</code>
            </pre>
            <p
              id="copy-status"
              className="micro-text mt-3 text-[var(--color-text-secondary)]"
              aria-live="polite"
            >
              {copyStatus}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
