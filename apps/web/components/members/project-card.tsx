"use client";

import { ProjectCover } from "@/components/members/project-cover";
import { Tag } from "@/components/ui/chip";
import { ExternalLinkIcon, GithubIcon, GlobeIcon } from "@/components/ui/icons";
import { useLocale } from "@/lib/i18n";
import { getCommonCopy } from "@/lib/i18n/common";
import { getMembersCopy } from "@/lib/i18n/members";
import type { Project } from "@/lib/members/directory";
import { EXTERNAL_LINK_PROPS } from "@/lib/links";

/** Figma "dự án" (55:1826): cover, result, title, description, tags, links (new tab). */
export function ProjectCard({ project }: { project: Project }) {
  const { locale } = useLocale();
  const copy = getMembersCopy(locale);
  const common = getCommonCopy(locale);
  const links = [
    { href: project.repo_url, label: copy.viewSource, Icon: GithubIcon },
    { href: project.demo_url, label: copy.viewDemo, Icon: GlobeIcon },
  ].flatMap((l) => (l.href ? [{ ...l, href: l.href }] : []));
  return (
    <article className="flex h-full flex-col overflow-hidden rounded-xl border border-line-subtle bg-surface">
      <ProjectCover src={project.image_url} title={project.title} className="h-[180px] shrink-0" />
      <div className="flex flex-1 flex-col items-start gap-[10px] p-5">
        {project.result && <p className="type-micro text-[var(--accent-text)]">{project.result}</p>}
        <h3 className="type-h4 text-fg">{project.title}</h3>
        {project.description && <p className="type-body-s text-soft">{project.description}</p>}
        {project.tags.length > 0 && (
          <ul aria-label={copy.techAria} className="flex flex-wrap gap-1.5">
            {project.tags.map((t) => (
              <li key={t}>
                <Tag>{t}</Tag>
              </li>
            ))}
          </ul>
        )}
        {links.length > 0 && (
          <div className="mt-auto flex flex-wrap gap-x-4 gap-y-1 pt-1">
            {links.map((l) => (
                <a key={l.href} href={l.href} {...EXTERNAL_LINK_PROPS} className="type-body-s inline-flex items-center gap-1.5 text-link hover:text-accent">
                  <l.Icon size={14} />
                  {l.label}
                  <ExternalLinkIcon size={12} />
                  <span className="sr-only">{common.newTabSr}</span>
                </a>
            ))}
          </div>
        )}
      </div>
    </article>
  );
}
