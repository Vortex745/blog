import { mkdir, readdir, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { readServerEnv } from "@blog/core";
import { uploadImageFilenameSchema } from "@blog/core";

// ── Local Storage Configuration ───────────────────────────────────────
// UPLOAD_DIR env var overrides the default path (useful for Docker/custom mounts)
const UPLOAD_DIR_ENV = readServerEnv("UPLOAD_DIR");

/** Absolute path to the uploads directory (defaults to <cwd>/public/uploads). */
function getUploadDir(): string {
  if (UPLOAD_DIR_ENV) return UPLOAD_DIR_ENV;
  // Use robust absolute path resolution based on the process working directory
  return join(process.cwd(), "public", "uploads");
}

/** Count and total byte size of files currently stored in the uploads directory. */
export async function readUploadsSummary(): Promise<{ fileCount: number; totalBytes: number }> {
  try {
    const uploadDir = getUploadDir();
    const entries = await readdir(uploadDir, { withFileTypes: true });
    let fileCount = 0;
    let totalBytes = 0;
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const info = await stat(join(uploadDir, entry.name)).catch(() => null);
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

// ── Validation ───────────────────────────────────────────────────────
export const MAX_IMAGE_SIZE = 32 * 1024 * 1024; // 32 MB
export const ACCEPTED_IMAGE_TYPES = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/gif", "gif"],
  ["image/webp", "webp"],
  ["image/bmp", "bmp"],
  ["image/tiff", "tiff"],
]);

// ── JSON Response Helper ─────────────────────────────────────────────
export function validateImageFile(file: File) {
  if (!ACCEPTED_IMAGE_TYPES.has(file.type)) {
    return "仅支持 JPG、PNG、GIF、WebP、BMP、TIFF 格式";
  }

  if (file.size > MAX_IMAGE_SIZE) {
    return "文件大小不能超过 32MB";
  }

  return "";
}

// ── Save to Local Disk ────────────────────────────────────────────────
export async function saveUploadedImage(file: File, _bucket: string) {
  const uploadDir = getUploadDir();

  // Ensure uploads directory exists
  await mkdir(uploadDir, { recursive: true });

  const extension = ACCEPTED_IMAGE_TYPES.get(file.type) || "jpg";
  const filename = `${Date.now()}-${crypto.randomUUID()}.${extension}`;
  const destPath = join(uploadDir, filename);

  const arrayBuffer = await file.arrayBuffer();
  await writeFile(destPath, Buffer.from(arrayBuffer));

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

// ── Read & Validate Form Data ────────────────────────────────────────
export async function readImageFormData(request: Request) {
  const formData = await request.formData();
  const file = formData.get("image");

  if (!(file instanceof File)) {
    return { error: "请通过 image 字段上传图片文件" } as const;
  }

  const validationError = validateImageFile(file);
  if (validationError) return { error: validationError } as const;

  // 非 File 字段（文件名字符串）在入口经 zod 定型；MIME/大小检查留在上面。
  const parsedFilename = uploadImageFilenameSchema.safeParse(file.name);
  if (!parsedFilename.success) {
    return { error: "图片文件名无效" } as const;
  }

  return { file, filename: parsedFilename.data } as const;
}
