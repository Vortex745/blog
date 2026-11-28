import { Badge } from "@blog/ui/ui/badge";
import { Button } from "@blog/ui/ui/button";
import { Card, CardPanel } from "@blog/ui/ui/card";
import { Empty, EmptyHeader, EmptyTitle } from "@blog/ui/ui/empty";

export function NotFoundPage() {
  return (
    <section className="flex min-h-[50vh] items-center justify-center py-8">
      <Card className="w-full max-w-md">
        <CardPanel className="p-6">
          <Empty>
            <Badge variant="outline" size="lg">
              404
            </Badge>
            <EmptyHeader>
              <EmptyTitle>页面未找到</EmptyTitle>
            </EmptyHeader>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Button className="rounded-full before:rounded-full" render={<a href="/" />}>
                返回首页
              </Button>
              <Button
                variant="outline"
                className="rounded-full before:rounded-full"
                render={<a href="/archive" />}
              >
                浏览归档
              </Button>
            </div>
          </Empty>
        </CardPanel>
      </Card>
    </section>
  );
}
