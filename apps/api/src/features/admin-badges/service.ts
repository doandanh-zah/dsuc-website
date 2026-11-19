import type { PoolClient } from "pg";
import type { RouteDatabase } from "../../routes/types.ts";
import type { Account } from "../../accounts.ts";
import { withAdminTransaction, writeAudit } from "../admin-users/audit.ts";
import {
  AdminInputError,
  cursorScope,
  cursorTime,
  decodeCursor,
  encodeCursor,
  invalid,
  missing,
  object,
  queryFields,
  text,
  uuid,
} from "../admin-users/common.ts";
import {
  badgeFields,
  badgeInput,
  validateBadge,
  type BadgeRow,
} from "./validation.ts";
import { evaluate, facts, type Candidate } from "./eligibility.ts";
type Query = Pick<RouteDatabase, "query">;
const candidateColumns = "id,role,status,display_name,handle,email,avatar_url";
const badgeColumns =
  "id,name,description,icon_url,icon,tone,mode,conditions,award_existing,default_note,public,notify,hidden,created_at,updated_at";
const person = (u: Candidate) => ({
  id: u.id,
  display_name: u.display_name,
  handle: u.handle,
  email: u.email,
  avatar_url: u.avatar_url,
});
const snapshot = (b: BadgeRow) => ({
  id: b.id,
  name: b.name,
  icon: b.icon,
  icon_url: b.icon_url,
  tone: b.tone,
});
interface EventRow {
  id: string;
  event_type: string;
  event_at: Date;
  badge_snapshot: Record<string, unknown>;
  recipients_snapshot: Candidate[];
  note: string | null;
}
function eventDto(e: EventRow) {
  const b = e.badge_snapshot,
    actor = b.actor_snapshot as
      | (Candidate & {
          position: string | null;
        })
      | null
      | undefined;
  return {
    id: e.id,
    type: e.event_type,
    at: e.event_at.toISOString(),
    badge: {
      id: b.id,
      name: b.name,
      icon: b.icon,
      icon_url: b.icon_url,
      tone: b.tone,
    },
    recipients: e.recipients_snapshot.map(person),
    note: e.note,
    actor: actor ? { ...person(actor), position: actor.position } : null,
  };
}
async function getBadge(
  db: Query,
  id: string,
  lock = false,
): Promise<BadgeRow> {
  const row = (
    await db.query<BadgeRow>(
      `SELECT ${badgeColumns} FROM badges WHERE id=$1${lock ? " FOR UPDATE" : ""}`,
      [id],
    )
  ).rows[0];
  if (!row) missing();
  return row;
}
async function recipients(db: Query, ids: string[], lock = false) {
  if (!ids.length) return [];
  const rows = (
    await db.query<Candidate>(
      `SELECT ${candidateColumns} FROM users WHERE id=ANY($1::uuid[]) ORDER BY id${lock ? " FOR UPDATE" : ""}`,
      [ids],
    )
  ).rows;
  if (rows.length !== ids.length)
    throw new AdminInputError(404, "user_not_found", "Recipient not found");
  return rows;
}
async function newEvent(
  db: Query,
  b: BadgeRow,
  type: "award" | "auto" | "revoke",
  people: Candidate[],
  actor: Account | null,
  note: string | null,
  at: Date,
) {
  const row = (
    await db.query<EventRow>(
      `INSERT INTO badge_award_events(event_type,badge_id,badge_snapshot,actor_user_id,recipients_snapshot,note,event_at)
 VALUES($1,$2,$3::jsonb,$4,$5::jsonb,$6,$7) RETURNING *`,
      [
        type,
        b.id,
        JSON.stringify({
          ...snapshot(b),
          actor_snapshot: actor
            ? { ...person(actor), position: actor.position }
            : null,
        }),
        actor?.id ?? null,
        JSON.stringify(people.map(person)),
        note,
        at,
      ],
    )
  ).rows[0]!;
  return eventDto(row);
}
async function grant(
  db: PoolClient,
  b: BadgeRow,
  people: Candidate[],
  actor: Account | null,
  note: string | null,
  at: Date,
  type: "award" | "auto",
) {
  const awarded: string[] = [],
    skipped: string[] = [];
  for (const p of people) {
    if (
      type === "auto" &&
      (
        await db.query(
          "SELECT 1 FROM user_badges WHERE user_id=$1 AND badge_id=$2 AND revoked_at IS NOT NULL LIMIT 1",
          [p.id, b.id],
        )
      ).rowCount
    ) {
      skipped.push(p.id);
      continue;
    }
    if (p.status !== "active")
      throw new AdminInputError(
        409,
        "recipient_locked",
        "Cannot award a locked account",
      );
    const row = (
      await db.query<{
        id: string;
      }>(
        `INSERT INTO user_badges(badge_id,user_id,awarded_by,note,awarded_at) VALUES($1,$2,$3,$4,$5)
  ON CONFLICT(user_id,badge_id) WHERE revoked_at IS NULL DO NOTHING RETURNING id`,
        [b.id, p.id, actor?.id ?? null, note, at],
      )
    ).rows[0];
    if (!row) {
      skipped.push(p.id);
      continue;
    }
    awarded.push(p.id);
    if (actor)
      await writeAudit(db, {
        actorId: actor.id,
        action: "award",
        table: "user_badges",
        recordId: row.id,
        before: null,
        after: {
          id: row.id,
          user_id: p.id,
          badge_id: b.id,
          awarded_at: at.toISOString(),
          awarded_by: actor.id,
          note,
        },
      });
    else
      await db.query(
        `INSERT INTO audit_log(actor_source,actor_user_id,action,table_name,record_id,before,after) VALUES('system',NULL,'award','user_badges',$1,NULL,$2::jsonb)`,
        [
          row.id,
          JSON.stringify({
            id: row.id,
            user_id: p.id,
            badge_id: b.id,
            awarded_at: at.toISOString(),
            awarded_by: null,
            source: "badge_automation",
            note,
          }),
        ],
      );
  }
  const event = awarded.length
    ? await newEvent(
        db,
        b,
        type,
        people.filter((p) => awarded.includes(p.id)),
        actor,
        note,
        at,
      )
    : null;
  return { event, awarded, skipped };
}
async function clock(db: Query): Promise<Date> {
  return (
    await db.query<{
      now: Date;
    }>("SELECT clock_timestamp() AS now")
  ).rows[0]!.now;
}
async function adminBadge(db: Query, b: BadgeRow, now: Date) {
  const counts = (
    await db.query<{
      holders_count: number;
      last_awarded_at: Date | null;
    }>(
      "SELECT count(*) FILTER(WHERE revoked_at IS NULL)::int AS holders_count,max(awarded_at) AS last_awarded_at FROM user_badges WHERE badge_id=$1",
      [b.id],
    )
  ).rows[0]!;
  let eligible_count: number | null = null;
  if (b.mode === "auto") {
    eligible_count = 0;
    for (const u of (
      await db.query<Candidate>(
        `SELECT ${candidateColumns} FROM users WHERE status='active' ORDER BY id`,
      )
    ).rows)
      if (evaluate(b.conditions, await facts(db, u), now).eligible)
        eligible_count++;
  }
  return {
    ...badgeInput(b),
    id: b.id,
    holders_count: counts.holders_count,
    last_awarded_at: counts.last_awarded_at?.toISOString() ?? null,
    eligible_count,
    created_at: b.created_at.toISOString(),
    updated_at: b.updated_at.toISOString(),
  };
}
export async function listBadges(db: RouteDatabase) {
  const now = await clock(db),
    items = [];
  for (const b of (
    await db.query<BadgeRow>(
      `SELECT ${badgeColumns} FROM badges ORDER BY created_at DESC,id DESC`,
    )
  ).rows)
    items.push(await adminBadge(db, b, now));
  return { items };
}
export async function readBadge(db: RouteDatabase, id: string) {
  return adminBadge(db, await getBadge(db, id), await clock(db));
}
export async function saveBadge(
  db: RouteDatabase,
  actorId: string,
  id: string | null,
  input: unknown,
) {
  return withAdminTransaction(db, actorId, async (client, actor) => {
    const previous = id ? await getBadge(client, id) : undefined;
    const next = validateBadge(input, previous);
    // A save that awards existing users must lock users BEFORE its badge row.
    const people =
      next.mode === "auto" && next.award_existing && !next.hidden
        ? (
            await client.query<Candidate>(
              `SELECT ${candidateColumns} FROM users WHERE status='active' ORDER BY id FOR UPDATE`,
            )
          ).rows
        : [];
    const assessments = new Map<string, Awaited<ReturnType<typeof facts>>>();
    for (const p of people) assessments.set(p.id, await facts(client, p, true));
    const before = id ? await getBadge(client, id, true) : null;
    const at = await clock(client);
    const params = badgeFields.map((k) =>
      k === "conditions" ? JSON.stringify(next[k]) : next[k],
    );
    const b = (
      await client.query<BadgeRow>(
        id
          ? `UPDATE badges SET ${badgeFields.map((k, i) => `${k}=$${i + 2}${k === "conditions" ? "::jsonb" : ""}`).join(",")},updated_at=$${params.length + 2} WHERE id=$1 RETURNING ${badgeColumns}`
          : `INSERT INTO badges(${badgeFields.join(",")},created_at,updated_at) VALUES(${badgeFields.map((k, i) => `$${i + 1}${k === "conditions" ? "::jsonb" : ""}`).join(",")},$${params.length + 1},$${params.length + 1}) RETURNING ${badgeColumns}`,
        id ? [id, ...params, at] : [...params, at],
      )
    ).rows[0]!;
    const resetBaseline =
      !before ||
      before.mode !== next.mode ||
      JSON.stringify(before.conditions) !== JSON.stringify(next.conditions);
    await writeAudit(client, {
      actorId,
      action: id ? "update" : "create",
      table: "badges",
      recordId: b.id,
      before: before
        ? (badgeInput(before) as unknown as Record<string, unknown>)
        : null,
      after: {
        ...badgeInput(b),
        ...(resetBaseline ? { _auto_since: at.toISOString() } : {}),
      },
    });
    if (people.length) {
      const eligible: Candidate[] = [];
      for (const p of people)
        if (evaluate(b.conditions, assessments.get(p.id)!, at).eligible)
          eligible.push(p);
      if (eligible.length)
        await grant(client, b, eligible, null, b.default_note, at, "auto");
    }
    return adminBadge(client, b, at);
  });
}
export async function deleteBadge(
  db: RouteDatabase,
  actorId: string,
  id: string,
) {
  return withAdminTransaction(db, actorId, async (client) => {
    const b = await getBadge(client, id, true);
    if (
      (
        await client.query(
          "SELECT 1 FROM user_badges WHERE badge_id=$1 LIMIT 1",
          [id],
        )
      ).rowCount ||
      (
        await client.query(
          "SELECT 1 FROM badge_award_events WHERE badge_id=$1 LIMIT 1",
          [id],
        )
      ).rowCount
    )
      throw new AdminInputError(
        409,
        "badge_has_holders",
        "Badge has award history; hide it instead",
      );
    await client.query("DELETE FROM badges WHERE id=$1", [id]);
    await writeAudit(client, {
      actorId,
      action: "delete",
      table: "badges",
      recordId: id,
      before: badgeInput(b) as unknown as Record<string, unknown>,
      after: null,
    });
  });
}
type AwardResult = Awaited<ReturnType<typeof grant>>;
const awardRecordColumns =
  "id,badge_id,user_id,awarded_at,awarded_by,note,revoked_at,revoked_by,revoke_reason";
export function awardBadge(
  db: RouteDatabase,
  actorId: string,
  id: string,
  input: unknown,
  options: { record: true },
): Promise<Record<string, unknown>>;
export function awardBadge(
  db: RouteDatabase,
  actorId: string,
  id: string,
  input: unknown,
): Promise<AwardResult>;
export async function awardBadge(
  db: RouteDatabase,
  actorId: string,
  id: string,
  input: unknown,
  options: { record?: boolean } = {},
) {
  const v = object(input, ["user_ids", "note"], ["user_ids", "note"]),
    note = text(v.note, "note", 300, false, true)!;
  if (
    !Array.isArray(v.user_ids) ||
    !v.user_ids.length ||
    v.user_ids.length > 50
  )
    invalid("user_ids");
  const ids = [
    ...new Set(v.user_ids.map((value) => uuid(value, "user_ids"))),
  ].sort();
  if (options.record && ids.length !== 1) invalid("user_ids");
  return withAdminTransaction(db, actorId, async (client, actor) => {
    const people = await recipients(client, ids, true),
      b = await getBadge(client, id, true);
    if (b.hidden)
      throw new AdminInputError(
        409,
        "badge_hidden",
        "Hidden badges cannot be awarded",
      );
    const result = await grant(
      client,
      b,
      people,
      actor,
      note,
      await clock(client),
      "award",
    );
    // Recipient and badge locks still protect this exact active award identity.
    if (options.record)
      return (
        await client.query(
          `SELECT ${awardRecordColumns} FROM user_badges WHERE badge_id=$1 AND user_id=$2 AND revoked_at IS NULL`,
          [id, ids[0]],
        )
      ).rows[0]! as Record<string, unknown>;
    return result;
  });
}
export async function holders(db: RouteDatabase, id: string) {
  await getBadge(db, id);
  const rows = (
    await db.query<{
      award_id: string;
      awarded_at: Date;
      user: Candidate;
    }>(
      `SELECT ub.id AS award_id,ub.awarded_at,to_jsonb(u) AS user FROM user_badges ub JOIN users u ON u.id=ub.user_id WHERE ub.badge_id=$1 AND ub.revoked_at IS NULL ORDER BY ub.awarded_at,ub.id`,
      [id],
    )
  ).rows;
  return {
    items: rows.map((r) => ({
      award_id: r.award_id,
      user: { ...person(r.user), role: r.user.role },
      awarded_at: r.awarded_at.toISOString(),
    })),
  };
}
type BadgeEvent = ReturnType<typeof eventDto>;
export function revokeAward(
  db: RouteDatabase,
  actorId: string,
  id: string,
  input: unknown,
  options: { record: true },
): Promise<Record<string, unknown>>;
export function revokeAward(
  db: RouteDatabase,
  actorId: string,
  id: string,
  input: unknown,
): Promise<BadgeEvent>;
export async function revokeAward(
  db: RouteDatabase,
  actorId: string,
  id: string,
  input: unknown,
  options: { record?: boolean } = {},
) {
  const v = object(input, ["reason"], ["reason"]),
    reason = text(v.reason, "reason", 300, false, true)!;
  return withAdminTransaction(db, actorId, async (client, actor) => {
    const ref = (
      await client.query<{
        user_id: string;
        badge_id: string;
      }>("SELECT user_id,badge_id FROM user_badges WHERE id=$1", [id])
    ).rows[0];
    if (!ref) missing();
    const people = await recipients(client, [ref.user_id], true),
      b = await getBadge(client, ref.badge_id, true);
    const before = (
      await client.query("SELECT * FROM user_badges WHERE id=$1 FOR UPDATE", [
        id,
      ])
    ).rows[0]!;
    if (before.revoked_at)
      throw new AdminInputError(
        409,
        "already_revoked",
        "Award is already revoked",
      );
    const at = await clock(client);
    await client.query(
      "UPDATE user_badges SET revoked_at=$2,revoked_by=$3,revoke_reason=$4 WHERE id=$1",
      [id, at, actorId, reason],
    );
    await writeAudit(client, {
      actorId,
      action: "revoke",
      table: "user_badges",
      recordId: id,
      before,
      after: {
        ...before,
        revoked_at: at.toISOString(),
        revoked_by: actorId,
        revoke_reason: reason,
      },
    });
    const event = await newEvent(
      client,
      b,
      "revoke",
      people,
      actor,
      reason,
      at,
    );
    if (options.record)
      return (
        await client.query(
          `SELECT ${awardRecordColumns} FROM user_badges WHERE id=$1`,
          [id],
        )
      ).rows[0]! as Record<string, unknown>;
    return event;
  });
}
export async function history(db: RouteDatabase, params: URLSearchParams) {
  queryFields(params, ["cursor", "type", "badge", "since"]);
  const type = params.get("type"),
    badge = params.get("badge"),
    since = params.get("since");
  if (type !== null && !["award", "auto", "revoke"].includes(type))
    invalid("type", "invalid_query", 400);
  if (badge !== null) uuid(badge, "badge");
  if (
    since !== null &&
    (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|[+-]\d\d:\d\d)$/.test(
      since,
    ) ||
      !Number.isFinite(Date.parse(since)))
  )
    invalid("since", "invalid_query", 400);
  if (since !== null) {
    const date = since.slice(0, 10);
    if (
      date.startsWith("0000-") ||
      new Date(date + "T00:00:00Z").toISOString().slice(0, 10) !== date
    )
      invalid("since", "invalid_query", 400);
  }
  const scope = cursorScope(["badge_award_events", type, badge, since]),
    cursor = decodeCursor(params.get("cursor"), scope);
  const rows = (
    await db.query<
      EventRow & {
        cursor_at: string;
      }
    >(
      `SELECT *,${cursorTime("event_at")} AS cursor_at FROM badge_award_events
 WHERE($1::text IS NULL OR event_type=$1) AND($2::uuid IS NULL OR badge_id=$2) AND($3::timestamptz IS NULL OR event_at >= $3)
 AND($4::timestamptz IS NULL OR(event_at,id)<($4,$5::uuid)) ORDER BY event_at DESC,id DESC LIMIT 21`,
      [type, badge, since, cursor?.at ?? null, cursor?.id ?? null],
    )
  ).rows;
  const items = rows.slice(0, 20),
    last = items.at(-1);
  return {
    items: items.map(eventDto),
    next_cursor: rows.length > 20 && last ? encodeCursor(scope, last) : null,
  };
}
/** Caller has already locked userId. Never acquire membership/actor locks here. */
export async function reconcileForUser(
  client: PoolClient,
  userId: string,
  now: Date,
): Promise<number> {
  const u = (
    await client.query<Candidate>(
      `SELECT ${candidateColumns} FROM users WHERE id=$1`,
      [userId],
    )
  ).rows[0];
  if (!u || u.status !== "active") return 0;
  const assessmentFacts = await facts(client, u, true);
  const badges = (
    await client.query<BadgeRow>(
      `SELECT ${badgeColumns} FROM badges WHERE mode='auto' AND NOT hidden ORDER BY id FOR UPDATE`,
    )
  ).rows;
  now = await clock(client);
  let count = 0;
  for (const b of badges) {
    if (
      (
        await client.query(
          "SELECT 1 FROM user_badges WHERE user_id=$1 AND badge_id=$2",
          [userId, b.id],
        )
      ).rowCount
    )
      continue;
    const assessment = evaluate(b.conditions, assessmentFacts, now);
    if (!assessment.eligible) continue;
    const audit = (
      await client.query<{
        since: string;
      }>(
        `SELECT after->>'_auto_since' AS since FROM audit_log WHERE table_name='badges' AND record_id=$1 AND after ? '_auto_since' ORDER BY created_at DESC,id DESC LIMIT 1`,
        [b.id],
      )
    ).rows[0];
    const since = audit?.since ? new Date(audit.since) : null;
    if (
      !since ||
      !Number.isFinite(since.getTime()) ||
      !assessment.achievedAt ||
      assessment.achievedAt <= since
    )
      continue;
    count += (await grant(client, b, [u], null, b.default_note, now, "auto"))
      .awarded.length;
  }
  return count;
}
export async function reconcileAutomaticBadges(
  db: RouteDatabase,
  userId?: string,
) {
  const ids = userId
    ? [uuid(userId, "user_id")]
    : (
        await db.query<{
          id: string;
        }>("SELECT id FROM users WHERE status='active' ORDER BY id")
      ).rows.map((r) => r.id);
  let count = 0;
  for (const id of ids) {
    const client = await db.connect();
    try {
      await client.query("BEGIN");
      const u = (
        await client.query("SELECT id FROM users WHERE id=$1 FOR UPDATE", [id])
      ).rows[0];
      if (u) count += await reconcileForUser(client, id, await clock(client));
      await client.query("COMMIT");
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  }
  return { awarded: count };
}
export async function myBadges(db: RouteDatabase, userId: string) {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const u = (
      await client.query<{
        status: string;
      }>("SELECT status FROM users WHERE id=$1 FOR UPDATE", [userId])
    ).rows[0];
    if (!u) missing();
    if (u.status !== "active")
      throw new AdminInputError(403, "account_locked", "Account locked");
    await reconcileForUser(client, userId, await clock(client));
    const rows = (
      await client.query<
        BadgeRow & {
          earned_at: Date | null;
        }
      >(
        `SELECT b.id,b.name,b.description,b.icon_url,b.icon,ub.awarded_at AS earned_at FROM badges b
  LEFT JOIN user_badges ub ON ub.badge_id=b.id AND ub.user_id=$1 AND ub.revoked_at IS NULL WHERE NOT b.hidden OR ub.id IS NOT NULL ORDER BY b.created_at,b.id`,
        [userId],
      )
    ).rows;
    await client.query("COMMIT");
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      icon_url: r.icon_url,
      icon: r.icon,
      earned_at: r.earned_at?.toISOString() ?? null,
    }));
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}
