import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toastManager } from "@blog/ui";
import { Alert, AlertDescription } from "@blog/ui/ui/alert";
import {
  Autocomplete,
  AutocompleteEmpty,
  AutocompleteInput,
  AutocompleteItem,
  AutocompleteList,
  AutocompletePopup,
} from "@blog/ui/ui/autocomplete";
import { Badge } from "@blog/ui/ui/badge";
import { Button } from "@blog/ui/ui/button";
import { Card, CardAction, CardFooter, CardHeader, CardPanel, CardTitle } from "@blog/ui/ui/card";
import { Field, FieldLabel } from "@blog/ui/ui/field";
import { Input } from "@blog/ui/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@blog/ui/ui/input-group";
import { EyeIcon, EyeOffIcon } from "@blog/ui/icons";
import { useCallback, useRef, useState } from "react";
import { readInputSelection, useUndoableText } from "../../lib/admin-undo";
import { requestLlmChat, syncLlmSettingsCache } from "../../scripts/admin-llm";
import { buildHead } from "../../lib/seo";

export const Route = createFileRoute("/admin/api")({
  head: () => buildHead({ title: "子衿的个人博客后台", description: "API 管理" }),
  component: AdminApiPage,
});

type ConfigResponse = {
  ok: boolean;
  config?: Record<string, string>;
  message?: string;
};

type BadgeState = {
  text: string;
  variant: "secondary" | "success" | "error";
};

type StatusState = {
  text: string;
  variant: "info" | "success" | "error";
};

function AdminApiPage() {
  const queryClient = useQueryClient();
  const baseUrlField = useUndoableText("");
  const apiKeyField = useUndoableText("");
  const modelField = useUndoableText("");
  const baseUrl = baseUrlField.value;
  const apiKey = apiKeyField.value;
  const model = modelField.value;
  const [models, setModels] = useState<string[]>([]);
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [badge, setBadge] = useState<BadgeState>({ text: "检测中", variant: "secondary" });
  const [status, setStatus] = useState<StatusState | null>(null);

  const detectTimerRef = useRef<number | undefined>(undefined);
  const detectSeqRef = useRef(0);
  const statusTimerRef = useRef<number | undefined>(undefined);
  const modelInputRef = useRef<HTMLInputElement | null>(null);

  const envConfigQuery = useQuery({
    queryKey: ["admin-env-config"],
    queryFn: async (): Promise<Record<string, string> | null> => {
      try {
        const res = await fetch("/api/env-config", { cache: "no-store" });
        const data = (await res.json()) as ConfigResponse;
        return data.ok && data.config ? data.config : null;
      } catch (err) {
        console.error("Failed to load env config", err);
        return null;
      }
    },
  });

  const [lastSyncedConfig, setLastSyncedConfig] = useState<
    Record<string, string> | null | undefined
  >(undefined);
  if (envConfigQuery.isFetched && envConfigQuery.data !== lastSyncedConfig) {
    const conf = envConfigQuery.data ?? null;
    setLastSyncedConfig(conf);
    if (conf) {
      const isOk = conf.LLM_API_KEY === "true" && !!conf.LLM_BASE_URL && !!conf.LLM_MODEL;
      baseUrlField.reset(conf.LLM_BASE_URL || "");
      modelField.reset(conf.LLM_MODEL || "");
      if (conf.LLM_API_KEY === "true") {
        apiKeyField.reset("********");
      }
      setBadge({
        text: isOk ? "已配置" : "未配置",
        variant: isOk ? "success" : "secondary",
      });
    } else {
      setBadge({ text: "未配置", variant: "secondary" });
    }
  }

  const isConfigured = Boolean(
    lastSyncedConfig &&
    lastSyncedConfig.LLM_API_KEY === "true" &&
    lastSyncedConfig.LLM_BASE_URL &&
    lastSyncedConfig.LLM_MODEL,
  );

  const pageRef = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    return () => {
      window.clearTimeout(detectTimerRef.current);
      window.clearTimeout(statusTimerRef.current);
    };
  }, []);

  async function detectModels(nextBaseUrl: string, nextApiKey: string) {
    const trimmedUrl = nextBaseUrl.trim();
    const cleanedKey = nextApiKey.trim() === "********" ? "" : nextApiKey.trim();
    const seq = ++detectSeqRef.current;

    if (!trimmedUrl) {
      if (!isConfigured) {
        setBadge({ text: "未配置", variant: "secondary" });
      }
      return;
    }

    setBadge({ text: "检测中...", variant: "secondary" });

    try {
      const res = await fetch("/api/llm-models", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ baseUrl: trimmedUrl, apiKey: cleanedKey, type: "llm" }),
      });
      const data = (await res.json()) as { ok: boolean; models?: Array<{ id: string }> };
      if (detectSeqRef.current !== seq) return;

      if (data.ok && data.models) {
        const modelIds = data.models.map((item) => item.id);
        setModels(modelIds);
        if (!modelField.getValue().trim() && modelIds.length > 0) {
          modelField.commitDiscrete(modelIds[0]);
        }
        setBadge({ text: `已检测到 ${modelIds.length} 个模型`, variant: "success" });
      } else {
        setBadge({ text: "获取模型失败", variant: "error" });
      }
    } catch {
      if (detectSeqRef.current !== seq) return;
      setBadge({ text: "获取模型失败", variant: "error" });
    }
  }

  function scheduleDetect(nextBaseUrl: string, nextApiKey: string) {
    window.clearTimeout(detectTimerRef.current);
    detectTimerRef.current = window.setTimeout(() => {
      void detectModels(nextBaseUrl, nextApiKey);
    }, 800);
  }

  async function saveConfig() {
    window.clearTimeout(detectTimerRef.current);
    detectSeqRef.current += 1;
    window.clearTimeout(statusTimerRef.current);
    setSaving(true);
    setStatus({ text: "保存中...", variant: "info" });

    const trimmedBaseUrl = baseUrl.trim();
    const trimmedApiKey = apiKey.trim();
    const trimmedModel = model.trim();

    const updates: Record<string, string> = {
      LLM_BASE_URL: trimmedBaseUrl,
      LLM_MODEL: trimmedModel,
    };
    if (trimmedApiKey && trimmedApiKey !== "********") {
      updates.LLM_API_KEY = trimmedApiKey;
    }

    try {
      const res = await fetch("/api/env-config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates),
      });
      const data = (await res.json()) as ConfigResponse;

      if (!data.ok) {
        throw new Error(data.message || "保存失败");
      }

      syncLlmSettingsCache({
        baseUrl: trimmedBaseUrl || undefined,
        model: trimmedModel || undefined,
      });
      setStatus({ text: "保存成功，正在测试连接...", variant: "info" });

      if (data.config) {
        const conf = data.config;
        const isOk = conf.LLM_API_KEY === "true" && !!conf.LLM_BASE_URL && !!conf.LLM_MODEL;
        setLastSyncedConfig(conf);
        queryClient.setQueryData(["admin-env-config"], conf);
        setBadge({
          text: isOk ? "已配置" : "未配置",
          variant: isOk ? "success" : "secondary",
        });
      }

      if (trimmedApiKey && trimmedApiKey !== "********") {
        apiKeyField.reset("********");
      }

      try {
        const reply = await requestLlmChat({
          baseUrl: trimmedBaseUrl,
          model: trimmedModel,
          apiKey: trimmedApiKey === "********" ? "" : trimmedApiKey,
          messages: [{ role: "user", content: "Hello, reply with OK only." }],
          maxTokens: 100,
        });
        const msg = `保存并连接成功: ${reply.trim().substring(0, 50)}`;
        setStatus({ text: msg, variant: "success" });
        toastManager.add({ title: "LLM 配置已保存并测试通过", type: "success" });
      } catch (testErr) {
        setStatus({
          text:
            "保存成功，但连接失败: " +
            (testErr instanceof Error ? testErr.message : String(testErr)),
          variant: "error",
        });
      }
    } catch (err) {
      setStatus({ text: err instanceof Error ? err.message : String(err), variant: "error" });
    } finally {
      setSaving(false);
      statusTimerRef.current = window.setTimeout(() => {
        setStatus(null);
      }, 5000);
    }
  }

  return (
    <div ref={pageRef} className="flex flex-col gap-6">
      <h1 className="font-heading text-2xl font-semibold tracking-tight text-foreground">
        API 管理
      </h1>

      <Card id="card-llm">
        <CardHeader>
          <CardTitle className="text-base">LLM API 设置</CardTitle>
          <CardAction>
            <Badge id="badge-llm" variant={badge.variant}>
              {badge.text}
            </Badge>
          </CardAction>
        </CardHeader>

        <CardPanel className="flex flex-col gap-4">
          <Field className="w-full">
            <FieldLabel htmlFor="llm-base-url">Base URL</FieldLabel>
            <Input
              id="llm-base-url"
              type="url"
              placeholder="https://api.openai.com/v1"
              value={baseUrl}
              onChange={(event) => {
                baseUrlField.onChange(event);
                scheduleDetect(event.target.value, apiKey);
              }}
              onKeyDown={(event) => {
                const restored = baseUrlField.handleKeyDown(event);
                if (restored !== null) {
                  scheduleDetect(restored, apiKey);
                }
              }}
            />
          </Field>

          <Field className="w-full">
            <FieldLabel htmlFor="llm-api-key">API Key</FieldLabel>
            <InputGroup>
              <InputGroupInput
                id="llm-api-key"
                type={showPassword ? "text" : "password"}
                placeholder="输入 API Key (留空表示不修改)"
                value={apiKey}
                onChange={(event) => {
                  apiKeyField.onChange(event);
                  scheduleDetect(baseUrl, event.target.value);
                }}
                onKeyDown={(event) => {
                  const restored = apiKeyField.handleKeyDown(event);
                  if (restored !== null) {
                    scheduleDetect(baseUrl, restored);
                  }
                }}
              />
              <InputGroupAddon align="inline-end">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={showPassword ? "隐藏 API Key" : "显示 API Key"}
                  onClick={() => setShowPassword((prev) => !prev)}
                >
                  {showPassword ? <EyeOffIcon /> : <EyeIcon />}
                </Button>
              </InputGroupAddon>
            </InputGroup>
          </Field>

          <Field className="w-full">
            <FieldLabel htmlFor="llm-model">模型名称</FieldLabel>
            <Autocomplete
              items={models}
              value={model}
              onValueChange={(nextValue, eventDetails) => {
                if (eventDetails.reason === "input-change") {
                  modelField.setTyping(nextValue, readInputSelection(modelInputRef.current));
                } else {
                  modelField.commitDiscrete(nextValue);
                }
              }}
              openOnInputClick={models.length > 0}
            >
              <AutocompleteInput
                ref={modelInputRef}
                id="llm-model"
                placeholder="gpt-4o-mini"
                showTrigger={models.length > 0}
                autoComplete="off"
                onKeyDown={modelField.onKeyDown}
              />
              <AutocompletePopup>
                <AutocompleteEmpty>暂无可选模型，可直接输入模型名称</AutocompleteEmpty>
                <AutocompleteList>
                  {(item: string) => (
                    <AutocompleteItem key={item} value={item}>
                      {item}
                    </AutocompleteItem>
                  )}
                </AutocompleteList>
              </AutocompletePopup>
            </Autocomplete>
          </Field>

          {status && (
            <Alert id="status-llm" variant={status.variant}>
              <AlertDescription>{status.text}</AlertDescription>
            </Alert>
          )}
        </CardPanel>

        <CardFooter className="border-t pt-4">
          <Button
            type="button"
            id="btn-save-llm"
            size="sm"
            loading={saving}
            onClick={() => void saveConfig()}
          >
            保存并测试
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}
