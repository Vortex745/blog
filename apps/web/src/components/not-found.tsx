export function NotFoundPage() {
  return (
    <section className="section-dark flex min-h-[calc(100vh-48px)] items-center justify-center px-5">
      <div className="mx-auto max-w-[980px] text-center">
        <p className="display-hero mb-2 text-white/20">404</p>
        <h1 className="section-heading mb-4 text-white">页面未找到</h1>
        <p className="body-text mb-8 text-white/60">您访问的页面不存在或已被移除。</p>
        <div className="flex items-center justify-center gap-3">
          <a href="/" className="btn-primary">
            返回首页
          </a>
          <a href="/articles" className="pill-link pill-link-dark">
            浏览文章
          </a>
        </div>
      </div>
    </section>
  );
}
