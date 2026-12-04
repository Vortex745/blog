import { useRef, useState, type ChangeEvent, type KeyboardEvent } from "react";
import { useUndoableText } from "../../lib/admin-undo";
import { validateImageUrl } from "../../scripts/admin-upload";
import type { StatusBanner } from "./useAdminResource";

export function useImageUrlValidator(successMessage: string) {
  const seqRef = useRef(0);
  const urlField = useUndoableText("");
  const [previewSrc, setPreviewSrc] = useState("");
  const [validating, setValidating] = useState(false);
  const [valid, setValid] = useState(false);
  const [badgeText, setBadgeText] = useState("");
  const [status, setStatus] = useState<StatusBanner | null>(null);

  function clearValidation() {
    seqRef.current += 1;
    setValidating(false);
    setValid(false);
    setPreviewSrc("");
    setBadgeText("");
    setStatus(null);
  }

  function resetAll(nextStatus: StatusBanner | null = null) {
    urlField.reset("");
    clearValidation();
    if (nextStatus) setStatus(nextStatus);
  }

  async function validate() {
    const trimmed = urlField.getValue().trim();
    if (!trimmed) {
      setStatus({ text: "请输入图片 URL", variant: "error" });
      return;
    }
    if (!/^https?:\/\/.+/i.test(trimmed)) {
      setStatus({ text: "URL 必须以 http:// 或 https:// 开头", variant: "error" });
      return;
    }

    const seq = ++seqRef.current;
    setValid(false);
    setValidating(true);
    setPreviewSrc("");
    setBadgeText("验证中...");
    setStatus({ text: "正在验证图片链接...", variant: "info" });

    const result = await validateImageUrl(trimmed);
    if (seqRef.current !== seq) return;
    setValidating(false);
    if (result.valid) {
      setValid(true);
      setPreviewSrc(trimmed);
      setBadgeText(`验证通过 (${result.type})`);
      setStatus({ text: successMessage, variant: "success" });
    } else {
      setValid(false);
      setPreviewSrc("");
      setBadgeText(`验证失败: ${result.error}`);
      setStatus({ text: "图片链接验证失败", variant: "error" });
    }
  }

  function onInputChange(event: ChangeEvent<HTMLInputElement>) {
    urlField.onChange(event);
    clearValidation();
  }

  function onInputKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (urlField.handleKeyDown(event) !== null) clearValidation();
  }

  return {
    value: urlField.value,
    getValue: urlField.getValue,
    previewSrc,
    validating,
    valid,
    badgeText,
    status,
    showPreviewRow: Boolean(previewSrc || validating || badgeText),
    clearValidation,
    resetAll,
    validate,
    onInputChange,
    onInputKeyDown,
  };
}
