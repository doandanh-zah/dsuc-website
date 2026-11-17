// TEMPORARY contract for the member directory (docs/DECISIONS.md, 2026-11-17).
//   GET /members?q=&role=&dept=&cursor=&limit=  → MembersPage (members and mentors only, never community)
//   GET /members/:handle                        → MemberDetail, 404 when missing or community
// Rows are checked at runtime; malformed ones are dropped.

import { parseFeaturedMember, type FeaturedMember } from "@/lib/api/home";
import { parseBadges, type Badge } from "@/lib/profile/badges";
import { DEPARTMENTS } from "@/lib/profile/departments";

export const PAGE_SIZE = 12;

export type RoleFilter = "member" | "mentor";

export type MemberFilters = { q: string; role: RoleFilter | null; dept: string | null };

export const EMPTY_FILTERS: MemberFilters = { q: "", role: null, dept: null };

export type MemberSummary = FeaturedMember & { skills: string[] };

export type MembersPage = {
  items: MemberSummary[];
  /** Opaque; null when there is no next page. */
  next_cursor: string | null;
  /** Total matches for the filters, when the API knows it. */
  total: number | null;
};

export type Project = {
  id: string;
  title: string;
  /** Short result line, e.g. "Giải 2 · Hackathon". */
  result: string | null;
  description: string | null;
  image_url: string | null;
  tags: string[];
  repo_url: string | null;
  demo_url: string | null;
  sort_order: number;
};

export type MemberDetail = MemberSummary & {
  /** Short headline under the name ("chức danh"), e.g. "Solana dev · Hướng dẫn lộ trình Developer". */
  title: string | null;
  bio: string | null;
  /** Present only when the member chose to show it. */
  solana_address: string | null;
  projects: Project[];
  /** Earned badges only. */
  badges: Badge[];
};

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
const strings = (v: unknown) => (Array.isArray(v) ? v.map(text).filter((s): s is string => s !== null) : []);

/** Members and mentors only: community users never appear in the directory. */
export function parseSummary(v: unknown): MemberSummary | null {
  const base = parseFeaturedMember(v);
  if (!base || base.role === "community" || !isRecord(v)) return null;
  return { ...base, skills: strings(v.skills).slice(0, 10) };
}

export function parseMembersPage(v: unknown): MembersPage {
  const body = isRecord(v) ? v : {};
  const items = Array.isArray(body.items) ? body.items.map(parseSummary).filter((m): m is MemberSummary => m !== null) : [];
  return {
    items,
    next_cursor: text(body.next_cursor),
    total: typeof body.total === "number" && body.total >= 0 ? Math.floor(body.total) : null,
  };
}

function httpUrl(v: unknown): string | null {
  const t = text(v);
  if (!t) return null;
  if (t.startsWith("/") && !t.startsWith("//")) return t;
  try {
    const u = new URL(t);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

export function parseProjects(v: unknown): Project[] {
  if (!Array.isArray(v)) return [];
  const out: Project[] = [];
  v.forEach((p, index) => {
    if (!isRecord(p)) return;
    const id = typeof p.id === "number" ? String(p.id) : text(p.id);
    const title = text(p.title);
    if (!id || !title) return;
    out.push({
      id,
      title,
      result: text(p.result),
      description: text(p.description),
      image_url: httpUrl(p.image_url),
      tags: strings(p.tags).slice(0, 8),
      repo_url: httpUrl(p.repo_url),
      demo_url: httpUrl(p.demo_url),
      sort_order: typeof p.sort_order === "number" ? p.sort_order : index,
    });
  });
  return out.sort((a, b) => a.sort_order - b.sort_order);
}

export function parseMemberDetail(v: unknown): MemberDetail | null {
  const base = parseSummary(v);
  if (!base || !isRecord(v)) return null;
  return {
    ...base,
    title: text(v.title),
    bio: text(v.bio),
    solana_address: v.show_wallet === false ? null : text(v.solana_address),
    projects: parseProjects(v.projects),
    badges: parseBadges(v.badges).filter((b) => b.earned_at),
  };
}

const ROLE_VALUES: readonly RoleFilter[] = ["member", "mentor"];

/** Reads ?q=&role=&dept= ; unknown values are ignored. */
export function filtersFromParams(params: URLSearchParams): MemberFilters {
  const role = ROLE_VALUES.find((r) => r === params.get("role")) ?? null;
  const dept = DEPARTMENTS.find((d) => d.value === params.get("dept"))?.value ?? null;
  return { q: (params.get("q") ?? "").trim().slice(0, 80), role, dept };
}

/** The page's own query string (empty values left out). */
export function filtersToSearch(f: MemberFilters): string {
  const p = new URLSearchParams();
  if (f.q.trim()) p.set("q", f.q.trim());
  if (f.role) p.set("role", f.role);
  if (f.dept) p.set("dept", f.dept);
  const s = p.toString();
  return s ? `?${s}` : "";
}

/** GET /members path for a page. */
export function membersPath(f: MemberFilters, cursor: string | null = null, limit = PAGE_SIZE): string {
  const p = new URLSearchParams();
  if (f.q.trim()) p.set("q", f.q.trim());
  if (f.role) p.set("role", f.role);
  if (f.dept) p.set("dept", f.dept);
  if (cursor) p.set("cursor", cursor);
  p.set("limit", String(limit));
  return `/members?${p.toString()}`;
}

export function memberPath(handle: string): string {
  return `/members/${encodeURIComponent(handle)}`;
}

/** Lowercase without Vietnamese diacritics, for search matching. */
export function fold(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();
}
