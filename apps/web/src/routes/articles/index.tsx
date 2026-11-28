import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/articles/")({
  validateSearch: (search: Record<string, unknown>): { tag?: string } => ({
    tag: typeof search.tag === "string" && search.tag.trim() ? search.tag.trim() : undefined,
  }),
  beforeLoad: ({ search }) => {
    throw redirect({
      to: "/",
      search: { type: "article", tag: search.tag },
    });
  },
  component: () => null,
});
