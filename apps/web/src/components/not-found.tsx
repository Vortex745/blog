import { Badge } from "@blog/ui/ui/badge";
import { Button } from "@blog/ui/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@blog/ui/ui/empty";

export function NotFoundPage() {
  return (
    <section className="mx-auto flex min-h-[calc(100svh-8rem)] max-w-2xl items-center justify-center px-4 py-16">
      <Empty>
        <Badge variant="outline" size="lg">
          404
        </Badge>
        <EmptyHeader>
          <EmptyTitle>页面未找到</EmptyTitle>
          <EmptyDescription>您访问的页面不存在或已被移除。</EmptyDescription>
        </EmptyHeader>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Button render={<a href="/" />}>返回首页</Button>
          <Button variant="outline" render={<a href="/articles" />}>
            浏览文章
          </Button>
        </div>
      </Empty>
    </section>
  );
}
