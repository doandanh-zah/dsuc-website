// The user's own projects. TEMPORARY contract (docs/DECISIONS.md, 2026-11-17):
//   GET    /me/projects        → Project[] (any order; sorted by sort_order here)
//   POST   /me/projects        → Project      body: ProjectInput (+ sort_order)
//   PATCH  /me/projects/:id    → Project      body: any subset of ProjectInput, or { sort_order }
//   DELETE /me/projects/:id    → 204
// The same rows appear on the public profile (GET /members/:handle → projects).

import { apiFetch } from "@/lib/api/client";
import { parseProjects, type Project } from "@/lib/members/directory";

export type { Project };

export const PROJECTS_PATH = "/me/projects";
export const projectPath = (id: string) => `${PROJECTS_PATH}/${encodeURIComponent(id)}`;

export const PROJECT_LIMITS = { title: 80, result: 40, description: 160, tags: 6, tag: 24 } as const;

export type ProjectInput = {
  title: string;
  result: string | null;
  description: string | null;
  image_url: string | null;
  tags: string[];
  repo_url: string | null;
  demo_url: string | null;
};

/** What the drawer edits: tags as one comma-separated line, everything else as text. */
export type ProjectForm = {
  title: string;
  result: string;
  description: string;
  image_url: string;
  tags: string;
  repo_url: string;
  demo_url: string;
};

export type ProjectErrors = Partial<Record<keyof ProjectForm, string>>;

export function formFromProject(p: Project | null): ProjectForm {
  return {
    title: p?.title ?? "",
    result: p?.result ?? "",
    description: p?.description ?? "",
    image_url: p?.image_url ?? "",
    tags: p?.tags.join(", ") ?? "",
    repo_url: p?.repo_url ?? "",
    demo_url: p?.demo_url ?? "",
  };
}

/** "Anchor, next.js ,, Anchor" → ["Anchor", "next.js"] (trimmed, de-duplicated, case-insensitive). */
export function splitTags(line: string): string[] {
  const out: string[] = [];
  for (const raw of line.split(",")) {
    const tag = raw.trim().replace(/\s+/g, " ");
    if (tag && !out.some((t) => t.toLocaleLowerCase("vi") === tag.toLocaleLowerCase("vi"))) out.push(tag);
  }
  return out;
}

/** Match the server URL policy: no credentials, with HTTPS required for repository/demo links. */
export function isProjectUrl(v: string, httpsOnly = false): boolean {
  try {
    const u = new URL(v.trim());
    return (httpsOnly ? u.protocol === "https:" : ["http:", "https:"].includes(u.protocol)) &&
      Boolean(u.hostname) && !u.username && !u.password;
  } catch {
    return false;
  }
}

export const isHttpsUrl = (v: string): boolean => isProjectUrl(v, true);

/** Only fields with an editable control in the drawer may receive a server error. */
export function projectErrorField(field: unknown): keyof ProjectForm | null {
  const fields: readonly string[] = ["title", "result", "description", "image_url", "tags", "repo_url", "demo_url"];
  return typeof field === "string" && fields.includes(field) ? field as keyof ProjectForm : null;
}

export function validateProject(f: ProjectForm): ProjectErrors {
  const e: ProjectErrors = {};
  const len = (s: string) => [...s.trim()].length;
  if (!f.title.trim()) e.title = "Nhập tên dự án.";
  else if (len(f.title) > PROJECT_LIMITS.title) e.title = `Tối đa ${PROJECT_LIMITS.title} ký tự.`;
  if (len(f.result) > PROJECT_LIMITS.result) e.result = `Tối đa ${PROJECT_LIMITS.result} ký tự.`;
  if (len(f.description) > PROJECT_LIMITS.description) e.description = `Tối đa ${PROJECT_LIMITS.description} ký tự.`;
  const tags = splitTags(f.tags);
  if (tags.length > PROJECT_LIMITS.tags) e.tags = `Tối đa ${PROJECT_LIMITS.tags} tag.`;
  else if (tags.some((t) => len(t) > PROJECT_LIMITS.tag)) e.tags = `Mỗi tag tối đa ${PROJECT_LIMITS.tag} ký tự.`;
  if (f.image_url.trim() && !isProjectUrl(f.image_url)) e.image_url = "Ảnh phải dùng link http:// hoặc https:// không chứa thông tin đăng nhập.";
  if (f.repo_url.trim() && !isHttpsUrl(f.repo_url)) e.repo_url = "Link phải bắt đầu bằng https:// và không chứa thông tin đăng nhập.";
  if (f.demo_url.trim() && !isHttpsUrl(f.demo_url)) e.demo_url = "Link phải bắt đầu bằng https:// và không chứa thông tin đăng nhập.";
  return e;
}

const clean = (v: string) => v.trim() || null;

export function inputFromForm(f: ProjectForm): ProjectInput {
  return {
    title: f.title.trim(),
    result: clean(f.result),
    description: clean(f.description),
    image_url: clean(f.image_url),
    tags: splitTags(f.tags),
    repo_url: clean(f.repo_url),
    demo_url: clean(f.demo_url),
  };
}

/** One-line summary for the editor row: "Giải 2 · Hackathon · Anchor, Next.js". */
export function projectMeta(p: Pick<Project, "result" | "tags">): string {
  return [p.result, p.tags.join(", ")].filter(Boolean).join(" · ");
}

/** Moves one row and renumbers sort_order 1..n. */
export function moveProject(rows: readonly Project[], from: number, to: number): Project[] {
  if (from < 0 || from >= rows.length) return [...rows];
  const target = Math.min(rows.length - 1, Math.max(0, to));
  const next = [...rows];
  const [moved] = next.splice(from, 1);
  next.splice(target, 0, moved);
  return next.map((row, i) => (row.sort_order === i + 1 ? row : { ...row, sort_order: i + 1 }));
}

/** The PATCHes needed to go from `before` to `after`: only rows whose sort_order changed. */
export function orderPatches(before: readonly Project[], after: readonly Project[]): { id: string; sort_order: number }[] {
  const old = new Map(before.map((p) => [p.id, p.sort_order]));
  return after.filter((p) => old.get(p.id) !== p.sort_order).map((p) => ({ id: p.id, sort_order: p.sort_order }));
}

export const projectsApi = {
  list: async () => parseProjects(await apiFetch<unknown>(PROJECTS_PATH)),
  create: async (input: ProjectInput, sort_order: number) =>
    parseProjects([await apiFetch<unknown>(PROJECTS_PATH, { method: "POST", body: JSON.stringify({ ...input, sort_order }) })])[0],
  update: async (id: string, patch: Partial<ProjectInput> | { sort_order: number }) =>
    parseProjects([await apiFetch<unknown>(projectPath(id), { method: "PATCH", body: JSON.stringify(patch) })])[0],
  remove: (id: string) => apiFetch<void>(projectPath(id), { method: "DELETE" }),
};
