import { readFileSync, writeFileSync, existsSync, renameSync, unlinkSync } from "fs";
import { dirname, join } from "path";

export const SENSITIVE_KEYS = ["AI_GATEWAY_API_KEY", "LLM_API_KEY"];

export const CONFIGURABLE_KEYS = [
  "AI_GATEWAY_API_KEY",
  "AI_CHAT_MODEL",
  "LLM_API_KEY",
  "LLM_BASE_URL",
  "LLM_MODEL",
];

function resolveFilePath(filePath?: string): string {
  return filePath ?? join(process.cwd(), ".env");
}

export function readEnvFile(filePath?: string): Map<string, string> {
  const resolved = resolveFilePath(filePath);
  const map = new Map<string, string>();

  if (!existsSync(resolved)) {
    return map;
  }

  const content = readFileSync(resolved, "utf-8");
  const lines = content.split(/\r?\n/);

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed === "" || trimmed.startsWith("#")) {
      continue;
    }

    const eqIndex = trimmed.indexOf("=");
    if (eqIndex === -1) {
      continue;
    }

    const key = trimmed.slice(0, eqIndex).trim();
    let value = trimmed.slice(eqIndex + 1).trim();

    if (value.startsWith('"') && value.endsWith('"') && value.length >= 2) {
      value = value.slice(1, -1).replace(/\\(["\\])/g, "$1");
    }

    map.set(key, value);
  }

  return map;
}

function formatEnvValue(key: string, value: string): string {
  if (/[\r\n\0]/.test(value)) {
    throw new Error(`配置项 ${key} 包含非法换行或空字符`);
  }
  if (/[\s#"']/.test(value)) {
    return `"${value.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;
  }
  return value;
}

export function writeEnvFile(updates: Record<string, string>, filePath?: string): void {
  const resolved = resolveFilePath(filePath);
  const formatted = new Map<string, string>();
  for (const [key, value] of Object.entries(updates)) {
    formatted.set(key, formatEnvValue(key, value));
  }

  const existingKeys = new Set<string>();
  let lines: string[] = [];

  if (existsSync(resolved)) {
    const content = readFileSync(resolved, "utf-8");
    lines = content.split(/\r?\n/);
  }

  const updatedLines = lines.map((line) => {
    const trimmed = line.trim();
    if (trimmed === "" || trimmed.startsWith("#")) {
      return line;
    }

    const eqIndex = trimmed.indexOf("=");
    if (eqIndex === -1) {
      return line;
    }

    const key = trimmed.slice(0, eqIndex).trim();
    if (formatted.has(key)) {
      existingKeys.add(key);
      return `${key}=${formatted.get(key)}`;
    }

    return line;
  });

  for (const [key, serialized] of formatted) {
    if (!existingKeys.has(key)) {
      updatedLines.push(`${key}=${serialized}`);
    }
  }

  const result = updatedLines.join("\n");
  const tempPath = join(
    dirname(resolved),
    `.env.tmp.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}`,
  );
  try {
    writeFileSync(tempPath, result, "utf-8");
    renameSync(tempPath, resolved);
  } catch (error) {
    try {
      unlinkSync(tempPath);
    } catch {}
    throw error;
  }

  for (const [key, value] of Object.entries(updates)) {
    process.env[key] = value;
  }
}

export function maskSensitiveValues(values: Record<string, string>): Record<string, string> {
  const result: Record<string, string> = {};

  for (const [key, value] of Object.entries(values)) {
    if (SENSITIVE_KEYS.includes(key)) {
      result[key] = value ? "true" : "false";
    } else {
      result[key] = value;
    }
  }

  return result;
}
