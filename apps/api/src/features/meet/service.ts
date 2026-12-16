import { randomBytes } from "node:crypto";
import type { PoolClient } from "pg";
import type { Account } from "../../accounts.ts";
import type { RouteDatabase } from "../../routes/types.ts";
import { emailConfig, sendViaResendBatches } from "../admin-emails/resend.ts";
import {
  buildGoogleCalendarUrl,
  buildIcsContent,
  computeTopWindows,
  formatReadableDateTime,
  formatReadableRange,
  type MeetWindow,
} from "./calendar.ts";
import {
  MeetInputError,
  type AddMeetInvitesInput,
  type CreateMeetRoomInput,
  type FinalizeMeetRoomInput,
  type MeetMode,
  type MeetRoomKind,
  type UpdateMeetRoomInput,
} from "./validation.ts";

const SLUG_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
const VALID_EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export interface MeetEmailNotification {
  attempted: boolean;
  recipient_count: number;
  sent_count: number;
  failed_count: number;
  error: string | null;
}

export interface MeetRoomSummaryDto {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  location: string | null;
  room_kind: MeetRoomKind;
  auto_finalize: boolean;
  mode: MeetMode;
  dates: string[];
  start_minute: number;
  end_minute: number;
  slot_minutes: number;
  duration_minutes: number;
  timezone: string;
  voting_deadline: string;
  is_club_visible: boolean;
  status: "open" | "finalized";
  finalized_start_at: string | null;
  finalized_end_at: string | null;
  finalized_by: string | null;
  created_by: string;
  created_by_name: string | null;
  created_by_handle: string | null;
  created_by_avatar_url: string | null;
  created_at: string;
  invite_count: number;
  voter_count: number;
  has_voted: boolean;
  is_creator: boolean;
  is_invited: boolean;
  google_calendar_url: string | null;
  ics_path: string | null;
}

export interface MeetInviteDto {
  user_id: string;
  display_name: string | null;
  handle: string | null;
  avatar_url: string | null;
  role: string;
  department: string | null;
  notified_at: string | null;
  created_at: string;
}

export interface MeetVoteDto {
  user_id: string;
  display_name: string | null;
  handle: string | null;
  avatar_url: string | null;
  department: string | null;
  slots: string[];
  updated_at: string;
}

export interface MeetRoomDetailDto extends MeetRoomSummaryDto {
  invites: MeetInviteDto[];
  votes: MeetVoteDto[];
  my_slots: string[];
  top_windows: MeetWindow[];
}

export interface MeetTickReport {
  skipped_locked: boolean;
  finalized_count: number;
  finalized_slugs: string[];
  deleted_finalized_count: number;
  deleted_empty_count: number;
  emails_sent: number;
  emails_failed: number;
}

interface MeetRoomRow {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  location: string | null;
  room_kind: MeetRoomKind;
  auto_finalize: boolean;
  mode: MeetMode;
  dates: string[];
  start_minute: number;
  end_minute: number;
  slot_minutes: number;
  duration_minutes: number;
  timezone: string;
  voting_deadline: Date | string;
  is_club_visible: boolean;
  status: "open" | "finalized";
  finalized_start_at: Date | string | null;
  finalized_end_at: Date | string | null;
  finalized_by: string | null;
  created_by: string;
  created_by_name: string | null;
  created_by_handle: string | null;
  created_by_avatar_url: string | null;
  created_at: Date | string;
}

function toIso(value: Date | string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function generateSlug(length = 8): string {
  const bytes = randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) {
    out += SLUG_ALPHABET[bytes[i]! % SLUG_ALPHABET.length];
  }
  return out;
}

function roomWebUrl(slug: string): string {
  return `https://dsuc.website/meet/${encodeURIComponent(slug)}`;
}

function roomIcsPath(slug: string): string {
  return `/meet/rooms/${encodeURIComponent(slug)}/calendar.ics`;
}

function roomIcsAbsoluteUrl(slug: string): string {
  return `https://api.dsuc.website${roomIcsPath(slug)}`;
}

async function resolveInviteeTargets(
  client: PoolClient,
  input: {
    invite_user_ids: string[];
    invite_department_key: string | null;
    invite_all_members: boolean;
  },
  excludeUserId: string,
): Promise<Array<{ id: string; email: string | null }>> {
  if (input.invite_department_key) {
    const dept = await client.query<{ key: string }>(
      "SELECT key FROM departments WHERE key = $1",
      [input.invite_department_key],
    );
    if (dept.rowCount === 0) {
      throw new MeetInputError(
        422,
        "invalid_field",
        "Unknown invite_department_key",
        "invite_department_key",
      );
    }
  }

  const conditions: string[] = [];
  const params: unknown[] = [excludeUserId];

  if (input.invite_all_members) {
    conditions.push("TRUE");
  } else {
    if (input.invite_user_ids.length > 0) {
      params.push(input.invite_user_ids);
      conditions.push(`id = ANY($${params.length}::uuid[])`);
    }
    if (input.invite_department_key) {
      params.push(input.invite_department_key);
      conditions.push(`department = $${params.length}`);
    }
  }

  if (conditions.length === 0) return [];

  const rows = (
    await client.query<{ id: string; email: string | null }>(
      `SELECT id::text, lower(trim(email)) AS email
       FROM users
       WHERE status = 'active'
         AND role IN ('member', 'mentor')
         AND id <> $1::uuid
         AND (${conditions.join(" OR ")})
       ORDER BY id ASC`,
      params,
    )
  ).rows;

  return rows;
}

function validEmailsFrom(users: ReadonlyArray<{ email: string | null }>): string[] {
  const set = new Set<string>();
  for (const u of users) {
    const email = u.email?.trim().toLowerCase();
    if (email && VALID_EMAIL_RE.test(email)) {
      set.add(email);
    }
  }
  return [...set];
}

async function sendMeetInviteEmails(
  db: RouteDatabase,
  room: {
    id: string;
    slug: string;
    title: string;
    description: string | null;
    location: string | null;
    duration_minutes: number;
    timezone: string;
    voting_deadline: string;
  },
  creatorName: string,
  targets: ReadonlyArray<{ id: string; email: string | null }>,
): Promise<MeetEmailNotification> {
  const recipients = validEmailsFrom(targets);
  if (recipients.length === 0) {
    return {
      attempted: false,
      recipient_count: 0,
      sent_count: 0,
      failed_count: 0,
      error: null,
    };
  }
  if (!emailConfig().configured) {
    return {
      attempted: false,
      recipient_count: recipients.length,
      sent_count: 0,
      failed_count: 0,
      error: "RESEND_API_KEY chưa được cấu hình trên máy chủ.",
    };
  }

  try {
    const url = roomWebUrl(room.slug);
    const deadlineText = formatReadableDateTime(room.voting_deadline, room.timezone);
    const lines: string[] = [
      `**${creatorName}** vừa mời bạn chọn khung giờ rảnh cho cuộc họp **${room.title}**.`,
    ];
    if (room.description?.trim()) {
      lines.push(`> ${room.description.trim().replace(/\n+/g, "\n> ")}`);
    }
    const meta: string[] = [
      `- **Thời lượng dự kiến:** ${room.duration_minutes} phút`,
      `- **Hạn chốt chọn lịch:** ${deadlineText}`,
    ];
    if (room.location?.trim()) {
      meta.push(`- **Địa điểm / Link:** ${room.location.trim()}`);
    }
    lines.push(meta.join("\n"));
    lines.push(`Bấm nút bên dưới để đánh dấu khung giờ bạn rảnh tại [dsuc.website/meet/${room.slug}](${url}).`);

    const delivery = await sendViaResendBatches({
      recipients,
      subject: `[DSUC Meet] Mời chọn lịch họp: ${room.title}`.slice(0, 200),
      bodyMarkdown: lines.join("\n\n"),
      ctaLabel: "Chọn khung giờ rảnh",
      ctaUrl: url,
      badgeLabel: "DSUC MEET",
    });

    if (delivery.sentCount > 0) {
      const notifiedIds = targets
        .filter((t) => t.email && VALID_EMAIL_RE.test(t.email.trim()))
        .map((t) => t.id);
      if (notifiedIds.length > 0) {
        await db
          .query(
            `UPDATE meet_invites
             SET notified_at = now()
             WHERE room_id = $1::uuid AND user_id = ANY($2::uuid[])`,
            [room.id, notifiedIds],
          )
          .catch(() => undefined);
      }
    }

    return {
      attempted: true,
      recipient_count: recipients.length,
      sent_count: delivery.sentCount,
      failed_count: delivery.failedCount,
      error: delivery.errorSummary,
    };
  } catch (err) {
    return {
      attempted: true,
      recipient_count: recipients.length,
      sent_count: 0,
      failed_count: recipients.length,
      error: err instanceof Error ? err.message.slice(0, 300) : "Email delivery failed",
    };
  }
}

async function sendMeetFinalizedEmails(
  db: RouteDatabase,
  room: {
    id: string;
    slug: string;
    title: string;
    description: string | null;
    location: string | null;
    timezone: string;
    finalized_start_at: string;
    finalized_end_at: string;
    created_by: string;
  },
): Promise<MeetEmailNotification> {
  const rows = (
    await db.query<{ email: string | null }>(
      `SELECT DISTINCT lower(trim(u.email)) AS email
       FROM users u
       WHERE u.status = 'active'
         AND u.email IS NOT NULL
         AND (
           u.id = $2::uuid
           OR EXISTS (SELECT 1 FROM meet_invites i WHERE i.room_id = $1::uuid AND i.user_id = u.id)
           OR EXISTS (SELECT 1 FROM meet_votes v WHERE v.room_id = $1::uuid AND v.user_id = u.id)
         )`,
      [room.id, room.created_by],
    )
  ).rows;

  const recipients = validEmailsFrom(rows);
  if (recipients.length === 0) {
    return {
      attempted: false,
      recipient_count: 0,
      sent_count: 0,
      failed_count: 0,
      error: null,
    };
  }
  if (!emailConfig().configured) {
    return {
      attempted: false,
      recipient_count: recipients.length,
      sent_count: 0,
      failed_count: 0,
      error: "RESEND_API_KEY chưa được cấu hình trên máy chủ.",
    };
  }

  try {
    const rangeText = formatReadableRange(
      room.finalized_start_at,
      room.finalized_end_at,
      room.timezone,
    );
    const gcalUrl = buildGoogleCalendarUrl(room)!;
    const icsUrl = roomIcsAbsoluteUrl(room.slug);
    const meetUrl = roomWebUrl(room.slug);
    const icsContent = buildIcsContent(room);

    const lines: string[] = [
      `Cuộc họp **${room.title}** đã được chốt thời gian chính thức:`,
    ];
    const meta: string[] = [`- **Thời gian:** ${rangeText}`];
    if (room.location?.trim()) {
      meta.push(`- **Địa điểm / Link:** ${room.location.trim()}`);
    }
    meta.push(`- **Trang cuộc họp:** [dsuc.website/meet/${room.slug}](${meetUrl})`);
    meta.push(`- **File lịch (.ics):** [Tải file .ics](${icsUrl})`);
    lines.push(meta.join("\n"));

    if (room.description?.trim()) {
      lines.push(`> ${room.description.trim().replace(/\n+/g, "\n> ")}`);
    }
    lines.push("File lịch `.ics` đã được đính kèm trực tiếp trong email này để bạn thêm nhanh vào Apple Calendar / Outlook / Google Calendar.");

    const delivery = await sendViaResendBatches({
      recipients,
      subject: `[DSUC Meet] Đã chốt lịch họp: ${room.title}`.slice(0, 200),
      bodyMarkdown: lines.join("\n\n"),
      ctaLabel: "Thêm vào Google Calendar",
      ctaUrl: gcalUrl,
      badgeLabel: "LỊCH HỌP",
      attachments: [
        {
          filename: `dsuc-meet-${room.slug}.ics`,
          content: Buffer.from(icsContent, "utf8").toString("base64"),
          content_type: "text/calendar; charset=utf-8; method=PUBLISH",
        },
      ],
    });

    return {
      attempted: true,
      recipient_count: recipients.length,
      sent_count: delivery.sentCount,
      failed_count: delivery.failedCount,
      error: delivery.errorSummary,
    };
  } catch (err) {
    return {
      attempted: true,
      recipient_count: recipients.length,
      sent_count: 0,
      failed_count: recipients.length,
      error: err instanceof Error ? err.message.slice(0, 300) : "Email delivery failed",
    };
  }
}

async function loadRoomBySlug(db: RouteDatabase, slug: string): Promise<MeetRoomRow | null> {
  const result = await db.query<MeetRoomRow>(
    `SELECT r.id::text, r.slug, r.title, r.description, r.location, r.room_kind, r.auto_finalize, r.mode, r.dates,
            r.start_minute, r.end_minute, r.slot_minutes, r.duration_minutes, r.timezone,
            r.voting_deadline, r.is_club_visible, r.status,
            r.finalized_start_at, r.finalized_end_at, r.finalized_by::text,
            r.created_by::text,
            COALESCE(u.display_name, u.handle, u.email) AS created_by_name,
            u.handle AS created_by_handle,
            u.avatar_url AS created_by_avatar_url,
            r.created_at
     FROM meet_rooms r
     JOIN users u ON u.id = r.created_by
     WHERE r.slug = $1`,
    [slug],
  );
  return result.rows[0] ?? null;
}

async function buildRoomDetail(
  db: RouteDatabase,
  room: MeetRoomRow,
  viewerId: string,
): Promise<MeetRoomDetailDto> {
  const [invitesRes, votesRes] = await Promise.all([
    db.query<{
      user_id: string;
      display_name: string | null;
      handle: string | null;
      avatar_url: string | null;
      role: string;
      department: string | null;
      notified_at: Date | string | null;
      created_at: Date | string;
    }>(
      `SELECT i.user_id::text, u.display_name, u.handle, u.avatar_url,
              u.role, u.department, i.notified_at, i.created_at
       FROM meet_invites i
       JOIN users u ON u.id = i.user_id
       WHERE i.room_id = $1::uuid
       ORDER BY i.created_at ASC, i.user_id ASC`,
      [room.id],
    ),
    db.query<{
      user_id: string;
      display_name: string | null;
      handle: string | null;
      avatar_url: string | null;
      department: string | null;
      slots: string[];
      updated_at: Date | string;
    }>(
      `SELECT v.user_id::text, u.display_name, u.handle, u.avatar_url, u.department,
              v.slots, v.updated_at
       FROM meet_votes v
       JOIN users u ON u.id = v.user_id
       WHERE v.room_id = $1::uuid
       ORDER BY v.updated_at ASC, v.user_id ASC`,
      [room.id],
    ),
  ]);

  const invites: MeetInviteDto[] = invitesRes.rows.map((row) => ({
    user_id: row.user_id,
    display_name: row.display_name,
    handle: row.handle,
    avatar_url: row.avatar_url,
    role: row.role,
    department: row.department,
    notified_at: toIso(row.notified_at),
    created_at: toIso(row.created_at)!,
  }));

  const votes: MeetVoteDto[] = votesRes.rows.map((row) => ({
    user_id: row.user_id,
    display_name: row.display_name,
    handle: row.handle,
    avatar_url: row.avatar_url,
    department: row.department,
    slots: Array.isArray(row.slots) ? row.slots : [],
    updated_at: toIso(row.updated_at)!,
  }));

  const isBusyKind = room.room_kind === "exam" || room.room_kind === "busy";
  const myVote = votes.find((v) => v.user_id === viewerId);
  const mySlots = myVote ? myVote.slots : [];
  const topWindows = computeTopWindows(
    {
      dates: room.dates,
      start_minute: room.start_minute,
      end_minute: room.end_minute,
      slot_minutes: room.slot_minutes,
      duration_minutes: room.duration_minutes,
      timezone: room.timezone,
      room_kind: room.room_kind,
    },
    votes,
  );

  const finalized = room.status === "finalized" && room.finalized_start_at && room.finalized_end_at;
  const gcalUrl = finalized ? buildGoogleCalendarUrl(room) : null;
  const icsPath = finalized ? roomIcsPath(room.slug) : null;

  return {
    id: room.id,
    slug: room.slug,
    title: room.title,
    description: room.description,
    location: room.location,
    room_kind: room.room_kind,
    auto_finalize: room.auto_finalize,
    mode: room.mode,
    dates: room.dates,
    start_minute: room.start_minute,
    end_minute: room.end_minute,
    slot_minutes: room.slot_minutes,
    duration_minutes: room.duration_minutes,
    timezone: room.timezone,
    voting_deadline: toIso(room.voting_deadline)!,
    is_club_visible: room.is_club_visible,
    status: room.status,
    finalized_start_at: toIso(room.finalized_start_at),
    finalized_end_at: toIso(room.finalized_end_at),
    finalized_by: room.finalized_by,
    created_by: room.created_by,
    created_by_name: room.created_by_name,
    created_by_handle: room.created_by_handle,
    created_by_avatar_url: room.created_by_avatar_url,
    created_at: toIso(room.created_at)!,
    invite_count: invites.length,
    voter_count: isBusyKind ? votes.length : votes.filter((v) => v.slots.length > 0).length,
    has_voted: isBusyKind ? Boolean(myVote) : mySlots.length > 0,
    is_creator: room.created_by === viewerId,
    is_invited: invites.some((i) => i.user_id === viewerId),
    google_calendar_url: gcalUrl,
    ics_path: icsPath,
    invites,
    votes,
    my_slots: mySlots,
    top_windows: topWindows,
  };
}

export async function listMeetRooms(
  db: RouteDatabase,
  account: Account,
): Promise<MeetRoomSummaryDto[]> {
  const rows = (
    await db.query<
      MeetRoomRow & {
        invite_count: number;
        voter_count: number;
        has_voted: boolean;
        is_invited: boolean;
      }
    >(
      `SELECT r.id::text, r.slug, r.title, r.description, r.location, r.room_kind, r.auto_finalize, r.mode, r.dates,
              r.start_minute, r.end_minute, r.slot_minutes, r.duration_minutes, r.timezone,
              r.voting_deadline, r.is_club_visible, r.status,
              r.finalized_start_at, r.finalized_end_at, r.finalized_by::text,
              r.created_by::text,
              COALESCE(u.display_name, u.handle, u.email) AS created_by_name,
              u.handle AS created_by_handle,
              u.avatar_url AS created_by_avatar_url,
              r.created_at,
              (SELECT count(*)::int FROM meet_invites i WHERE i.room_id = r.id) AS invite_count,
              (SELECT count(*)::int FROM meet_votes v WHERE v.room_id = r.id AND (r.room_kind <> 'availability' OR cardinality(v.slots) > 0)) AS voter_count,
              EXISTS (SELECT 1 FROM meet_votes v WHERE v.room_id = r.id AND v.user_id = $1::uuid AND (r.room_kind <> 'availability' OR cardinality(v.slots) > 0)) AS has_voted,
              EXISTS (SELECT 1 FROM meet_invites i WHERE i.room_id = r.id AND i.user_id = $1::uuid) AS is_invited
       FROM meet_rooms r
       JOIN users u ON u.id = r.created_by
       WHERE r.created_by = $1::uuid
          OR r.is_club_visible = true
          OR EXISTS (SELECT 1 FROM meet_invites i WHERE i.room_id = r.id AND i.user_id = $1::uuid)
       ORDER BY (CASE WHEN r.status = 'open' THEN 0 ELSE 1 END) ASC,
                COALESCE(r.finalized_start_at, r.voting_deadline) ASC,
                r.created_at DESC`,
      [account.id],
    )
  ).rows;

  return rows.map((room) => {
    const finalized =
      room.status === "finalized" && room.finalized_start_at && room.finalized_end_at;
    return {
      id: room.id,
      slug: room.slug,
      title: room.title,
      description: room.description,
      location: room.location,
      room_kind: room.room_kind,
      auto_finalize: room.auto_finalize,
      mode: room.mode,
      dates: room.dates,
      start_minute: room.start_minute,
      end_minute: room.end_minute,
      slot_minutes: room.slot_minutes,
      duration_minutes: room.duration_minutes,
      timezone: room.timezone,
      voting_deadline: toIso(room.voting_deadline)!,
      is_club_visible: room.is_club_visible,
      status: room.status,
      finalized_start_at: toIso(room.finalized_start_at),
      finalized_end_at: toIso(room.finalized_end_at),
      finalized_by: room.finalized_by,
      created_by: room.created_by,
      created_by_name: room.created_by_name,
      created_by_handle: room.created_by_handle,
      created_by_avatar_url: room.created_by_avatar_url,
      created_at: toIso(room.created_at)!,
      invite_count: room.invite_count,
      voter_count: room.voter_count,
      has_voted: room.has_voted,
      is_creator: room.created_by === account.id,
      is_invited: room.is_invited,
      google_calendar_url: finalized ? buildGoogleCalendarUrl(room) : null,
      ics_path: finalized ? roomIcsPath(room.slug) : null,
    };
  });
}

export async function createMeetRoom(
  db: RouteDatabase,
  account: Account,
  input: CreateMeetRoomInput,
): Promise<MeetRoomDetailDto & { email_notification: MeetEmailNotification }> {
  const client = await db.connect();
  let slug = "";
  let inviteTargets: Array<{ id: string; email: string | null }> = [];

  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL lock_timeout = '5s'");
    await client.query("SET LOCAL statement_timeout = '10s'");

    inviteTargets = await resolveInviteeTargets(
      client,
      {
        invite_user_ids: input.invite_user_ids,
        invite_department_key: input.invite_department_key,
        invite_all_members: input.invite_all_members,
      },
      account.id,
    );

    const roomKind = input.room_kind ?? "availability";
    const autoFinalize = input.auto_finalize ?? (roomKind === "availability");

    let insertedId: string | null = null;
    for (let attempt = 0; attempt < 6; attempt++) {
      slug = generateSlug(attempt < 3 ? 8 : 10);
      await client.query("SAVEPOINT create_meet_slug");
      try {
        const res = await client.query<{ id: string }>(
          `INSERT INTO meet_rooms (
             slug, title, description, location, room_kind, auto_finalize, mode, dates,
             start_minute, end_minute, slot_minutes, duration_minutes,
             timezone, voting_deadline, is_club_visible, status, created_by
           ) VALUES (
             $1, $2, $3, $4, $5, $6, $7, $8::text[],
             $9, $10, $11, $12,
             $13, $14::timestamptz, $15, 'open', $16::uuid
           )
           RETURNING id::text`,
          [
            slug,
            input.title,
            input.description,
            input.location,
            roomKind,
            autoFinalize,
            input.mode,
            input.dates,
            input.start_minute,
            input.end_minute,
            input.slot_minutes,
            input.duration_minutes,
            input.timezone,
            input.voting_deadline,
            input.is_club_visible,
            account.id,
          ],
        );
        await client.query("RELEASE SAVEPOINT create_meet_slug");
        insertedId = res.rows[0]!.id;
        break;
      } catch (err) {
        await client.query("ROLLBACK TO SAVEPOINT create_meet_slug");
        await client.query("RELEASE SAVEPOINT create_meet_slug");
        const pgErr = err as { code?: string };
        if (pgErr.code !== "23505") throw err;
      }
    }

    if (!insertedId) {
      throw new Error("Failed to allocate unique meet room slug");
    }

    if (inviteTargets.length > 0) {
      await client.query(
        `INSERT INTO meet_invites (room_id, user_id)
         SELECT $1::uuid, unnest($2::uuid[])
         ON CONFLICT (room_id, user_id) DO NOTHING`,
        [insertedId, inviteTargets.map((t) => t.id)],
      );
    }

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }

  const createdRoom = await loadRoomBySlug(db, slug);
  if (!createdRoom) {
    throw new Error("Created meet room could not be loaded");
  }

  const creatorName =
    account.display_name || account.handle || account.email || "Thành viên DSUC";
  const emailNotification = await sendMeetInviteEmails(
    db,
    {
      id: createdRoom.id,
      slug: createdRoom.slug,
      title: createdRoom.title,
      description: createdRoom.description,
      location: createdRoom.location,
      duration_minutes: createdRoom.duration_minutes,
      timezone: createdRoom.timezone,
      voting_deadline: toIso(createdRoom.voting_deadline)!,
    },
    creatorName,
    inviteTargets,
  );

  const detail = await buildRoomDetail(db, createdRoom, account.id);
  return { ...detail, email_notification: emailNotification };
}

export async function getMeetRoomBySlug(
  db: RouteDatabase,
  account: Account,
  slug: string,
): Promise<MeetRoomDetailDto> {
  const room = await loadRoomBySlug(db, slug);
  if (!room) {
    throw new MeetInputError(404, "not_found", "Meeting room not found");
  }
  return buildRoomDetail(db, room, account.id);
}

export async function updateMeetRoom(
  db: RouteDatabase,
  account: Account,
  slug: string,
  input: UpdateMeetRoomInput,
): Promise<MeetRoomDetailDto> {
  const room = await loadRoomBySlug(db, slug);
  if (!room) {
    throw new MeetInputError(404, "not_found", "Meeting room not found");
  }
  if (room.created_by !== account.id) {
    throw new MeetInputError(403, "forbidden", "Only the room creator can update this room");
  }
  if (room.status !== "open") {
    throw new MeetInputError(409, "room_finalized", "Cannot update a finalized room");
  }

  const nextRoomKind = input.room_kind ?? room.room_kind;
  const nextAutoFinalize = input.auto_finalize ?? room.auto_finalize;

  const updated = await db.query<{ id: string }>(
    `UPDATE meet_rooms
     SET room_kind = $2,
         auto_finalize = $3
     WHERE id = $1::uuid AND status = 'open'
     RETURNING id::text`,
    [room.id, nextRoomKind, nextAutoFinalize],
  );
  if (updated.rowCount === 0) {
    throw new MeetInputError(409, "room_finalized", "Cannot update a finalized room");
  }

  const reloaded = (await loadRoomBySlug(db, slug))!;
  return buildRoomDetail(db, reloaded, account.id);
}

export async function addMeetRoomInvites(
  db: RouteDatabase,
  account: Account,
  slug: string,
  input: AddMeetInvitesInput,
): Promise<{
  added_count: number;
  invites: MeetInviteDto[];
  email_notification: MeetEmailNotification;
}> {
  const room = await loadRoomBySlug(db, slug);
  if (!room) {
    throw new MeetInputError(404, "not_found", "Meeting room not found");
  }
  if (room.created_by !== account.id) {
    throw new MeetInputError(403, "forbidden", "Only the room creator can invite participants");
  }
  if (room.status !== "open") {
    throw new MeetInputError(409, "room_finalized", "Cannot invite participants to a finalized room");
  }

  const client = await db.connect();
  let newlyAddedTargets: Array<{ id: string; email: string | null }> = [];
  try {
    await client.query("BEGIN");
    const candidates = await resolveInviteeTargets(client, input, room.created_by);
    if (candidates.length > 0) {
      const inserted = (
        await client.query<{ user_id: string }>(
          `INSERT INTO meet_invites (room_id, user_id)
           SELECT $1::uuid, unnest($2::uuid[])
           ON CONFLICT (room_id, user_id) DO NOTHING
           RETURNING user_id::text`,
          [room.id, candidates.map((c) => c.id)],
        )
      ).rows;
      const insertedSet = new Set(inserted.map((r) => r.user_id));
      newlyAddedTargets = candidates.filter((c) => insertedSet.has(c.id));
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }

  const creatorName =
    account.display_name || account.handle || account.email || "Thành viên DSUC";
  const emailNotification = await sendMeetInviteEmails(
    db,
    {
      id: room.id,
      slug: room.slug,
      title: room.title,
      description: room.description,
      location: room.location,
      duration_minutes: room.duration_minutes,
      timezone: room.timezone,
      voting_deadline: toIso(room.voting_deadline)!,
    },
    creatorName,
    newlyAddedTargets,
  );

  const detail = await buildRoomDetail(db, room, account.id);
  return {
    added_count: newlyAddedTargets.length,
    invites: detail.invites,
    email_notification: emailNotification,
  };
}

export async function putMeetAvailability(
  db: RouteDatabase,
  account: Account,
  slug: string,
  parseSlots: (room: MeetRoomRow) => string[],
  now = new Date(),
): Promise<MeetRoomDetailDto> {
  const room = await loadRoomBySlug(db, slug);
  if (!room) {
    throw new MeetInputError(404, "not_found", "Meeting room not found");
  }
  if (room.status !== "open") {
    throw new MeetInputError(409, "room_finalized", "Meeting room is already finalized");
  }
  if (new Date(room.voting_deadline).getTime() <= now.getTime()) {
    throw new MeetInputError(409, "voting_closed", "Voting deadline has passed");
  }

  const slots = parseSlots(room);

  if (slots.length === 0 && room.room_kind === "availability") {
    await db.query(
      "DELETE FROM meet_votes WHERE room_id = $1::uuid AND user_id = $2::uuid",
      [room.id, account.id],
    );
  } else {
    await db.query(
      `INSERT INTO meet_votes (room_id, user_id, slots, updated_at)
       VALUES ($1::uuid, $2::uuid, $3::text[], now())
       ON CONFLICT (room_id, user_id)
       DO UPDATE SET slots = EXCLUDED.slots, updated_at = now()`,
      [room.id, account.id, slots],
    );
  }

  return buildRoomDetail(db, room, account.id);
}

export async function finalizeMeetRoom(
  db: RouteDatabase,
  account: Account,
  slug: string,
  input: FinalizeMeetRoomInput,
): Promise<MeetRoomDetailDto & { email_notification: MeetEmailNotification }> {
  const room = await loadRoomBySlug(db, slug);
  if (!room) {
    throw new MeetInputError(404, "not_found", "Meeting room not found");
  }
  if (room.created_by !== account.id) {
    throw new MeetInputError(403, "forbidden", "Only the room creator can finalize the meeting");
  }
  if (room.status !== "open") {
    throw new MeetInputError(409, "room_already_finalized", "Meeting room is already finalized");
  }

  let startAt = input.start_at;
  let endAt = input.end_at;

  if (!startAt || !endAt) {
    const votes = (
      await db.query<{ user_id: string; slots: string[] }>(
        "SELECT user_id::text, slots FROM meet_votes WHERE room_id = $1::uuid",
        [room.id],
      )
    ).rows;
    const topWindows = computeTopWindows(room, votes, 1);
    const best = topWindows[0];
    if (!best) {
      throw new MeetInputError(
        409,
        "no_votes_available",
        "No availability votes exist to auto-select a time window; provide start_at and end_at explicitly",
      );
    }
    startAt = best.start_at;
    endAt = best.end_at;
  }

  const updated = await db.query<{ id: string }>(
    `UPDATE meet_rooms
     SET status = 'finalized',
         finalized_start_at = $2::timestamptz,
         finalized_end_at = $3::timestamptz,
         finalized_by = $4::uuid
     WHERE id = $1::uuid AND status = 'open'
     RETURNING id::text`,
    [room.id, startAt, endAt, account.id],
  );
  if (updated.rowCount === 0) {
    throw new MeetInputError(409, "room_already_finalized", "Meeting room is already finalized");
  }

  const reloaded = (await loadRoomBySlug(db, slug))!;
  const emailNotification = await sendMeetFinalizedEmails(db, {
    id: reloaded.id,
    slug: reloaded.slug,
    title: reloaded.title,
    description: reloaded.description,
    location: reloaded.location,
    timezone: reloaded.timezone,
    finalized_start_at: toIso(reloaded.finalized_start_at)!,
    finalized_end_at: toIso(reloaded.finalized_end_at)!,
    created_by: reloaded.created_by,
  });

  const detail = await buildRoomDetail(db, reloaded, account.id);
  return { ...detail, email_notification: emailNotification };
}

export async function deleteMeetRoom(
  db: RouteDatabase,
  account: Account,
  slug: string,
): Promise<void> {
  const room = await loadRoomBySlug(db, slug);
  if (!room) {
    throw new MeetInputError(404, "not_found", "Meeting room not found");
  }
  if (room.created_by !== account.id) {
    throw new MeetInputError(403, "forbidden", "Only the room creator can delete this room");
  }
  await db.query("DELETE FROM meet_rooms WHERE id = $1::uuid", [room.id]);
}

export async function getMeetRoomIcs(
  db: RouteDatabase,
  slug: string,
): Promise<{ filename: string; content: string }> {
  const room = await loadRoomBySlug(db, slug);
  if (!room) {
    throw new MeetInputError(404, "not_found", "Meeting room not found");
  }
  if (room.status !== "finalized" || !room.finalized_start_at || !room.finalized_end_at) {
    throw new MeetInputError(
      409,
      "room_not_finalized",
      "Meeting room has not been finalized yet",
    );
  }
  return {
    filename: `dsuc-meet-${room.slug}.ics`,
    content: buildIcsContent(room),
  };
}

export async function runMeetTick(db: RouteDatabase): Promise<MeetTickReport> {
  const lockClient = await db.connect();
  let acquired = false;
  const finalizedToNotify: Array<{
    id: string;
    slug: string;
    title: string;
    description: string | null;
    location: string | null;
    timezone: string;
    finalized_start_at: string;
    finalized_end_at: string;
    created_by: string;
  }> = [];
  let deletedFinalizedCount = 0;
  let deletedEmptyCount = 0;

  try {
    const lockRes = await lockClient.query<{ ok: boolean }>(
      "SELECT pg_try_advisory_lock(hashtextextended('dsuc:meet:tick', 0)) AS ok",
    );
    acquired = Boolean(lockRes.rows[0]?.ok);
    if (!acquired) {
      return {
        skipped_locked: true,
        finalized_count: 0,
        finalized_slugs: [],
        deleted_finalized_count: 0,
        deleted_empty_count: 0,
        emails_sent: 0,
        emails_failed: 0,
      };
    }

    // 1. Auto-finalize open rooms past voting_deadline that have auto_finalize enabled
    const dueRooms = (
      await lockClient.query<MeetRoomRow>(
        `SELECT r.id::text, r.slug, r.title, r.description, r.location, r.room_kind, r.auto_finalize, r.mode, r.dates,
                r.start_minute, r.end_minute, r.slot_minutes, r.duration_minutes, r.timezone,
                r.voting_deadline, r.is_club_visible, r.status,
                r.finalized_start_at, r.finalized_end_at, r.finalized_by::text,
                r.created_by::text,
                NULL::text AS created_by_name,
                NULL::text AS created_by_handle,
                NULL::text AS created_by_avatar_url,
                r.created_at
         FROM meet_rooms r
         WHERE r.status = 'open' AND r.auto_finalize = true AND r.voting_deadline <= now()
         ORDER BY r.voting_deadline ASC
         LIMIT 50`,
      )
    ).rows;

    for (const room of dueRooms) {
      const votes = (
        await lockClient.query<{ user_id: string; slots: string[] }>(
          "SELECT user_id::text, slots FROM meet_votes WHERE room_id = $1::uuid",
          [room.id],
        )
      ).rows;
      const top = computeTopWindows(room, votes, 1)[0];
      if (!top) continue;

      const updated = await lockClient.query<{ id: string }>(
        `UPDATE meet_rooms
         SET status = 'finalized',
             finalized_start_at = $2::timestamptz,
             finalized_end_at = $3::timestamptz,
             finalized_by = NULL
         WHERE id = $1::uuid AND status = 'open'
         RETURNING id::text`,
        [room.id, top.start_at, top.end_at],
      );
      if (updated.rowCount === 0) continue;

      finalizedToNotify.push({
        id: room.id,
        slug: room.slug,
        title: room.title,
        description: room.description,
        location: room.location,
        timezone: room.timezone,
        finalized_start_at: top.start_at,
        finalized_end_at: top.end_at,
        created_by: room.created_by,
      });
    }

    // 2. Auto-cleanup:
    // (a) Finalized rooms whose finalized date in Asia/Ho_Chi_Minh has completely passed
    const deletedFinalized = await lockClient.query(
      `DELETE FROM meet_rooms
       WHERE status = 'finalized'
         AND (finalized_end_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
             < (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date`,
    );
    deletedFinalizedCount = deletedFinalized.rowCount ?? 0;

    // (b) Open rooms past voting_deadline + 24h with no votes
    const deletedEmpty = await lockClient.query(
      `DELETE FROM meet_rooms r
       WHERE r.status = 'open'
         AND r.voting_deadline + interval '24 hours' <= now()
         AND NOT EXISTS (
           SELECT 1 FROM meet_votes v
           WHERE v.room_id = r.id
             AND (r.room_kind <> 'availability' OR cardinality(v.slots) > 0)
         )`,
    );
    deletedEmptyCount = deletedEmpty.rowCount ?? 0;
  } finally {
    if (acquired) {
      await lockClient
        .query("SELECT pg_advisory_unlock(hashtextextended('dsuc:meet:tick', 0))")
        .catch(() => undefined);
    }
    lockClient.release();
  }

  let emailsSent = 0;
  let emailsFailed = 0;
  for (const room of finalizedToNotify) {
    const emailRes = await sendMeetFinalizedEmails(db, room);
    emailsSent += emailRes.sent_count;
    emailsFailed += emailRes.failed_count;
  }

  return {
    skipped_locked: false,
    finalized_count: finalizedToNotify.length,
    finalized_slugs: finalizedToNotify.map((r) => r.slug),
    deleted_finalized_count: deletedFinalizedCount,
    deleted_empty_count: deletedEmptyCount,
    emails_sent: emailsSent,
    emails_failed: emailsFailed,
  };
}
