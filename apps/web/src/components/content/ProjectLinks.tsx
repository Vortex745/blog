import type { ProjectLinkItem } from "@blog/core/domain-types";
import { GithubIcon, GlobeIcon } from "@blog/ui/icons";
import { cn } from "@blog/ui/lib/utils";

type ProjectLinksProps = {
  links: readonly ProjectLinkItem[];
  maxWidthClassName?: string;
  textClassName?: string;
};

export function ProjectLinks({
  links,
  maxWidthClassName = "max-w-[4.75rem]",
  textClassName,
}: ProjectLinksProps) {
  if (links.length === 0) return null;

  return (
    <>
      {links.map((link) => {
        const icon = (
          <span
            className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-secondary text-foreground/75"
            aria-hidden="true"
          >
            {link.kind === "github" ? (
              <GithubIcon className="size-3.5" />
            ) : (
              <GlobeIcon className="size-3.5" />
            )}
          </span>
        );
        const label = (
          <span
            className={cn(
              "min-w-0 truncate whitespace-nowrap font-mono",
              maxWidthClassName,
              textClassName,
            )}
          >
            {link.label}
          </span>
        );

        return link.href ? (
          <a
            key={link.kind}
            href={link.href}
            target="_blank"
            rel="noopener noreferrer"
            title={link.label}
            data-project-link={link.kind}
            className="inline-flex min-w-0 shrink items-center gap-1.5 whitespace-nowrap transition-colors hover:text-foreground"
          >
            {icon}
            {label}
          </a>
        ) : (
          <span
            key={link.kind}
            title={link.label}
            data-project-link={link.kind}
            className="inline-flex min-w-0 shrink items-center gap-1.5 whitespace-nowrap"
          >
            {icon}
            {label}
          </span>
        );
      })}
    </>
  );
}
