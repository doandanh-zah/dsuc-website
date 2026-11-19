// Mock backend for awarding / revoking badges and the award history (lib/admin/badge-awards.ts).
// Awards live with the badges (./mock-badges.ts, `dsuc.mockBadgeAwards`), so an award made here
// shows up on the Profile and public profile after a reload. History rows are append-only.
//
//   localStorage.removeItem("dsuc.mockBadgeAwardEvents")   // back to the seeded history

import type { AdminPerson } from "@/lib/admin/parse";
import { AWARD_LIMITS, type AwardActor, type AwardEvent, type AwardEventType } from "@/lib/admin/badge-awards";
import { ApiError } from "./errors";
import { actorOf, readMockAdminUsers, writeAudit, type MockAdminUser } from "./mock-admin";
import { readMockAwards, readMockBadges, writeMockAwards, type MockBadge, type MockBadgeAward } from "./mock-badges";
import type { Me } from "./types";

export const MOCK_AWARD_EVENTS_STORAGE_KEY = "dsuc.mockBadgeAwardEvents";
const SELF_ID = "mock-user";
const PAGE = 20;

function readEvents(): AwardEvent[] | null {
  try {
    const raw = globalThis.localStorage?.getItem(MOCK_AWARD_EVENTS_STORAGE_KEY);
    if (raw == null) return null;
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as AwardEvent[]) : null;
  } catch {
    return null;
  }
}

function writeEvents(rows: AwardEvent[]): void {
  try {
    globalThis.localStorage?.setItem(MOCK_AWARD_EVENTS_STORAGE_KEY, JSON.stringify(rows));
  } catch {
    // Storage full or blocked: the change lasts until the next read only.
  }
}

function mockId(prefix: string): string {
  return `${prefix}-${globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`}`;
}

/** Everyone the admin mock knows, the signed-in user included. */
function people(me: Me | null): MockAdminUser[] {
  const users = readMockAdminUsers();
  if (!me || users.some((u) => u.id === me.id)) return users;
  return [
    {
      ...actorOf(me),
      display_name: me.display_name ?? "Bạn (tài khoản mock)",
      role: me.role,
      department: me.department ?? null,
      position: me.position ?? null,
      created_at: me.created_at,
    },
    ...users,
  ];
}

const person = (u: MockAdminUser | undefined, fallbackId: string): AdminPerson =>
  u ? { id: u.id, display_name: u.display_name, handle: u.handle, email: u.email, avatar_url: u.avatar_url } : { id: fallbackId, display_name: null, handle: null, email: null, avatar_url: null };

const badgeRef = (b: MockBadge) => ({ id: b.id, name: b.name, icon: b.icon, icon_url: b.icon_url, tone: b.tone });

/** The seeded history: one row per seeded award. */
function seedEvents(me: Me | null): AwardEvent[] {
  const all = people(me);
  const badges = new Map(readMockBadges().map((b) => [b.id, b]));
  return readMockAwards()
    .flatMap((w): AwardEvent[] => {
      const b = badges.get(w.badge_id);
      if (!b) return [];
      const actorUser = w.by ? all.find((u) => u.id === w.by?.id) : undefined;
      return [
        {
          id: `ev-${w.id}`,
          type: w.by ? "award" : "auto",
          at: w.awarded_at,
          badge: badgeRef(b),
          recipients: [person(all.find((u) => u.id === w.user_id), w.user_id)],
          note: w.note ?? (w.by ? null : b.description),
          actor: w.by ? { ...w.by, position: actorUser?.position ?? null } : null,
        },
      ];
    })
    .sort((a, b) => b.at.localeCompare(a.at));
}

const events = (me: Me | null) => readEvents() ?? seedEvents(me);

function body(init: RequestInit | undefined): Record<string, unknown> {
  try {
    const parsed: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : {};
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
  } catch {
    // fall through
  }
  throw new ApiError(400, "bad_request", "Body không hợp lệ (mock).");
}

const noteOf = (v: unknown) => (typeof v === "string" ? v.trim() : "");

function actorWithPosition(me: Me): AwardActor {
  return { ...actorOf(me), position: me.position ?? null };
}

/**
 * /admin/badges/:id/holders, /admin/badges/:id/awards and /admin/badge-awards…;
 * `undefined` for other paths. The caller has already checked that `me` is an admin.
 */
export function mockBadgeAwardsFetch(method: string, pathname: string, params: URLSearchParams, init: RequestInit | undefined, me: Me): unknown {
  const byBadge = /^\/admin\/badges\/([^/]+)\/(holders|awards)$/.exec(pathname);
  if (byBadge) {
    const badge = readMockBadges().find((b) => b.id === decodeURIComponent(byBadge[1]));
    if (!badge) throw new ApiError(404, "not_found", "Không tìm thấy huy hiệu.");
    const awards = readMockAwards();
    const all = people(me);

    if (byBadge[2] === "holders" && method === "GET") {
      return {
        items: awards
          .filter((w) => w.badge_id === badge.id && !w.revoked)
          .sort((a, b) => b.awarded_at.localeCompare(a.awarded_at))
          .map((w) => {
            const u = all.find((x) => x.id === w.user_id);
            return { award_id: w.id, awarded_at: w.awarded_at, user: { ...person(u, w.user_id), role: u?.role ?? null } };
          }),
      };
    }

    if (byBadge[2] === "awards" && method === "POST") {
      if (badge.hidden) throw new ApiError(409, "badge_hidden", "Huy hiệu đang ẩn: không trao thêm được.");
      const input = body(init);
      const note = noteOf(input.note);
      if (!note) throw new ApiError(400, "note_required", "Ghi chú là bắt buộc.");
      if ([...note].length > AWARD_LIMITS.note) throw new ApiError(400, "note_too_long", `Ghi chú tối đa ${AWARD_LIMITS.note} ký tự.`);
      const ids = [...new Set(Array.isArray(input.user_ids) ? input.user_ids.filter((x): x is string => typeof x === "string") : [])];
      if (ids.length === 0) throw new ApiError(400, "no_recipients", "Chọn ít nhất một người.");
      if (ids.length > AWARD_LIMITS.recipients) throw new ApiError(400, "too_many_recipients", `Tối đa ${AWARD_LIMITS.recipients} người mỗi lần.`);
      const unknown = ids.find((uid) => !all.some((u) => u.id === uid));
      if (unknown) throw new ApiError(404, "user_not_found", "Không tìm thấy người nhận.");

      const held = new Set(awards.filter((w) => w.badge_id === badge.id && !w.revoked).map((w) => w.user_id));
      const awarded = ids.filter((uid) => !held.has(uid));
      const skipped = ids.filter((uid) => held.has(uid));
      if (awarded.length === 0) return { event: null, awarded, skipped };

      // Read the history before the awards change: an unwritten history is seeded from the awards.
      const history = events(me);
      const now = new Date().toISOString();
      const actor = actorOf(me);
      const created: MockBadgeAward[] = awarded.map((uid) => ({ id: mockId("aw"), badge_id: badge.id, user_id: uid, awarded_at: now, by: actor, note, revoked: null }));
      writeMockAwards([...awards, ...created]);
      const event: AwardEvent = {
        id: mockId("ev"),
        type: "award",
        at: now,
        badge: badgeRef(badge),
        recipients: awarded.map((uid) => person(all.find((u) => u.id === uid), uid)),
        note,
        actor: actorWithPosition(me),
      };
      writeEvents([event, ...history]);
      for (const r of event.recipients) {
        const granted = created.find((w) => w.user_id === r.id)!;
        writeAudit({ actor_user_id: me.id, action: "award", table_name: "user_badges", record_id: granted.id, before: null, after: { ...granted } });
      }
      return { event, awarded, skipped };
    }
    return undefined;
  }

  const revoke = /^\/admin\/badge-awards\/([^/]+)\/revoke$/.exec(pathname);
  if (revoke && method === "POST") {
    const awards = readMockAwards();
    const index = awards.findIndex((w) => w.id === decodeURIComponent(revoke[1]));
    if (index === -1) throw new ApiError(404, "not_found", "Không tìm thấy lượt trao.");
    const award = awards[index];
    if (award.revoked) throw new ApiError(409, "already_revoked", "Huy hiệu này đã được thu hồi.");
    const reason = noteOf(body(init).reason);
    if (!reason) throw new ApiError(400, "reason_required", "Nhập lý do thu hồi.");
    if ([...reason].length > AWARD_LIMITS.note) throw new ApiError(400, "note_too_long", `Lý do tối đa ${AWARD_LIMITS.note} ký tự.`);
    const badge = readMockBadges().find((b) => b.id === award.badge_id);
    const history = events(me);
    const now = new Date().toISOString();
    const actor = actorOf(me);
    writeMockAwards(awards.map((w, i) => (i === index ? { ...w, revoked: { at: now, by: actor, reason } } : w)));
    const recipient = person(people(me).find((u) => u.id === award.user_id), award.user_id);
    const event: AwardEvent = {
      id: mockId("ev"),
      type: "revoke",
      at: now,
      badge: badge ? badgeRef(badge) : { id: award.badge_id, name: award.badge_id, icon: "award", icon_url: null, tone: "graphite" },
      recipients: [recipient],
      note: reason,
      actor: actorWithPosition(me),
    };
    writeEvents([event, ...history]);
    writeAudit({ actor_user_id: me.id, action: "revoke", table_name: "user_badges", record_id: award.id, before: { ...award }, after: { ...award, revoked: { at: now, by: actor, reason } } });
    return event;
  }

  if (pathname === "/admin/badge-awards" && method === "GET") {
    const type = params.get("type") as AwardEventType | null;
    const badgeId = params.get("badge");
    const since = params.get("since");
    const rows = events(me).filter(
      (e) => (!type || e.type === type) && (!badgeId || e.badge.id === badgeId) && (!since || e.at >= since),
    );
    const offset = Math.max(0, Number(params.get("cursor")) || 0);
    return { items: rows.slice(offset, offset + PAGE), next_cursor: offset + PAGE < rows.length ? String(offset + PAGE) : null };
  }

  return undefined;
}

/** For tests: the seeded history before anything is written. */
export const mockSeedAwardEvents = (me: Me | null = null) => seedEvents(me);
export { SELF_ID as MOCK_SELF_ID };
