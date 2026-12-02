import type { PoolClient } from "pg";
import type { Account } from "../../accounts.ts";
import type { RouteDatabase } from "../../routes/types.ts";
import { withAdminTransaction, writeAudit } from "../admin-users/audit.ts";
import {
  AdminInputError,
  bool,
  cursorScope,
  cursorTime,
  decodeCursor,
  encodeCursor,
  invalid,
  object,
  opaque,
  pageLimit,
  queryFields,
  text,
  webUrl,
} from "../admin-users/common.ts";
import { emailConfig, sendViaResendBatches } from "./resend.ts";

export const EMAIL_AUDIENCES = [
  "all",
  "members_and_mentors",
  "community",
  "department",
] as const;
export type EmailAudience = (typeof EMAIL_AUDIENCES)[number];

export interface EmailBroadcastDto {
  id: string;
  kind: "manual" | "course_published";
  subject: string;
  body_markdown: string;
  cta_label: string | null;
  cta_url: string | null;
  audience: EmailAudience;
  department_key: string | null;
  course_id: string | null;
  course_slug: string | null;
  course_title: string | null;
  recipient_count: number;
  sent_count: number;
  failed_count: number;
  status: "sent" | "partial" | "failed";
  error_summary: string | null;
  created_by: string;
  created_by_name: string | null;
  created_at: string;
}

const VALID_EMAIL_SQL = `status = 'active' AND email IS NOT NULL AND trim(email) ~ '^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$'`;

function parseAudienceInput(raw: unknown): {
  audience: EmailAudience;
  department_key: string | null;
} {
  const row = object(raw, ["audience", "department_key"], ["audience"]);
  if (
    typeof row.audience !== "string" ||
    !(EMAIL_AUDIENCES as readonly string[]).includes(row.audience)
  ) {
    invalid("audience");
  }
  const audience = row.audience as EmailAudience;
  let departmentKey: string | null = null;
  if (audience === "department") {
    departmentKey = opaque(row.department_key, "department_key", false);
  } else if (
    row.department_key !== undefined &&
    row.department_key !== null &&
    row.department_key !== ""
  ) {
    invalid("department_key");
  }
  return { audience, department_key: departmentKey };
}

async function resolveRecipients(
  client: PoolClient,
  audience: EmailAudience,
  departmentKey: string | null,
): Promise<string[]> {
  if (audience === "department") {
    const dept = await client.query<{ key: string }>(
      "SELECT key FROM departments WHERE key = $1",
      [departmentKey],
    );
    if (dept.rowCount === 0) {
      throw new AdminInputError(
        422,
        "invalid_field",
        "Unknown department_key",
        "department_key",
      );
    }
    const rows = (
      await client.query<{ email: string }>(
        `SELECT DISTINCT lower(trim(email)) AS email
         FROM users
         WHERE ${VALID_EMAIL_SQL} AND department = $1
         ORDER BY email ASC`,
        [departmentKey],
      )
    ).rows;
    return rows.map((r) => r.email);
  }

  let roleClause = "";
  if (audience === "members_and_mentors") {
    roleClause = "AND role IN ('member', 'mentor')";
  } else if (audience === "community") {
    roleClause = "AND role = 'community'";
  }

  const rows = (
    await client.query<{ email: string }>(
      `SELECT DISTINCT lower(trim(email)) AS email
       FROM users
       WHERE ${VALID_EMAIL_SQL} ${roleClause}
       ORDER BY email ASC`,
    )
  ).rows;
  return rows.map((r) => r.email);
}

function broadcastStatus(
  sentCount: number,
  failedCount: number,
): "sent" | "partial" | "failed" {
  if (failedCount === 0 && sentCount > 0) return "sent";
  if (sentCount > 0 && failedCount > 0) return "partial";
  return "failed";
}

function toBroadcastDto(row: {
  id: string;
  kind: "manual" | "course_published";
  subject: string;
  body_markdown: string;
  cta_label: string | null;
  cta_url: string | null;
  audience: EmailAudience;
  department_key: string | null;
  course_id: string | null;
  course_slug: string | null;
  course_title: string | null;
  recipient_count: number;
  sent_count: number;
  failed_count: number;
  status: "sent" | "partial" | "failed";
  error_summary: string | null;
  created_by: string;
  created_by_name: string | null;
  created_at: Date | string;
}): EmailBroadcastDto {
  return {
    id: row.id,
    kind: row.kind,
    subject: row.subject,
    body_markdown: row.body_markdown,
    cta_label: row.cta_label,
    cta_url: row.cta_url,
    audience: row.audience,
    department_key: row.department_key,
    course_id: row.course_id,
    course_slug: row.course_slug,
    course_title: row.course_title,
    recipient_count: row.recipient_count,
    sent_count: row.sent_count,
    failed_count: row.failed_count,
    status: row.status,
    error_summary: row.error_summary,
    created_by: row.created_by,
    created_by_name: row.created_by_name,
    created_at:
      row.created_at instanceof Date
        ? row.created_at.toISOString()
        : new Date(row.created_at).toISOString(),
  };
}

export async function listEmailBroadcasts(
  db: RouteDatabase,
  params: URLSearchParams,
) {
  queryFields(params, ["cursor", "limit"]);
  const limit = pageLimit(params, 20);
  const scope = cursorScope(["email_broadcasts"]);
  const cursor = decodeCursor(params.get("cursor"), scope);
  const cfg = emailConfig();

  const rows = (
    await db.query<{
      id: string;
      kind: "manual" | "course_published";
      subject: string;
      body_markdown: string;
      cta_label: string | null;
      cta_url: string | null;
      audience: EmailAudience;
      department_key: string | null;
      course_id: string | null;
      course_slug: string | null;
      course_title: string | null;
      recipient_count: number;
      sent_count: number;
      failed_count: number;
      status: "sent" | "partial" | "failed";
      error_summary: string | null;
      created_by: string;
      created_by_name: string | null;
      created_at: Date;
      cursor_at: string;
    }>(
      `SELECT b.id::text, b.kind, b.subject, b.body_markdown, b.cta_label, b.cta_url,
              b.audience, b.department_key, b.course_id::text,
              c.slug AS course_slug,
              COALESCE(c.published->>'title', c.draft->>'title', c.slug) AS course_title,
              b.recipient_count, b.sent_count, b.failed_count, b.status, b.error_summary,
              b.created_by::text,
              COALESCE(u.display_name, u.handle, u.email) AS created_by_name,
              b.created_at,
              ${cursorTime("b.created_at")} AS cursor_at
       FROM email_broadcasts b
       JOIN users u ON u.id = b.created_by
       LEFT JOIN courses c ON c.id = b.course_id
       WHERE ($1::timestamptz IS NULL OR (b.created_at, b.id) < ($1, $2::uuid))
       ORDER BY b.created_at DESC, b.id DESC
       LIMIT $3`,
      [cursor?.at ?? null, cursor?.id ?? null, limit + 1],
    )
  ).rows;

  const items = rows.slice(0, limit);
  const last = items.at(-1);
  return {
    configured: cfg.configured,
    from_email: cfg.from,
    items: items.map(toBroadcastDto),
    next_cursor: rows.length > limit && last ? encodeCursor(scope, last) : null,
  };
}

export async function previewEmailAudience(
  db: RouteDatabase,
  actorId: string,
  raw: unknown,
) {
  const { audience, department_key } = parseAudienceInput(raw);
  const recipients = await withAdminTransaction(db, actorId, (client) =>
    resolveRecipients(client, audience, department_key),
  );
  return {
    recipient_count: recipients.length,
    configured: emailConfig().configured,
  };
}

export async function sendManualEmailBroadcast(
  db: RouteDatabase,
  actor: Account,
  raw: unknown,
) {
  const row = object(
    raw,
    [
      "subject",
      "body_markdown",
      "cta_label",
      "cta_url",
      "audience",
      "department_key",
      "test_only",
    ],
    ["subject", "body_markdown", "audience"],
  );

  const subject = text(row.subject, "subject", 200, false, true)!;
  const bodyMarkdown = text(row.body_markdown, "body_markdown", 20000, false, true)!;
  const ctaLabel =
    row.cta_label === undefined || row.cta_label === null || row.cta_label === ""
      ? null
      : text(row.cta_label, "cta_label", 80, false, true)!;
  const ctaUrl =
    row.cta_url === undefined || row.cta_url === null || row.cta_url === ""
      ? null
      : webUrl(row.cta_url, "cta_url");
  if ((ctaLabel === null) !== (ctaUrl === null)) {
    throw new AdminInputError(
      422,
      "invalid_field",
      "cta_label and cta_url must both be provided together",
      ctaLabel === null ? "cta_label" : "cta_url",
    );
  }
  if (ctaUrl && !/^https:\/\//i.test(ctaUrl)) {
    throw new AdminInputError(422, "invalid_field", "cta_url must use https", "cta_url");
  }
  const testOnly =
    row.test_only === undefined ? false : bool(row.test_only, "test_only");
  const { audience, department_key } = parseAudienceInput({
    audience: row.audience,
    department_key: row.department_key,
  });

  if (!emailConfig().configured) {
    throw new AdminInputError(
      503,
      "email_not_configured",
      "Chưa cấu hình RESEND_API_KEY trên máy chủ.",
    );
  }

  if (testOnly) {
    const adminEmail = actor.email?.trim().toLowerCase() || null;
    if (!adminEmail || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(adminEmail)) {
      throw new AdminInputError(
        422,
        "admin_email_missing",
        "Tài khoản Admin hiện tại chưa có địa chỉ email để nhận thư thử.",
      );
    }
    const delivery = await sendViaResendBatches({
      recipients: [adminEmail],
      subject: `[TEST] ${subject}`,
      bodyMarkdown,
      ctaLabel,
      ctaUrl,
      badgeLabel: "TEST",
    });
    if (delivery.sentCount === 0) {
      throw new AdminInputError(
        502,
        "email_delivery_failed",
        delivery.errorSummary || "Không thể gửi email thử qua Resend.",
      );
    }
    return {
      test_only: true,
      sent_to: adminEmail,
      broadcast: null,
    };
  }

  // Resolve recipients under admin check first (outside Resend network I/O)
  const recipients = await withAdminTransaction(db, actor.id, (client) =>
    resolveRecipients(client, audience, department_key),
  );
  if (recipients.length === 0) {
    throw new AdminInputError(
      422,
      "no_recipients",
      "Không có người dùng active nào có email hợp lệ trong nhóm nhận đã chọn.",
      "audience",
    );
  }

  const delivery = await sendViaResendBatches({
    recipients,
    subject,
    bodyMarkdown,
    ctaLabel,
    ctaUrl,
    badgeLabel: "THÔNG BÁO",
  });
  const status = broadcastStatus(delivery.sentCount, delivery.failedCount);

  const broadcast = await withAdminTransaction(db, actor.id, async (client) => {
    const inserted = (
      await client.query<{
        id: string;
        kind: "manual" | "course_published";
        subject: string;
        body_markdown: string;
        cta_label: string | null;
        cta_url: string | null;
        audience: EmailAudience;
        department_key: string | null;
        course_id: string | null;
        recipient_count: number;
        sent_count: number;
        failed_count: number;
        status: "sent" | "partial" | "failed";
        error_summary: string | null;
        created_by: string;
        created_at: Date;
      }>(
        `INSERT INTO email_broadcasts (
           kind, subject, body_markdown, cta_label, cta_url,
           audience, department_key, course_id,
           recipient_count, sent_count, failed_count, status, error_summary, created_by
         ) VALUES (
           'manual', $1, $2, $3, $4,
           $5, $6, NULL,
           $7, $8, $9, $10, $11, $12
         )
         RETURNING id::text, kind, subject, body_markdown, cta_label, cta_url,
                   audience, department_key, course_id::text,
                   recipient_count, sent_count, failed_count, status, error_summary,
                   created_by::text, created_at`,
        [
          subject,
          bodyMarkdown,
          ctaLabel,
          ctaUrl,
          audience,
          department_key,
          recipients.length,
          delivery.sentCount,
          delivery.failedCount,
          status,
          delivery.errorSummary,
          actor.id,
        ],
      )
    ).rows[0]!;

    await writeAudit(client, {
      actorId: actor.id,
      action: "email.broadcast",
      table: "email_broadcasts",
      recordId: inserted.id,
      before: null,
      after: {
        kind: "manual",
        subject,
        audience,
        department_key,
        recipient_count: recipients.length,
        sent_count: delivery.sentCount,
        failed_count: delivery.failedCount,
        status,
      },
    });

    return toBroadcastDto({
      ...inserted,
      course_slug: null,
      course_title: null,
      created_by_name: actor.display_name || actor.handle || actor.email,
    });
  });

  return {
    test_only: false,
    sent_to: null,
    broadcast,
  };
}

export interface CoursePublishEmailNotification {
  attempted: boolean;
  status: "sent" | "partial" | "failed" | "skipped_not_configured" | "skipped_no_recipients";
  audience: EmailAudience;
  recipient_count: number;
  sent_count: number;
  failed_count: number;
  broadcast_id: string | null;
  error: string | null;
}

/**
 * Sends a course-published announcement email after the course publish transaction
 * has already committed. Never throws: delivery errors are recorded in
 * email_broadcasts and returned in `email_notification`.
 */
export async function notifyCoursePublished(
  db: RouteDatabase,
  actorId: string,
  course: {
    id: string;
    slug: string;
    title: string;
    description: string;
    members_only: boolean;
  },
): Promise<CoursePublishEmailNotification> {
  const audience: EmailAudience = course.members_only
    ? "members_and_mentors"
    : "all";

  if (!emailConfig().configured) {
    return {
      attempted: false,
      status: "skipped_not_configured",
      audience,
      recipient_count: 0,
      sent_count: 0,
      failed_count: 0,
      broadcast_id: null,
      error: "RESEND_API_KEY chưa được cấu hình trên máy chủ.",
    };
  }

  try {
    const recipients = await withAdminTransaction(db, actorId, (client) =>
      resolveRecipients(client, audience, null),
    );
    if (recipients.length === 0) {
      return {
        attempted: false,
        status: "skipped_no_recipients",
        audience,
        recipient_count: 0,
        sent_count: 0,
        failed_count: 0,
        broadcast_id: null,
        error: null,
      };
    }

    const subject = `Khoá học mới trên DSUC Academy: ${course.title}`.slice(0, 200);
    const intro = course.description?.trim()
      ? course.description.trim()
      : "Một khoá học mới vừa được xuất bản trên DSUC Academy.";
    const accessNote = course.members_only
      ? "Khoá học dành riêng cho **Member & Mentor** của DSUC."
      : "Khoá học mở cho toàn bộ thành viên đã đăng nhập trên **DSUC Website**.";
    const bodyMarkdown = `${intro}\n\n${accessNote}\n\nBấm nút bên dưới để bắt đầu học ngay!`;
    const ctaLabel = "Vào học ngay";
    const ctaUrl = `https://dsuc.website/academy/${encodeURIComponent(course.slug)}`;

    const delivery = await sendViaResendBatches({
      recipients,
      subject,
      bodyMarkdown,
      ctaLabel,
      ctaUrl,
      badgeLabel: "ACADEMY",
    });
    const status = broadcastStatus(delivery.sentCount, delivery.failedCount);

    const broadcastId = await withAdminTransaction(db, actorId, async (client) => {
      const inserted = (
        await client.query<{ id: string }>(
          `INSERT INTO email_broadcasts (
             kind, subject, body_markdown, cta_label, cta_url,
             audience, department_key, course_id,
             recipient_count, sent_count, failed_count, status, error_summary, created_by
           ) VALUES (
             'course_published', $1, $2, $3, $4,
             $5, NULL, $6,
             $7, $8, $9, $10, $11, $12
           )
           RETURNING id::text`,
          [
            subject,
            bodyMarkdown,
            ctaLabel,
            ctaUrl,
            audience,
            course.id,
            recipients.length,
            delivery.sentCount,
            delivery.failedCount,
            status,
            delivery.errorSummary,
            actorId,
          ],
        )
      ).rows[0]!;

      await writeAudit(client, {
        actorId,
        action: "email.course_published",
        table: "email_broadcasts",
        recordId: inserted.id,
        before: null,
        after: {
          kind: "course_published",
          course_id: course.id,
          course_slug: course.slug,
          audience,
          recipient_count: recipients.length,
          sent_count: delivery.sentCount,
          failed_count: delivery.failedCount,
          status,
        },
      });
      return inserted.id;
    });

    return {
      attempted: true,
      status,
      audience,
      recipient_count: recipients.length,
      sent_count: delivery.sentCount,
      failed_count: delivery.failedCount,
      broadcast_id: broadcastId,
      error: delivery.errorSummary,
    };
  } catch (err) {
    return {
      attempted: true,
      status: "failed",
      audience,
      recipient_count: 0,
      sent_count: 0,
      failed_count: 0,
      broadcast_id: null,
      error: err instanceof Error ? err.message.slice(0, 300) : "Email notification failed",
    };
  }
}
