import { createFileRoute } from "@tanstack/react-router";
import { Badge } from "@blog/ui/ui/badge";
import { Card, CardPanel } from "@blog/ui/ui/card";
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
  const hasPhilosophy = Boolean(about.philosophyHtml?.trim());
  const hasSkills = Array.isArray(about.skills) && about.skills.length > 0;
  const avatar =
    about.avatar?.trim() && !about.avatar.includes("placeholder") ? about.avatar : "/logo.jpg";

  return (
    <Card>
      <CardPanel className="flex flex-col gap-8 p-5 sm:p-8">
        {/* Profile */}
        <section className="flex flex-col gap-5 sm:flex-row sm:items-center">
          <img
            src={avatar}
            alt="个人头像"
            id="about-avatar"
            className="size-20 shrink-0 rounded-full border object-cover sm:size-24"
          />
          <div className="flex flex-col gap-1.5">
            <h1
              id="about-profile-name"
              className="font-heading text-2xl font-semibold tracking-tight text-foreground sm:text-3xl"
            >
              {about.name}
            </h1>
            {about.role && (
              <p id="about-profile-role" className="font-medium text-muted-foreground text-sm">
                {about.role}
              </p>
            )}
            {about.bio && (
              <p id="about-profile-bio" className="text-foreground text-base leading-relaxed">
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

        {hasPhilosophy && (
          <section className="flex flex-col gap-3 border-t border-border pt-6">
            <h2 className="relative pl-3 font-heading text-lg font-semibold tracking-tight text-foreground before:absolute before:top-1/2 before:left-0 before:h-4 before:w-1 before:-translate-y-1/2 before:rounded-full before:bg-[var(--public-accent)]">
              理念
            </h2>
            <div
              id="about-philosophy"
              className="prose prose-coss max-w-[68ch]"
              dangerouslySetInnerHTML={{ __html: about.philosophyHtml }}
            />
          </section>
        )}

        {hasSkills && (
          <section className="flex flex-col gap-3 border-t border-border pt-6">
            <h2 className="relative pl-3 font-heading text-lg font-semibold tracking-tight text-foreground before:absolute before:top-1/2 before:left-0 before:h-4 before:w-1 before:-translate-y-1/2 before:rounded-full before:bg-[var(--public-accent)]">
              核心能力
            </h2>
            <div id="about-skills" className="flex flex-wrap gap-2">
              {about.skills.map((skill) => (
                <Badge key={skill} variant="secondary" size="lg">
                  {skill}
                </Badge>
              ))}
            </div>
          </section>
        )}
      </CardPanel>
    </Card>
  );
}
