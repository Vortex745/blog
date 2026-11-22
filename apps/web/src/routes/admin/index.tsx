import { createFileRoute } from "@tanstack/react-router";
import "../../styles/pages/admin-dashboard.css";

export const Route = createFileRoute("/admin/")({
  head: () => ({ meta: [{ title: "子衿的个人博客后台" }] }),
  component: AdminDashboardPage,
});

function AdminDashboardPage() {
  return (
    <div className="admin-dashboard">
      <h1 className="admin-page-title">欢迎回来</h1>
      <p className="admin-page-desc">选择左侧菜单开始管理您的网站内容。</p>

      <div className="admin-cards">
        <a href="/admin/home" className="admin-card">
          <div className="admin-card-icon">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
              <polyline points="9 22 9 12 15 12 15 22" />
            </svg>
          </div>
          <div className="admin-card-body">
            <h3>首页管理</h3>
            <p>编辑前言、引言等首页内容</p>
          </div>
        </a>
        <a href="/admin/projects" className="admin-card">
          <div className="admin-card-icon">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
              <path d="M14 2v4a2 2 0 0 0 2 2h4" />
            </svg>
          </div>
          <div className="admin-card-body">
            <h3>项目管理</h3>
            <p>添加、编辑和发布项目</p>
          </div>
        </a>
        <a href="/admin/articles" className="admin-card">
          <div className="admin-card-icon">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-2 2Zm0 0a2 2 0 0 1-2-2v-9c0-1.1.9-2 2-2h2" />
              <path d="M18 14h-8" />
              <path d="M15 18h-5" />
              <path d="M10 6h8v4h-8V6Z" />
            </svg>
          </div>
          <div className="admin-card-body">
            <h3>文章管理</h3>
            <p>撰写、编辑和发布文章</p>
          </div>
        </a>
        <a href="/admin/gallery" className="admin-card">
          <div className="admin-card-icon">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
              <circle cx="9" cy="9" r="2" />
              <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
            </svg>
          </div>
          <div className="admin-card-body">
            <h3>图库管理</h3>
            <p>上传和管理图片资源</p>
          </div>
        </a>
        <a href="/admin/about" className="admin-card">
          <div className="admin-card-icon">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="10" />
              <path d="M12 16v-4" />
              <path d="M12 8h.01" />
            </svg>
          </div>
          <div className="admin-card-body">
            <h3>关于管理</h3>
            <p>编辑个人简介和联系信息</p>
          </div>
        </a>
        <a href="/admin/api" className="admin-card">
          <div className="admin-card-icon">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 2a4 4 0 0 0-4 4v2H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V10a2 2 0 0 0-2-2h-2V6a4 4 0 0 0-4-4z" />
              <circle cx="12" cy="15" r="1" />
            </svg>
          </div>
          <div className="admin-card-body">
            <h3>API 管理</h3>
            <p>配置 LLM API 连接和 AI 润色</p>
          </div>
        </a>
      </div>
    </div>
  );
}
