import { createFileRoute } from "@tanstack/react-router";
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
  const [tags, setTags] = useState("Astro, TypeScript");
  const [githubUrl, setGithubUrl] = useState("");
  const [demoUrl, setDemoUrl] = useState("");
  const [body, setBody] = useState("## 项目简介\n\n描述项目目标、技术栈和关键功能。");
  const [copyStatus, setCopyStatus] = useState("");

  const output = useMemo(() => {
    const parsedTags = parseTags(tags);
    return `---\ntitle: ${quote(title)}\ndescription: ${quote(description)}\ndate: ${date}\ntags: [${parsedTags.map(quote).join(", ")}]\n${optionalUrlLine("githubUrl", githubUrl.trim())}${optionalUrlLine("demoUrl", demoUrl.trim())}featured: false\n---\n\n${body}\n`;
  }, [title, description, date, tags, githubUrl, demoUrl, body]);

  async function copyOutput() {
    if (!output) return;
    await navigator.clipboard.writeText(output);
    setCopyStatus("已复制。请保存到 src/content/projects/ 对应文件。");
  }

  return (
    <section className="section-dark min-h-[100dvh] px-5 py-16 md:py-24">
      <div className="mx-auto grid max-w-[1120px] gap-8 lg:grid-cols-[0.9fr_1.1fr]">
        <div>
          <a href="/projects" className="pill-link pill-link-dark mb-8 inline-flex">
            ← 返回项目
          </a>
          <p className="eyebrow mb-3 text-[var(--color-bright-blue)]">New Project</p>
          <h1 className="display-hero text-white">添加项目</h1>
          <p className="body-text mt-4 text-white/60">
            填写后复制右侧内容，新建到 <code>src/content/projects/你的-slug.md</code>。GitHub 和
            Demo 可以留空。
          </p>
        </div>

        <div className="dark-card">
          <form
            id="project-form"
            className="content-form content-form-dark space-y-5"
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
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="content-field">
                <span>GitHub 地址</span>
                <input
                  name="githubUrl"
                  type="url"
                  placeholder="https://github.com/..."
                  value={githubUrl}
                  onChange={(e) => setGithubUrl(e.target.value)}
                />
              </label>
              <label className="content-field">
                <span>Demo 地址</span>
                <input
                  name="demoUrl"
                  type="url"
                  placeholder="https://..."
                  value={demoUrl}
                  onChange={(e) => setDemoUrl(e.target.value)}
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

          <div className="mt-8 rounded-[20px] bg-white/[0.06] p-4">
            <div className="mb-3 flex items-center justify-between gap-3">
              <p className="eyebrow text-white/55">Markdown</p>
              <button
                id="copy-output"
                className="filter-chip-dark"
                type="button"
                onClick={copyOutput}
              >
                复制
              </button>
            </div>
            <pre className="content-output content-output-dark">
              <code id="project-output">{output}</code>
            </pre>
            <p id="copy-status" className="micro-text mt-3 text-white/55" aria-live="polite">
              {copyStatus}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
