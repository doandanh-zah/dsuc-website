// Admin · "Huy hiệu" — awarding, revoking and the award history: TENTATIVE contract (Backend has
// not published one yet; docs/DECISIONS.md, 2026-11-18). Paths, types, runtime checks, form rules
// and the CSV export live here.
//
//   GET  /admin/badges/:id/holders               -> { items: BadgeHolder[] }   active awards of one badge
//   POST /admin/badges/:id/awards                body: { user_ids, note }
//        -> { event: AwardEvent, awarded: string[], skipped: string[] }  (skipped = already held)
//        409 `badge_hidden` for a hidden badge; 400 `note_required`, `no_recipients`, `too_many_recipients`
//   POST /admin/badge-awards/:awardId/revoke     body: { reason }  -> AwardEvent (type "revoke")
//        409 `already_revoked`; 400 `reason_required`
//   GET  /admin/badge-awards?cursor=&type=&badge=&since=
//        -> { items: AwardEvent[], next_cursor }   newest first; read-only (rows are never edited)
//
// Server rules: every /admin/* endpoint is admin-only; one award / revoke = one audit row
// (action `award` / `revoke`, table `user_badges`) in the same transaction; history rows are immutable (a revoke
// is a new row). Automatic awards made by the server appear with `type: "auto"` and `actor: null`.

import type { ApiFetch } from "@/lib/api/client";
import type { BadgeIcon } from "@/lib/profile/badges";
import { BADGE_ICONS, BADGE_TONES, type BadgeTone } from "./badges";
import { formatDateTime } from "./format";
import { id, isRecord, parseList, parsePerson, personName, role, text, timestamp, type AdminPerson } from "./parse";
import type { Role } from "@/lib/api/types";

export const AWARD_EVENT_TYPES = ["award", "auto", "revoke"] as const;
export type AwardEventType = (typeof AWARD_EVENT_TYPES)[number];

export const AWARD_TYPE_LABELS: Record<AwardEventType, string> = { award: "Trao", auto: "Tự động", revoke: "Thu hồi" };

/** History range filter, in days; null = everything. */
export const AWARD_RANGES = [
  { value: "30", label: "30 ngày qua", days: 30 },
  { value: "90", label: "90 ngày qua", days: 90 },
  { value: "365", label: "12 tháng qua", days: 365 },
  { value: "all", label: "Mọi lúc", days: null },
] as const;
export type AwardRange = (typeof AWARD_RANGES)[number]["value"];

export const AWARD_LIMITS = { note: 300, recipients: 50 } as const;

export const AWARD_PATHS = {
  holders: (badgeId: string) => `/admin/badges/${encodeURIComponent(badgeId)}/holders`,
  award: (badgeId: string) => `/admin/badges/${encodeURIComponent(badgeId)}/awards`,
  revoke: (awardId: string) => `/admin/badge-awards/${encodeURIComponent(awardId)}/revoke`,
  history: (q: { cursor?: string | null; type?: AwardEventType | null; badge?: string | null; since?: string | null }) => {
    const p = new URLSearchParams();
    if (q.cursor !== null && q.cursor !== undefined) p.set("cursor", q.cursor);
    if (q.type) p.set("type", q.type);
    if (q.badge) p.set("badge", q.badge);
    if (q.since) p.set("since", q.since);
    const s = p.toString();
    return s ? `/admin/badge-awards?${s}` : "/admin/badge-awards";
  },
} as const;

/** The badge as a history row shows it (a snapshot: the name at the time). */
export type AwardBadgeRef = { id: string; name: string; icon: BadgeIcon; icon_url: string | null; tone: BadgeTone };

/** Admin who acted, with their position for "Trần Minh Khoa (Core lead)". */
export type AwardActor = AdminPerson & { position: string | null };

export type AwardEvent = {
  id: string;
  type: AwardEventType;
  at: string;
  badge: AwardBadgeRef;
  recipients: AdminPerson[];
  /** Award note, or the revoke reason. */
  note: string | null;
  /** null = the system (automatic award). */
  actor: AwardActor | null;
};

export type BadgeHolder = { award_id: string; user: AdminPerson & { role: Role | null }; awarded_at: string };

export type AwardResult = { event: AwardEvent | null; awarded: string[]; skipped: string[] };

export type AwardPage = { items: AwardEvent[]; next_cursor: string | null };

function parseBadgeRef(v: unknown): AwardBadgeRef | null {
  if (!isRecord(v)) return null;
  const bid = id(v.id);
  const name = text(v.name);
  if (!bid || !name) return null;
  const icon = BADGE_ICONS.find((i) => i === v.icon) ?? "award";
  const tone = BADGE_TONES.find((t) => t === v.tone) ?? "blue";
  const url = text(v.icon_url);
  return { id: bid, name, icon, tone, icon_url: url && /^https?:\/\//i.test(url) ? url : null };
}

export function parseAwardEvent(v: unknown): AwardEvent | null {
  if (!isRecord(v)) return null;
  const eid = id(v.id);
  const at = timestamp(v.at);
  const type = AWARD_EVENT_TYPES.find((t) => t === v.type);
  const badge = parseBadgeRef(v.badge);
  if (!eid || !at || !type || !badge) return null;
  const actorPerson = v.actor == null ? null : parsePerson(v.actor);
  return {
    id: eid,
    type,
    at,
    badge,
    recipients: parseList(v.recipients, parsePerson),
    note: text(v.note),
    actor: actorPerson && isRecord(v.actor) ? { ...actorPerson, position: text(v.actor.position) } : null,
  };
}

export function parseAwardPage(v: unknown): AwardPage {
  if (!isRecord(v)) return { items: [], next_cursor: null };
  return { items: parseList(v.items, parseAwardEvent), next_cursor: typeof v.next_cursor === "string" ? v.next_cursor : null };
}

export function parseHolder(v: unknown): BadgeHolder | null {
  if (!isRecord(v)) return null;
  const award_id = id(v.award_id);
  const user = parsePerson(v.user);
  const at = timestamp(v.awarded_at);
  if (!award_id || !user || !at) return null;
  return { award_id, user: { ...user, role: isRecord(v.user) ? role(v.user.role) : null }, awarded_at: at };
}

const strings = (v: unknown) => (Array.isArray(v) ? v.map(id).filter((s): s is string => s !== null) : []);

export function parseAwardResult(v: unknown): AwardResult {
  if (!isRecord(v)) return { event: null, awarded: [], skipped: [] };
  return { event: parseAwardEvent(v.event), awarded: strings(v.awarded), skipped: strings(v.skipped) };
}

// ---- Form rules ---------------------------------------------------------------------------

export function validateNote(note: string, what: "award" | "revoke"): string | undefined {
  const n = [...note.trim()].length;
  if (n === 0) return what === "award" ? "Ghi chú là bắt buộc." : "Nhập lý do thu hồi.";
  if (n > AWARD_LIMITS.note) return `Tối đa ${AWARD_LIMITS.note} ký tự.`;
  return undefined;
}

export function validateRecipients(count: number): string | undefined {
  if (count === 0) return "Chọn ít nhất một người.";
  if (count > AWARD_LIMITS.recipients) return `Tối đa ${AWARD_LIMITS.recipients} người mỗi lần.`;
  return undefined;
}

/** ISO date `days` ago (for `since`), or null for "Mọi lúc". */
export function sinceFor(range: AwardRange, now: Date = new Date()): string | null {
  const days = AWARD_RANGES.find((r) => r.value === range)?.days ?? null;
  return days === null ? null : new Date(now.getTime() - days * 86_400_000).toISOString();
}

/** "Trần Minh Khoa (Core lead)", "Hệ thống" for automatic awards. */
export function actorLabel(actor: AwardActor | null, positionLabels: Record<string, string> = {}): string {
  if (!actor) return "Hệ thống";
  const name = personName(actor);
  const pos = actor.position ? (positionLabels[actor.position] ?? actor.position) : null;
  return pos ? `${name} (${pos})` : name;
}

/** "Trần Khoa, Hà Vy"; from 4 people on: "12 người". */
export function recipientsLabel(people: AdminPerson[]): string {
  if (people.length === 0) return "—";
  if (people.length > 3) return `${people.length} người`;
  return people.map((p) => personName(p)).join(", ");
}

// ---- CSV ----------------------------------------------------------------------------------

/**
 * One CSV cell (RFC 4180): quoted when it holds a comma, quote, CR or LF, with quotes doubled.
 * Against CSV/formula injection (OWASP), a cell starting with = + - @ (or tab / CR) gets a leading
 * apostrophe, so a spreadsheet shows it as text instead of running it.
 */
export function csvCell(value: string | null | undefined): string {
  let s = value ?? "";
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export const CSV_HEADER = ["Thời gian", "Loại", "Huy hiệu", "Người nhận", "Ghi chú", "Thực hiện bởi"];

/** The history as CSV text: UTF-8 BOM (Excel reads the Vietnamese right), CRLF line ends. */
export function awardsToCsv(rows: AwardEvent[], positionLabels: Record<string, string> = {}): string {
  const lines = [CSV_HEADER, ...rows.map((r) => [
    formatDateTime(r.at),
    AWARD_TYPE_LABELS[r.type],
    r.badge.name,
    r.recipients.map((p) => personName(p)).join("; "),
    r.note ?? "",
    actorLabel(r.actor, positionLabels),
  ])];
  return `﻿${lines.map((cells) => cells.map(csvCell).join(",")).join("\r\n")}\r\n`;
}

// ---- API ----------------------------------------------------------------------------------

export function badgeAwardsApi(fetcher: ApiFetch) {
  return {
    holders: async (badgeId: string) => {
      const raw = await fetcher<unknown>(AWARD_PATHS.holders(badgeId));
      return parseList(isRecord(raw) ? raw.items : raw, parseHolder);
    },
    award: async (badgeId: string, userIds: string[], note: string) =>
      parseAwardResult(await fetcher<unknown>(AWARD_PATHS.award(badgeId), { method: "POST", body: JSON.stringify({ user_ids: userIds, note: note.trim() }) })),
    revoke: async (awardId: string, reason: string) => {
      const ev = parseAwardEvent(await fetcher<unknown>(AWARD_PATHS.revoke(awardId), { method: "POST", body: JSON.stringify({ reason: reason.trim() }) }));
      if (!ev) throw new Error("Phản hồi không hợp lệ.");
      return ev;
    },
    history: async (q: Parameters<typeof AWARD_PATHS.history>[0]) => parseAwardPage(await fetcher<unknown>(AWARD_PATHS.history(q))),
  };
}


/** Bound CSV exports and reject cursor cycles instead of requesting the same page forever. */
export async function collectAwardPages(load: (cursor: string | null) => Promise<AwardPage>, limit: number): Promise<AwardEvent[]> {
  const rows: AwardEvent[] = [];
  const visited = new Set<string | null>();
  let cursor: string | null = null;
  do {
    if (visited.has(cursor) || visited.size >= limit) throw new Error("Máy chủ lặp lại trang hoặc trả quá nhiều trang rỗng. Vui lòng thử lại.");
    visited.add(cursor);
    const page = await load(cursor);
    rows.push(...page.items.slice(0, limit - rows.length));
    cursor = page.next_cursor;
  } while (cursor !== null && rows.length < limit);
  return rows;
}
