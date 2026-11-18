// Small runtime checks shared by the admin contracts (lib/admin/*). A malformed row is dropped
// instead of breaking the screen.

import type { Role } from "@/lib/api/types";

export function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export const text = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
export const id = (v: unknown): string | null => (typeof v === "number" ? String(v) : text(v));

const ROLES: readonly Role[] = ["community", "member", "mentor"];
export const role = (v: unknown): Role | null => (ROLES.includes(v as Role) ? (v as Role) : null);

/** An ISO timestamp, or null when missing or unparsable. */
export function timestamp(v: unknown): string | null {
  const s = text(v);
  return s && !Number.isNaN(Date.parse(s)) ? s : null;
}

/** A person as admin screens show them. */
export type AdminPerson = {
  id: string;
  display_name: string | null;
  handle: string | null;
  email: string | null;
  avatar_url: string | null;
};

export function parsePerson(v: unknown): AdminPerson | null {
  if (!isRecord(v)) return null;
  const pid = id(v.id);
  if (!pid) return null;
  return {
    id: pid,
    display_name: text(v.display_name),
    handle: text(v.handle),
    email: text(v.email),
    avatar_url: text(v.avatar_url),
  };
}

/** Name to show: display name, then @handle, then email, then `fallback`. */
export function personName(p: AdminPerson | null | undefined, fallback = "Không rõ"): string {
  return p?.display_name || (p?.handle ? `@${p.handle}` : null) || p?.email || fallback;
}

/** The mono line under the name: email when there is one, else @handle. */
export function personContact(p: AdminPerson): string | null {
  return p.email ?? (p.handle ? `@${p.handle}` : null);
}

export function parseList<T>(v: unknown, parse: (row: unknown) => T | null): T[] {
  return Array.isArray(v) ? v.map(parse).filter((row): row is T => row !== null) : [];
}
