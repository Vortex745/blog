import { createFileRoute, redirect } from "@tanstack/react-router";
import { Alert, AlertDescription } from "@blog/ui/ui/alert";
import { Button } from "@blog/ui/ui/button";
import {
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardPanel,
  CardTitle,
} from "@blog/ui/ui/card";
import { Field, FieldLabel } from "@blog/ui/ui/field";
import { Input } from "@blog/ui/ui/input";
import { AlertCircleIcon, ArrowLeftIcon, LogInIcon } from "lucide-react";
import { useState } from "react";

export const Route = createFileRoute("/admin/login")({
  head: () => ({
    meta: [{ title: "子衿的个人博客后台" }],
  }),
  validateSearch: (search: Record<string, unknown>): { redirect?: string } => ({
    redirect:
      typeof search.redirect === "string" &&
      search.redirect.startsWith("/admin") &&
      !search.redirect.startsWith("//")
        ? search.redirect
        : undefined,
  }),
  beforeLoad: async ({ search }) => {
    const { adminSessionCheck } = await import("./route");
    const authed = await adminSessionCheck();
    if (authed) {
      throw redirect({ href: search.redirect || "/admin" });
    }
  },
  component: AdminLoginPage,
});

function AdminLoginPage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [errorVisible, setErrorVisible] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const trimmedUsername = username.trim();
    const trimmedPassword = password.trim();
    setSubmitting(true);

    try {
      const res = await fetch("/api/auth/sign-in/username", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: trimmedUsername, password: trimmedPassword }),
      });

      if (res.ok) {
        localStorage.setItem("admin-auth-time", String(Date.now()));
        localStorage.setItem("admin-auth", "1");
        const redirectTarget =
          new URLSearchParams(window.location.search).get("redirect") || "/admin";
        window.location.replace(redirectTarget);
      } else {
        setErrorVisible(true);
        setPassword("");
        document.getElementById("password")?.focus();
      }
    } catch {
      setErrorVisible(true);
      setPassword("");
      document.getElementById("password")?.focus();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-svh items-center justify-center bg-muted/40 p-4 sm:p-6">
      <Card className="w-full max-w-sm">
        <CardHeader className="text-center">
          <CardTitle className="text-xl">子衿的个人博客后台</CardTitle>
          <CardDescription>管理后台登录</CardDescription>
        </CardHeader>

        <CardPanel>
          <form id="login-form" className="flex flex-col gap-4" onSubmit={submit}>
            {errorVisible && (
              <Alert id="login-error" variant="error">
                <AlertCircleIcon />
                <AlertDescription>账号或密码错误，请重试。</AlertDescription>
              </Alert>
            )}

            <Field className="w-full">
              <FieldLabel htmlFor="username">账号</FieldLabel>
              <Input
                id="username"
                name="username"
                type="text"
                placeholder="请输入账号"
                autoComplete="username"
                required
                value={username}
                onChange={(event) => {
                  setUsername(event.target.value);
                  setErrorVisible(false);
                }}
              />
            </Field>

            <Field className="w-full">
              <FieldLabel htmlFor="password">密码</FieldLabel>
              <Input
                id="password"
                name="password"
                type="password"
                placeholder="请输入密码"
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value);
                  setErrorVisible(false);
                }}
              />
            </Field>

            <Button type="submit" className="mt-1 w-full" loading={submitting}>
              <LogInIcon />
              <span>登录</span>
            </Button>
          </form>
        </CardPanel>

        <CardFooter className="justify-center border-t pt-4">
          <Button variant="link" size="sm" render={<a href="/" />}>
            <ArrowLeftIcon />
            <span>返回网站首页</span>
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}
