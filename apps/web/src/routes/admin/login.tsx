import { createFileRoute, redirect } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { initLiquidGlass } from "../../scripts/liquid-glass";
import "../../styles/pages/admin-login.css";

export const Route = createFileRoute("/admin/login")({
  head: () => ({
    meta: [{ title: "子衿的个人博客后台" }],
  }),
  beforeLoad: async () => {
    // 已登录的访客直接进后台（原 login.astro 的 checkSession 语义）。
    const { adminSessionCheck } = await import("./route");
    const authed = await adminSessionCheck();
    if (authed) {
      throw redirect({ to: "/admin" });
    }
  },
  component: AdminLoginPage,
});

function AdminLoginPage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [errorVisible, setErrorVisible] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async function checkSession() {
      try {
        const res = await fetch("/api/auth/get-session");
        const session = await res.json();
        if (cancelled) return;
        if (session) {
          localStorage.setItem("admin-auth", "1");
          const redirectTarget =
            new URLSearchParams(window.location.search).get("redirect") || "/admin";
          window.location.replace(redirectTarget);
        } else {
          localStorage.removeItem("admin-auth");
          localStorage.removeItem("admin-auth-time");
        }
      } catch {}
    })();

    const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const card = document.querySelector(".login-card");
    if (card && !prefersReduced) {
      (card as HTMLElement).style.opacity = "0";
      (card as HTMLElement).style.transform = "translateY(16px) scale(0.97)";
      requestAnimationFrame(() => {
        const el = card as HTMLElement;
        el.style.transition =
          "opacity 0.5s cubic-bezier(0.23, 1, 0.32, 1), transform 0.5s cubic-bezier(0.23, 1, 0.32, 1)";
        el.style.opacity = "1";
        el.style.transform = "translateY(0) scale(1)";
      });
    }

    initLiquidGlass();
    return () => {
      cancelled = true;
    };
  }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const trimmedUsername = username.trim();
    const trimmedPassword = password.trim();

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
    }
  }

  return (
    <div className="login-body">
      <div className="login-card glass">
        <div className="login-brand">
          <h1>子衿的个人博客后台</h1>
          <p>管理后台登录</p>
        </div>

        <form id="login-form" className="login-form" onSubmit={submit}>
          <div id="login-error" className={`login-error ${errorVisible ? "is-visible" : ""}`}>
            账号或密码错误，请重试。
          </div>

          <div className="field-group">
            <label htmlFor="username" className="field-label">
              账号
            </label>
            <input
              id="username"
              name="username"
              type="text"
              className="field-input"
              placeholder="请输入账号"
              autoComplete="username"
              required
              value={username}
              onChange={(event) => {
                setUsername(event.target.value);
                setErrorVisible(false);
              }}
            />
          </div>

          <div className="field-group">
            <label htmlFor="password" className="field-label">
              密码
            </label>
            <input
              id="password"
              name="password"
              type="password"
              className="field-input"
              placeholder="请输入密码"
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                setErrorVisible(false);
              }}
            />
          </div>

          <button type="submit" className="btn-login">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
              <polyline points="10 17 15 12 10 7" />
              <line x1="15" x2="3" y1="12" y2="12" />
            </svg>
            登录
          </button>
        </form>

        <div className="login-footer">
          <a href="/">← 返回网站首页</a>
        </div>
      </div>
    </div>
  );
}
