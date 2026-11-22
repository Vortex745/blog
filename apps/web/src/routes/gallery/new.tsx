import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { buildHead } from "../../lib/seo";

export const Route = createFileRoute("/gallery/new")({
  head: () => buildHead({ title: "子衿的个人博客网站", description: "生成新图片配置" }),
  component: GalleryNewPage,
});

const today = new Date().toISOString().slice(0, 10);

function quote(value: string) {
  return `"${value.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;
}

function GalleryNewPage() {
  const [src, setSrc] = useState(
    "https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?w=900&auto=format&fit=crop",
  );
  const [alt, setAlt] = useState("新的图片");
  const [date, setDate] = useState(today);
  const [description, setDescription] = useState("写下这张图片的背景或情绪。");
  const [copyStatus, setCopyStatus] = useState("");

  const output = useMemo(() => {
    return `{ src: ${quote(src)}, alt: ${quote(alt)}, date: ${quote(date)}, description: ${quote(description)} },`;
  }, [src, alt, date, description]);

  async function copyOutput() {
    if (!output) return;
    await navigator.clipboard.writeText(output);
    setCopyStatus("已复制。请追加到 src/pages/gallery/index.astro 的 images 数组。");
  }

  return (
    <section className="section-light min-h-[100dvh] px-5 py-16 md:py-24">
      <div className="mx-auto grid max-w-[1120px] gap-8 lg:grid-cols-[0.9fr_1.1fr]">
        <div>
          <a href="/gallery" className="pill-link mb-8 inline-flex">
            ← 返回图片
          </a>
          <p className="eyebrow mb-3 text-[var(--color-link-blue)]">New Image</p>
          <h1 className="display-hero text-[var(--color-near-black)]">添加图片</h1>
          <p className="body-text mt-4 text-[var(--color-text-secondary)]">
            当前图片列表写在 <code>src/pages/gallery/index.astro</code>。填写后复制右侧对象，追加到{" "}
            <code>images</code> 数组即可。
          </p>
        </div>

        <div className="apple-card">
          <form
            id="image-form"
            className="content-form space-y-5"
            onSubmit={(event) => event.preventDefault()}
          >
            <label className="content-field">
              <span>图片地址</span>
              <input
                name="src"
                type="url"
                value={src}
                onChange={(e) => setSrc(e.target.value)}
                required
              />
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="content-field">
                <span>标题 / Alt</span>
                <input
                  name="alt"
                  type="text"
                  value={alt}
                  onChange={(e) => setAlt(e.target.value)}
                  required
                />
              </label>
              <label className="content-field">
                <span>日期</span>
                <input
                  name="date"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </label>
            </div>
            <label className="content-field">
              <span>描述</span>
              <textarea
                name="description"
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </label>
          </form>

          <div className="mt-8 rounded-[20px] bg-black/[0.04] p-4 dark:bg-white/[0.06]">
            <div className="mb-3 flex items-center justify-between gap-3">
              <p className="eyebrow text-[var(--color-text-secondary)]">Image Object</p>
              <button id="copy-output" className="filter-chip" type="button" onClick={copyOutput}>
                复制
              </button>
            </div>
            <pre className="content-output">
              <code id="image-output">{output}</code>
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
