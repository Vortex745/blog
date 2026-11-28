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
  const { copyToClipboard, isCopied } = useCopyToClipboard();

  const output = useMemo(() => {
    return `{ src: ${quote(src)}, alt: ${quote(alt)}, date: ${quote(date)}, description: ${quote(description)} },`;
  }, [src, alt, date, description]);

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:py-14">
      <div className="grid gap-8 lg:grid-cols-[0.85fr_1.15fr]">
        <div className="flex min-w-0 flex-col items-start gap-4">
          <Button variant="outline" size="sm" render={<Link to="/gallery" />}>
            <ArrowLeftIcon />
            <span>返回图片</span>
          </Button>
          <Badge variant="outline">NEW IMAGE</Badge>
          <h1 className="font-heading text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
            添加图片
          </h1>
          <p className="text-muted-foreground text-sm leading-relaxed">
            填写后复制右侧对象，可在后台图库导入或追加到配置中。
          </p>
        </div>

        <Card className="min-w-0">
          <CardPanel className="flex min-w-0 flex-col gap-6 p-6">
            <form
              id="image-form"
              className="flex flex-col gap-4"
              onSubmit={(event) => event.preventDefault()}
            >
              <Field className="w-full">
                <FieldLabel htmlFor="gallery-new-src">图片地址</FieldLabel>
                <Input
                  id="gallery-new-src"
                  name="src"
                  type="url"
                  value={src}
                  onChange={(e) => setSrc(e.target.value)}
                  required
                />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field className="w-full">
                  <FieldLabel htmlFor="gallery-new-alt">标题 / Alt</FieldLabel>
                  <Input
                    id="gallery-new-alt"
                    name="alt"
                    type="text"
                    value={alt}
                    onChange={(e) => setAlt(e.target.value)}
                    required
                  />
                </Field>
                <Field className="w-full">
                  <FieldLabel htmlFor="gallery-new-date">日期</FieldLabel>
                  <Input
                    id="gallery-new-date"
                    name="date"
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </Field>
              </div>
              <Field className="w-full">
                <FieldLabel htmlFor="gallery-new-desc">描述</FieldLabel>
                <Textarea
                  id="gallery-new-desc"
                  name="description"
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </Field>
            </form>

            <Frame className="min-w-0">
              <FramePanel className="flex min-w-0 flex-col gap-3 p-4">
                <div className="flex items-center justify-between gap-3">
                  <span className="font-mono font-medium text-xs text-muted-foreground uppercase">
                    Image Object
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
                  <code id="image-output">{output}</code>
                </pre>
                <p id="copy-status" className="text-muted-foreground text-xs" aria-live="polite">
                  {isCopied ? "已复制配置片段。" : ""}
                </p>
              </FramePanel>
            </Frame>
          </CardPanel>
        </Card>
      </div>
    </div>
  );
}
