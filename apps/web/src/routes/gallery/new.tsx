import { createFileRoute } from "@tanstack/react-router";
import { Field, FieldLabel } from "@blog/ui/ui/field";
import { Input } from "@blog/ui/ui/input";
import { Textarea } from "@blog/ui/ui/textarea";
import { useMemo, useState } from "react";
import {
  AuthoringScaffold,
  getTodayIsoDate,
  quoteYamlString,
} from "../../components/content/AuthoringScaffold";
import { buildHead } from "../../lib/seo";

export const Route = createFileRoute("/gallery/new")({
  head: () => buildHead({ title: "子衿的个人博客网站", description: "生成新图片配置" }),
  component: GalleryNewPage,
});

function GalleryNewPage() {
  const [src, setSrc] = useState(
    "https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?w=900&auto=format&fit=crop",
  );
  const [alt, setAlt] = useState("新的图片");
  const [date, setDate] = useState(getTodayIsoDate);
  const [description, setDescription] = useState("写下这张图片的背景或情绪。");

  const output = useMemo(
    () =>
      `{ src: ${quoteYamlString(src)}, alt: ${quoteYamlString(alt)}, date: ${quoteYamlString(date)}, description: ${quoteYamlString(description)} },`,
    [src, alt, date, description],
  );

  return (
    <AuthoringScaffold
      backTo="/gallery"
      backLabel="返回图片"
      badge="NEW IMAGE"
      title="添加图片"
      lead="填写后复制右侧对象，可在后台图库导入或追加到配置中。"
      formId="image-form"
      outputLabel="Image Object"
      outputId="image-output"
      output={output}
      copiedMessage="已复制配置片段。"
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
    </AuthoringScaffold>
  );
}
