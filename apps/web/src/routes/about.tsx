import { createFileRoute } from "@tanstack/react-router";
import { Badge } from "@blog/ui/ui/badge";
import { Card, CardHeader, CardPanel, CardTitle } from "@blog/ui/ui/card";
import { Separator } from "@blog/ui/ui/separator";
import { LightbulbIcon } from "lucide-react";
import { buildHead } from "../lib/seo";
import { getAboutPayload } from "../lib/server/data";

export const Route = createFileRoute("/about")({
  head: () =>
    buildHead({
      title: "子衿的个人博客网站",
      description: "设计高于装饰。我相信剥离不必要的元素，揭示本质。",
    }),
  loader: () => getAboutPayload(),
  component: AboutPage,
});

function AboutPage() {
  const about = Route.useLoaderData();

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-8 px-4 py-10 sm:px-6 lg:py-14">
      {/* Profile */}
      <section className="flex flex-col gap-6 sm:flex-row sm:items-center">
        <img
          src={about.avatar}
          alt="个人头像"
          id="about-avatar"
          className="size-24 shrink-0 rounded-full border object-cover sm:size-28"
        />
        <div className="flex flex-col gap-2">
          <h1
            id="about-profile-name"
            className="font-heading text-3xl font-bold tracking-tight text-foreground sm:text-4xl"
          >
            {about.name}
          </h1>
          <p id="about-profile-role" className="font-medium text-muted-foreground text-base">
            {about.role}
          </p>
          {about.bio && (
            <p id="about-profile-bio" className="text-foreground text-sm leading-relaxed">
              {about.bio}
            </p>
          )}
          {about.description && (
            <p id="about-profile-desc" className="text-muted-foreground text-sm leading-relaxed">
              {about.description}
            </p>
          )}
        </div>
      </section>

      <Separator />

      {/* Philosophy */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <LightbulbIcon className="size-5 text-muted-foreground" />
            <span>理念</span>
          </CardTitle>
        </CardHeader>
        <CardPanel>
          <div
            id="about-philosophy"
            className="prose prose-coss max-w-none"
            dangerouslySetInnerHTML={{ __html: about.philosophyHtml }}
          />
        </CardPanel>
      </Card>

      {/* Skills */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">核心能力</CardTitle>
        </CardHeader>
        <CardPanel>
          <div id="about-skills" className="flex flex-wrap gap-2">
            {about.skills?.map((skill) => (
              <Badge key={skill} variant="secondary" size="lg">
                {skill}
              </Badge>
            ))}
          </div>
        </CardPanel>
      </Card>
    </div>
  );
}
