import { Link } from "@tanstack/react-router";
import { useCopyToClipboard } from "@blog/ui";
import { Badge } from "@blog/ui/ui/badge";
import { Button } from "@blog/ui/ui/button";
import { Card, CardPanel } from "@blog/ui/ui/card";
import { ArrowLeftIcon, CheckIcon, CopyIcon } from "@blog/ui/icons";
import type { ReactNode } from "react";

export function getTodayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function quoteYamlString(value: string): string {
  return JSON.stringify(value);
}

export function parseCsvTags(value: string): string[] {
  return value
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);
}

interface AuthoringScaffoldProps {
  backTo: "/articles" | "/projects" | "/gallery";
  backLabel: string;
  badge: string;
  title: string;
  lead: ReactNode;
  formId: string;
  outputLabel: string;
  outputId: string;
  output: string;
  copiedMessage: string;
  children: ReactNode;
}

export function AuthoringScaffold({
  backTo,
  backLabel,
  badge,
  title,
  lead,
  formId,
  outputLabel,
  outputId,
  output,
  copiedMessage,
  children,
}: AuthoringScaffoldProps) {
  const { copyToClipboard, isCopied } = useCopyToClipboard();

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:py-14">
      <div className="grid gap-8 lg:grid-cols-[0.85fr_1.15fr]">
        <div className="flex min-w-0 flex-col items-start gap-4">
          <Button variant="outline" size="sm" render={<Link to={backTo} />}>
            <ArrowLeftIcon />
            <span>{backLabel}</span>
          </Button>
          <Badge variant="outline">{badge}</Badge>
          <h1 className="font-heading text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
            {title}
          </h1>
          <p className="text-muted-foreground text-sm leading-relaxed">{lead}</p>
        </div>

        <Card className="min-w-0">
          <CardPanel className="flex min-w-0 flex-col gap-6 p-6">
            <form
              id={formId}
              className="flex flex-col gap-4"
              onSubmit={(event) => event.preventDefault()}
            >
              {children}
            </form>

            <div className="flex min-w-0 flex-col gap-3 rounded-xl border bg-muted/25 p-4">
              <div className="flex items-center justify-between gap-3">
                <span className="font-mono font-medium text-xs text-muted-foreground uppercase">
                  {outputLabel}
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
                <code id={outputId}>{output}</code>
              </pre>
              <p id="copy-status" className="text-muted-foreground text-xs" aria-live="polite">
                {isCopied ? copiedMessage : ""}
              </p>
            </div>
          </CardPanel>
        </Card>
      </div>
    </div>
  );
}
