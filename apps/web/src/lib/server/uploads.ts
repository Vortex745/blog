import { mkdir, readdir, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { readServerEnv } from "@blog/core";
import { uploadImageFilenameSchema } from "@blog/core";

function getUploadDir(): string {
  const configured = readServerEnv("UPLOAD_DIR");
  if (configured) return configured;
  return join(process.cwd(), "public", "uploads");
}

export async function readUploadsSummary(): Promise<{ fileCount: number; totalBytes: number }> {
  try {
    const uploadDir = getUploadDir();
    const entries = await readdir(uploadDir, { withFileTypes: true });
    const files = entries.filter((entry) => entry.isFile());
    const infos = await Promise.all(
      files.map((entry) => stat(join(uploadDir, entry.name)).catch(() => null)),
    );
    let fileCount = 0;
    let totalBytes = 0;
    for (const info of infos) {
      if (info) {
        fileCount += 1;
        totalBytes += info.size;
      }
    }
    return { fileCount, totalBytes };
  } catch {
    return { fileCount: 0, totalBytes: 0 };
  }
}

export const MAX_IMAGE_SIZE = 32 * 1024 * 1024;
export const ACCEPTED_IMAGE_TYPES = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/gif", "gif"],
  ["image/webp", "webp"],
  ["image/bmp", "bmp"],
  ["image/tiff", "tiff"],
]);

function matchesImageMagic(bytes: Uint8Array, mimeType: string): boolean {
  if (bytes.length < 4) return false;
  switch (mimeType) {
    case "image/png":
      return (
        bytes.length >= 8 &&
        bytes[0] === 0x89 &&
        bytes[1] === 0x50 &&
        bytes[2] === 0x4e &&
        bytes[3] === 0x47
      );
    case "image/jpeg":
      return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    case "image/gif":
      return (
        bytes.length >= 6 &&
        bytes[0] === 0x47 &&
        bytes[1] === 0x49 &&
        bytes[2] === 0x46 &&
        bytes[3] === 0x38 &&
        (bytes[4] === 0x37 || bytes[4] === 0x39) &&
        bytes[5] === 0x61
      );
    case "image/webp":
      return (
        bytes.length >= 12 &&
        bytes[0] === 0x52 &&
        bytes[1] === 0x49 &&
        bytes[2] === 0x46 &&
        bytes[3] === 0x46 &&
        bytes[8] === 0x57 &&
        bytes[9] === 0x45 &&
        bytes[10] === 0x42 &&
        bytes[11] === 0x50
      );
    case "image/bmp":
      return bytes[0] === 0x42 && bytes[1] === 0x4d;
    case "image/tiff":
      return (
        (bytes[0] === 0x49 && bytes[1] === 0x49 && bytes[2] === 0x2a && bytes[3] === 0x00) ||
        (bytes[0] === 0x4d && bytes[1] === 0x4d && bytes[2] === 0x00 && bytes[3] === 0x2a)
      );
    default:
      return false;
  }
}

export function validateImageFile(file: File) {
  if (!ACCEPTED_IMAGE_TYPES.has(file.type)) {
    return "仅支持 JPG、PNG、GIF、WebP、BMP、TIFF 格式";
  }

  if (file.size > MAX_IMAGE_SIZE) {
    return "文件大小不能超过 32MB";
  }

  return "";
}

export async function saveUploadedImage(file: File, _bucket: string, bytes?: Buffer) {
  const uploadDir = getUploadDir();
  await mkdir(uploadDir, { recursive: true });

  const extension = ACCEPTED_IMAGE_TYPES.get(file.type) || "jpg";
  const filename = `${Date.now()}-${crypto.randomUUID()}.${extension}`;
  const destPath = join(uploadDir, filename);

  const payload = bytes ?? Buffer.from(await file.arrayBuffer());
  await writeFile(destPath, payload);

  const url = `/uploads/${filename}`;

  return {
    url,
    display_url: url,
    thumb_url: url,
    medium_url: url,
    filename,
    size: file.size,
    type: file.type,
    width: 0,
    height: 0,
    delete_url: "",
  };
}

export async function readImageFormData(request: Request) {
  const formData = await request.formData();
  const file = formData.get("image");

  if (!(file instanceof File)) {
    return { error: "请通过 image 字段上传图片文件" } as const;
  }

  const validationError = validateImageFile(file);
  if (validationError) return { error: validationError } as const;

  const parsedFilename = uploadImageFilenameSchema.safeParse(file.name);
  if (!parsedFilename.success) {
    return { error: "图片文件名无效" } as const;
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  if (!matchesImageMagic(bytes, file.type)) {
    return { error: "文件内容与图片格式不匹配" } as const;
  }

  return { file, filename: parsedFilename.data, bytes } as const;
}
