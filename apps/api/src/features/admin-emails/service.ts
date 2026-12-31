import { createHash } from "node:crypto";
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
  missing,
  object,
  opaque,
  pageLimit,
  queryFields,
  text,
  uuidPattern,
  webUrl,
} from "../admin-users/common.ts";
import {
  emailConfig,
  renderDsucEmail,
  sanitizeProviderError,
  sendViaResendBatches,
} from "./resend.ts";

export const EMAIL_AUDIENCES = [
  "all",
  "members_and_mentors",
  "community",
  "department",
] as const;
export type EmailAudience = (typeof EMAIL_AUDIENCES)[number];

export const EMAIL_BROADCAST_STATUSES = [
  "scheduled",
  "queued",
  "processing",
  "accepted",
  "sent",
  "partial",
  "failed",
  "cancelled",
] as const;
export type EmailBroadcastStatus = (typeof EMAIL_BROADCAST_STATUSES)[number];

export type EmailDeliveryStatus =
  | "queued"
  | "processing"
  | "accepted"
  | "delivered"
  | "delayed"
  | "bounced"
  | "complained"
  | "failed"
  | "cancelled";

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
  provider_accepted_count: number;
  delivered_count: number;
  bounced_count: number;
  complained_count: number;
  idempotency_key: string | null;
  audience_digest: string | null;
  scheduled_at: string | null;
  scheduled_for: string | null;
  cancelled_at: string | null;
  cancelled_by: string | null;
  status: EmailBroadcastStatus;
  error_summary: string | null;
  created_by: string;
  created_by_name: string | null;
  created_at: string;
}

const VALID_EMAIL_SQL = `status = 'active' AND email IS NOT NULL AND trim(email) ~ '^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$'`;
const MAX_DELIVERY_ATTEMPTS = 3;
const OUTBOX_BATCH_SIZE = 100;
const MIN_SCHEDULE_LEAD_MS = 60_000;
const MAX_SCHEDULE_LEAD_MS = 90 * 24 * 60 * 60 * 1000;

function parseScheduledAt(rawValue: unknown, field: string): Date | null {
  if (rawValue === undefined || rawValue === null || rawValue === "") return null;
  if (typeof rawValue !== "string") invalid(field);
  const parsed = new Date(rawValue);
  if (Number.isNaN(parsed.getTime())) invalid(field);
  const now = Date.now();
  if (parsed.getTime() <= now + MIN_SCHEDULE_LEAD_MS) {
    throw new AdminInputError(
      422,
      "invalid_field",
      "Thời gian hẹn lịch phải ở tương lai (sau ít nhất 60 giây).",
      field,
    );
  }
  if (parsed.getTime() > now + MAX_SCHEDULE_LEAD_MS) {
    throw new AdminInputError(
      422,
      "invalid_field",
      "Thời gian hẹn lịch không được quá 90 ngày kể từ hiện tại.",
      field,
    );
  }
  return parsed;
}

function computeAudienceDigest(recipients: string[]): string {
  return createHash("sha256")
    .update(recipients.join("\n"), "utf8")
    .digest("hex")
    .slice(0, 32);
}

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

async function resolveRecipientsWithStats(
  client: PoolClient,
  audience: EmailAudience,
  departmentKey: string | null,
): Promise<{
  recipients: string[];
  suppressed_excluded_count: number;
  audience_digest: string;
}> {
  let rawEmails: string[];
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
    rawEmails = rows.map((r) => r.email);
  } else {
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
    rawEmails = rows.map((r) => r.email);
  }

  if (rawEmails.length === 0) {
    return {
      recipients: [],
      suppressed_excluded_count: 0,
      audience_digest: computeAudienceDigest([]),
    };
  }

  const suppressed = new Set(
    (
      await client.query<{ email: string }>(
        "SELECT email FROM email_suppressions WHERE email = ANY($1::text[])",
        [rawEmails],
      )
    ).rows.map((r) => r.email),
  );
  const recipients = rawEmails.filter((e) => !suppressed.has(e));
  return {
    recipients,
    suppressed_excluded_count: rawEmails.length - recipients.length,
    audience_digest: computeAudienceDigest(recipients),
  };
}

interface BroadcastRow {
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
  provider_accepted_count: number;
  delivered_count: number;
  bounced_count: number;
  complained_count: number;
  idempotency_key: string | null;
  audience_digest: string | null;
  scheduled_at: Date | string | null;
  scheduled_for: Date | string | null;
  cancelled_at: Date | string | null;
  cancelled_by: string | null;
  status: EmailBroadcastStatus;
  error_summary: string | null;
  created_by: string;
  created_by_name: string | null;
  created_at: Date | string;
}

const BROADCAST_SELECT_COLS = `
  b.id::text, b.kind, b.subject, b.body_markdown, b.cta_label, b.cta_url,
  b.audience, b.department_key, b.course_id::text,
  c.slug AS course_slug,
  COALESCE(c.published->>'title', c.draft->>'title') AS course_title,
  b.recipient_count, b.sent_count, b.failed_count,
  b.provider_accepted_count, b.delivered_count, b.bounced_count, b.complained_count,
  b.idempotency_key, b.audience_digest, b.scheduled_at, b.scheduled_for, b.cancelled_at, b.cancelled_by::text,
  b.status, b.error_summary,
  b.created_by::text,
  COALESCE(NULLIF(u.display_name, ''), u.handle, u.email) AS created_by_name,
  b.created_at
`;

function isoOrNull(v: Date | string | null | undefined): string | null {
  if (!v) return null;
  return v instanceof Date ? v.toISOString() : new Date(v).toISOString();
}

function toBroadcastDto(row: BroadcastRow): EmailBroadcastDto {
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
    provider_accepted_count: row.provider_accepted_count ?? 0,
    delivered_count: row.delivered_count ?? 0,
    bounced_count: row.bounced_count ?? 0,
    complained_count: row.complained_count ?? 0,
    idempotency_key: row.idempotency_key ?? null,
    audience_digest: row.audience_digest ?? null,
    scheduled_at: isoOrNull(row.scheduled_at ?? row.scheduled_for),
    scheduled_for: isoOrNull(row.scheduled_for ?? row.scheduled_at),
    cancelled_at: isoOrNull(row.cancelled_at),
    cancelled_by: row.cancelled_by ?? null,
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

type Queryable = Pick<RouteDatabase, "query">;

async function fetchBroadcastById(
  client: Queryable,
  id: string,
): Promise<EmailBroadcastDto | null> {
  const row = (
    await client.query<BroadcastRow>(
      `SELECT ${BROADCAST_SELECT_COLS}
       FROM email_broadcasts b
       LEFT JOIN courses c ON c.id = b.course_id
       LEFT JOIN users u ON u.id = b.created_by
       WHERE b.id = $1::uuid`,
      [id],
    )
  ).rows[0];
  return row ? toBroadcastDto(row) : null;
}

async function refreshBroadcastStats(
  client: Queryable,
  broadcastId: string,
  lastError: string | null = null,
): Promise<EmailBroadcastDto> {
  const counts = (
    await client.query<{ status: EmailDeliveryStatus; cnt: number }>(
      `SELECT status, count(*)::int AS cnt
       FROM email_deliveries
       WHERE broadcast_id = $1::uuid
       GROUP BY status`,
      [broadcastId],
    )
  ).rows;
  const byStatus = new Map<EmailDeliveryStatus, number>();
  for (const r of counts) byStatus.set(r.status, r.cnt);

  const queued = byStatus.get("queued") ?? 0;
  const processing = byStatus.get("processing") ?? 0;
  const accepted =
    (byStatus.get("accepted") ?? 0) +
    (byStatus.get("delivered") ?? 0) +
    (byStatus.get("delayed") ?? 0) +
    (byStatus.get("bounced") ?? 0) +
    (byStatus.get("complained") ?? 0);
  const delivered = byStatus.get("delivered") ?? 0;
  const bounced = byStatus.get("bounced") ?? 0;
  const complained = byStatus.get("complained") ?? 0;
  const failed = byStatus.get("failed") ?? 0;
  const cancelled = byStatus.get("cancelled") ?? 0;

  let status: EmailBroadcastStatus;
  if (queued > 0 && accepted === 0 && failed === 0 && processing === 0) {
    status = "queued";
  } else if (queued > 0 || processing > 0) {
    status = "processing";
  } else if (cancelled > 0 && accepted === 0 && failed === 0) {
    status = "cancelled";
  } else if (accepted > 0 && failed === 0) {
    status = "sent";
  } else if (accepted > 0 && failed > 0) {
    status = "partial";
  } else {
    status = "failed";
  }

  await client.query(
    `UPDATE email_broadcasts
     SET sent_count = $2,
         failed_count = $3,
         provider_accepted_count = $2,
         delivered_count = $4,
         bounced_count = $5,
         complained_count = $6,
         status = CASE WHEN cancelled_at IS NOT NULL AND $7 IN ('queued','processing') THEN 'cancelled' ELSE $7 END,
         error_summary = COALESCE($8, error_summary),
         updated_at = now()
     WHERE id = $1::uuid`,
    [
      broadcastId,
      accepted,
      failed,
      delivered,
      bounced,
      complained,
      status,
      lastError ? sanitizeProviderError(lastError) : null,
    ],
  );

  const dto = await fetchBroadcastById(client, broadcastId);
  if (!dto) missing();
  return dto;
}

/**
 * Process due `queued` deliveries for a single broadcast within an optional time budget.
 * Never resends deliveries already marked `accepted`, `delivered`, `bounced`, or `complained`.
 */
export async function processBroadcastDeliveries(
  db: RouteDatabase,
  broadcastId: string,
  options: { timeBudgetMs?: number; badgeLabel?: string } = {},
): Promise<EmailBroadcastDto> {
  const deadline = Date.now() + (options.timeBudgetMs ?? 9_000);
  const meta = (
    await db.query<{
      id: string;
      kind: "manual" | "course_published";
      subject: string;
      body_markdown: string;
      cta_label: string | null;
      cta_url: string | null;
      cancelled_at: Date | null;
    }>(
      `SELECT id::text, kind, subject, body_markdown, cta_label, cta_url, cancelled_at
       FROM email_broadcasts WHERE id = $1::uuid`,
      [broadcastId],
    )
  ).rows[0];
  if (!meta) missing();
  if (meta.cancelled_at) {
    const dto = await fetchBroadcastById(db, broadcastId);
    return dto!;
  }

  const badgeLabel =
    options.badgeLabel ?? (meta.kind === "course_published" ? "ACADEMY" : "THÔNG BÁO");
  let lastError: string | null = null;

  while (Date.now() < deadline) {
    // Claim up to OUTBOX_BATCH_SIZE due rows atomically with SKIP LOCKED
    const claimed = (
      await db.query<{
        id: string;
        recipient_email: string;
        attempt_count: number;
      }>(
        `WITH next_rows AS (
           SELECT id
           FROM email_deliveries
           WHERE broadcast_id = $1::uuid
             AND status = 'queued'
             AND (next_retry_at IS NULL OR next_retry_at <= now())
           ORDER BY created_at ASC, id ASC
           LIMIT $2
           FOR UPDATE SKIP LOCKED
         )
         UPDATE email_deliveries d
         SET status = 'processing',
             attempt_count = d.attempt_count + 1,
             updated_at = now()
         FROM next_rows
         WHERE d.id = next_rows.id
         RETURNING d.id::text, d.recipient_email, d.attempt_count`,
        [broadcastId, OUTBOX_BATCH_SIZE],
      )
    ).rows;

    if (claimed.length === 0) break;

    const batchKey = createHash("sha256")
      .update(`${broadcastId}:${claimed.map((c) => c.id).join(",")}`, "utf8")
      .digest("hex")
      .slice(0, 40);

    const delivery = await sendViaResendBatches({
      recipients: claimed.map((c) => c.recipient_email),
      subject: meta.subject,
      bodyMarkdown: meta.body_markdown,
      ctaLabel: meta.cta_label,
      ctaUrl: meta.cta_url,
      badgeLabel,
      idempotencyPrefix: `dsuc-${batchKey}`,
    });

    if (delivery.errorSummary) lastError = delivery.errorSummary;

    if (delivery.sentCount > 0 && delivery.failedCount === 0) {
      for (let i = 0; i < claimed.length; i++) {
        const row = claimed[i]!;
        const msgId = delivery.providerMessageIds[i] ?? null;
        await db.query(
          `UPDATE email_deliveries
           SET status = 'accepted',
               provider_message_id = COALESCE($2, provider_message_id),
               last_error = NULL,
               next_retry_at = NULL,
               updated_at = now()
           WHERE id = $1::uuid AND status = 'processing'`,
          [row.id, msgId],
        );
      }
    } else {
      const retryDelaySec = delivery.retryAfterSeconds ?? 60;
      for (const row of claimed) {
        const shouldRetry = delivery.retryable && row.attempt_count < MAX_DELIVERY_ATTEMPTS;
        await db.query(
          `UPDATE email_deliveries
           SET status = $2,
               next_retry_at = CASE WHEN $2 = 'queued' THEN now() + make_interval(secs => $3) ELSE NULL END,
               last_error = $4,
               updated_at = now()
           WHERE id = $1::uuid AND status = 'processing'`,
          [row.id, shouldRetry ? "queued" : "failed", retryDelaySec, lastError],
        );
      }
      // Stop spinning in-request on rate-limit / transient failure; worker tick will retry
      if (delivery.retryable) break;
    }
  }

  return refreshBroadcastStats(db, broadcastId, lastError);
}

export async function listEmailBroadcasts(
  db: RouteDatabase,
  searchParams: URLSearchParams,
): Promise<{
  configured: boolean;
  from_email: string;
  items: EmailBroadcastDto[];
  next_cursor: string | null;
}> {
  queryFields(searchParams, ["cursor", "limit", "status"]);
  const limit = pageLimit(searchParams, 20);
  const rawStatus = searchParams.get("status");
  let statusFilter: EmailBroadcastStatus | null = null;
  if (rawStatus !== null && rawStatus !== "") {
    if (!(EMAIL_BROADCAST_STATUSES as readonly string[]).includes(rawStatus)) {
      invalid("status");
    }
    statusFilter = rawStatus as EmailBroadcastStatus;
  }
  const scope = cursorScope(["email_broadcasts", statusFilter ?? ""]);
  const cursor = decodeCursor(searchParams.get("cursor"), scope);
  const cfg = emailConfig();

  const rows = (
    await db.query<BroadcastRow & { cursor_at: string }>(
      `SELECT ${BROADCAST_SELECT_COLS},
              ${cursorTime("b.created_at")} AS cursor_at
       FROM email_broadcasts b
       LEFT JOIN courses c ON c.id = b.course_id
       LEFT JOIN users u ON u.id = b.created_by
       WHERE ($1::timestamptz IS NULL OR (b.created_at, b.id) < ($1, $2::uuid))
         AND ($4::text IS NULL OR b.status = $4)
       ORDER BY b.created_at DESC, b.id DESC
       LIMIT $3`,
      [cursor?.at ?? null, cursor?.id ?? null, limit + 1, statusFilter],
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
): Promise<{
  recipient_count: number;
  audience_digest: string;
  suppressed_excluded_count: number;
  configured: boolean;
}> {
  const { audience, department_key } = parseAudienceInput(raw);
  const resolved = await withAdminTransaction(db, actorId, (client) =>
    resolveRecipientsWithStats(client, audience, department_key),
  );
  return {
    recipient_count: resolved.recipients.length,
    audience_digest: resolved.audience_digest,
    suppressed_excluded_count: resolved.suppressed_excluded_count,
    configured: emailConfig().configured,
  };
}

export async function getEmailHealth(db: RouteDatabase) {
  const cfg = emailConfig();
  const [queuedRes, suppRes] = await Promise.all([
    db.query<{ cnt: number }>(
      "SELECT count(*)::int AS cnt FROM email_deliveries WHERE status IN ('queued', 'processing')",
    ),
    db.query<{ cnt: number }>("SELECT count(*)::int AS cnt FROM email_suppressions"),
  ]);
  return {
    configured: cfg.configured,
    from_email: cfg.from,
    webhook_configured: cfg.webhookConfigured,
    outbox_queued_count: queuedRes.rows[0]?.cnt ?? 0,
    suppressed_count: suppRes.rows[0]?.cnt ?? 0,
  };
}

export function renderEmailPreview(raw: unknown) {
  const row = object(
    raw,
    ["subject", "body_markdown", "cta_label", "cta_url", "badge_label"],
    ["subject", "body_markdown"],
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
  const badgeLabel =
    row.badge_label === undefined || row.badge_label === null || row.badge_label === ""
      ? "THÔNG BÁO"
      : text(row.badge_label, "badge_label", 40, false, true)!;
  const rendered = renderDsucEmail({
    subject,
    bodyMarkdown,
    ctaLabel,
    ctaUrl,
    badgeLabel,
  });
  return { subject, html: rendered.html, text: rendered.text };
}

export async function getEmailBroadcastDetail(db: RouteDatabase, broadcastId: string) {
  if (!uuidPattern.test(broadcastId)) {
    throw new AdminInputError(422, "invalid_field", "Invalid broadcast_id", "broadcast_id");
  }
  const broadcast = await fetchBroadcastById(db, broadcastId);
  if (!broadcast) missing();
  const counts = (
    await db.query<{ status: EmailDeliveryStatus; cnt: number }>(
      `SELECT status, count(*)::int AS cnt
       FROM email_deliveries
       WHERE broadcast_id = $1::uuid
       GROUP BY status`,
      [broadcastId],
    )
  ).rows;
  const deliveries: Record<string, number> = {
    queued: 0,
    processing: 0,
    accepted: 0,
    delivered: 0,
    delayed: 0,
    bounced: 0,
    complained: 0,
    failed: 0,
    cancelled: 0,
  };
  for (const r of counts) deliveries[r.status] = r.cnt;
  return { broadcast, deliveries };
}

export async function updateScheduledEmailBroadcast(
  db: RouteDatabase,
  actorId: string,
  broadcastId: string,
  raw: unknown,
): Promise<EmailBroadcastDto> {
  if (!uuidPattern.test(broadcastId)) {
    throw new AdminInputError(422, "invalid_field", "Invalid broadcast_id", "broadcast_id");
  }
  const row = object(raw, [
    "subject",
    "body_markdown",
    "cta_label",
    "cta_url",
    "audience",
    "department_key",
    "scheduled_at",
  ]);
  if (Object.keys(row).length === 0) {
    throw new AdminInputError(422, "invalid_field", "At least one field must be provided");
  }

  return withAdminTransaction(db, actorId, async (client) => {
    const locked = (
      await client.query<{ id: string; status: EmailBroadcastStatus }>(
        "SELECT id::text, status FROM email_broadcasts WHERE id = $1::uuid FOR UPDATE",
        [broadcastId],
      )
    ).rows[0];
    if (!locked) missing();
    if (locked.status !== "scheduled") {
      throw new AdminInputError(
        409,
        "broadcast_not_scheduled",
        `Broadcast in status "${locked.status}" cannot be edited; only scheduled broadcasts can be updated.`,
      );
    }

    const existing = (await fetchBroadcastById(client, broadcastId))!;
    const nextSubject = Object.hasOwn(row, "subject")
      ? text(row.subject, "subject", 200, false, true)!
      : existing.subject;
    const nextBody = Object.hasOwn(row, "body_markdown")
      ? text(row.body_markdown, "body_markdown", 20000, false, true)!
      : existing.body_markdown;

    const nextCtaLabel = Object.hasOwn(row, "cta_label")
      ? row.cta_label === null || row.cta_label === ""
        ? null
        : text(row.cta_label, "cta_label", 80, false, true)!
      : existing.cta_label;
    const nextCtaUrl = Object.hasOwn(row, "cta_url")
      ? row.cta_url === null || row.cta_url === ""
        ? null
        : webUrl(row.cta_url, "cta_url")
      : existing.cta_url;
    if ((nextCtaLabel === null) !== (nextCtaUrl === null)) {
      throw new AdminInputError(
        422,
        "invalid_field",
        "cta_label and cta_url must both be provided together",
        nextCtaLabel === null ? "cta_label" : "cta_url",
      );
    }
    if (nextCtaUrl && !/^https:\/\//i.test(nextCtaUrl)) {
      throw new AdminInputError(422, "invalid_field", "cta_url must use https", "cta_url");
    }

    const nextAudienceRaw = Object.hasOwn(row, "audience") ? row.audience : existing.audience;
    const nextDeptRaw = Object.hasOwn(row, "department_key")
      ? row.department_key
      : nextAudienceRaw === "department"
        ? existing.department_key
        : null;
    const { audience: nextAudience, department_key: nextDepartmentKey } = parseAudienceInput({
      audience: nextAudienceRaw,
      department_key: nextDeptRaw,
    });

    let nextScheduledIso = existing.scheduled_at;
    if (Object.hasOwn(row, "scheduled_at")) {
      const parsed = parseScheduledAt(row.scheduled_at, "scheduled_at");
      if (!parsed) invalid("scheduled_at");
      nextScheduledIso = parsed.toISOString();
    }

    const resolved = await resolveRecipientsWithStats(client, nextAudience, nextDepartmentKey);
    if (resolved.recipients.length === 0) {
      throw new AdminInputError(
        422,
        "no_recipients",
        "Không có người dùng active nào có email hợp lệ trong nhóm nhận đã chọn.",
        "audience",
      );
    }

    await client.query(
      `UPDATE email_broadcasts
       SET subject = $2,
           body_markdown = $3,
           cta_label = $4,
           cta_url = $5,
           audience = $6,
           department_key = $7,
           scheduled_at = $8::timestamptz,
           scheduled_for = $8::timestamptz,
           recipient_count = $9,
           audience_digest = $10,
           updated_at = now()
       WHERE id = $1::uuid`,
      [
        broadcastId,
        nextSubject,
        nextBody,
        nextCtaLabel,
        nextCtaUrl,
        nextAudience,
        nextDepartmentKey,
        nextScheduledIso,
        resolved.recipients.length,
        resolved.audience_digest,
      ],
    );

    const updated = (await fetchBroadcastById(client, broadcastId))!;
    await writeAudit(client, {
      actorId,
      action: "email.broadcast_update",
      table: "email_broadcasts",
      recordId: broadcastId,
      before: {
        subject: existing.subject,
        audience: existing.audience,
        department_key: existing.department_key,
        scheduled_at: existing.scheduled_at,
      },
      after: {
        subject: updated.subject,
        audience: updated.audience,
        department_key: updated.department_key,
        scheduled_at: updated.scheduled_at,
        recipient_count: updated.recipient_count,
      },
    });
    return updated;
  });
}

export async function cancelEmailBroadcast(
  db: RouteDatabase,
  actorId: string,
  broadcastId: string,
) {
  if (!uuidPattern.test(broadcastId)) {
    throw new AdminInputError(422, "invalid_field", "Invalid broadcast_id", "broadcast_id");
  }
  return withAdminTransaction(db, actorId, async (client) => {
    const locked = (
      await client.query<{ id: string; status: EmailBroadcastStatus }>(
        "SELECT id::text, status FROM email_broadcasts WHERE id = $1::uuid FOR UPDATE",
        [broadcastId],
      )
    ).rows[0];
    if (!locked) missing();
    const existing = (await fetchBroadcastById(client, broadcastId))!;
    if (!["scheduled", "queued", "processing"].includes(existing.status)) {
      throw new AdminInputError(
        409,
        "broadcast_not_scheduled",
        `Cannot cancel broadcast in status "${existing.status}"`,
      );
    }
    if (existing.status === "scheduled") {
      await client.query(
        `UPDATE email_broadcasts
         SET cancelled_at = COALESCE(cancelled_at, now()),
             cancelled_by = $2::uuid,
             status = 'cancelled',
             updated_at = now()
         WHERE id = $1::uuid`,
        [broadcastId, actorId],
      );
      const updated = (await fetchBroadcastById(client, broadcastId))!;
      await writeAudit(client, {
        actorId,
        action: "email.broadcast_cancel",
        table: "email_broadcasts",
        recordId: broadcastId,
        before: { status: existing.status, scheduled_at: existing.scheduled_at },
        after: { status: updated.status, cancelled_by: actorId, cancelled_deliveries: 0 },
      });
      return { cancelled: true, cancelled_deliveries: 0, broadcast: updated };
    }
    const cancelledRows = await client.query(
      `UPDATE email_deliveries
       SET status = 'cancelled', next_retry_at = NULL, updated_at = now()
       WHERE broadcast_id = $1::uuid AND status = 'queued'`,
      [broadcastId],
    );
    await client.query(
      `UPDATE email_broadcasts
       SET cancelled_at = COALESCE(cancelled_at, now()),
           cancelled_by = $2::uuid,
           status = 'cancelled',
           updated_at = now()
       WHERE id = $1::uuid`,
      [broadcastId, actorId],
    );
    const updated = await refreshBroadcastStats(client, broadcastId);
    await writeAudit(client, {
      actorId,
      action: "email.broadcast_cancel",
      table: "email_broadcasts",
      recordId: broadcastId,
      before: { status: existing.status },
      after: { status: updated.status, cancelled_by: actorId, cancelled_deliveries: cancelledRows.rowCount ?? 0 },
    });
    return { cancelled: true, cancelled_deliveries: cancelledRows.rowCount ?? 0, broadcast: updated };
  });
}

export async function retryEmailBroadcast(
  db: RouteDatabase,
  actorId: string,
  broadcastId: string,
) {
  if (!uuidPattern.test(broadcastId)) {
    throw new AdminInputError(422, "invalid_field", "Invalid broadcast_id", "broadcast_id");
  }
  if (!emailConfig().configured) {
    throw new AdminInputError(
      503,
      "email_not_configured",
      "Chưa cấu hình RESEND_API_KEY trên máy chủ.",
    );
  }
  const requeued = await withAdminTransaction(db, actorId, async (client) => {
    const existing = await fetchBroadcastById(client, broadcastId);
    if (!existing) missing();
    const res = await client.query(
      `UPDATE email_deliveries
       SET status = 'queued', attempt_count = 0, next_retry_at = NULL, last_error = NULL, updated_at = now()
       WHERE broadcast_id = $1::uuid AND status = 'failed'`,
      [broadcastId],
    );
    const count = res.rowCount ?? 0;
    if (count === 0) {
      throw new AdminInputError(
        409,
        "no_retryable_deliveries",
        "No failed deliveries eligible for retry.",
      );
    }
    await client.query(
      `UPDATE email_broadcasts SET status = 'queued', updated_at = now() WHERE id = $1::uuid`,
      [broadcastId],
    );
    await writeAudit(client, {
      actorId,
      action: "email.broadcast_retry",
      table: "email_broadcasts",
      recordId: broadcastId,
      before: { status: existing.status, failed_count: existing.failed_count },
      after: { requeued_count: count },
    });
    return count;
  });
  const broadcast = await processBroadcastDeliveries(db, broadcastId, { timeBudgetMs: 9_000 });
  return { requeued_count: requeued, broadcast };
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
      "idempotency_key",
      "expected_audience_digest",
      "scheduled_at",
      "scheduled_for",
      "enqueue_only",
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
  const enqueueOnly =
    row.enqueue_only === undefined ? false : bool(row.enqueue_only, "enqueue_only");
  const idempotencyKey =
    row.idempotency_key === undefined || row.idempotency_key === null || row.idempotency_key === ""
      ? null
      : opaque(row.idempotency_key, "idempotency_key", false);
  const expectedDigest =
    row.expected_audience_digest === undefined ||
    row.expected_audience_digest === null ||
    row.expected_audience_digest === ""
      ? null
      : opaque(row.expected_audience_digest, "expected_audience_digest", false);

  const parsedScheduledAt = parseScheduledAt(row.scheduled_at, "scheduled_at");
  const parsedScheduledFor = parseScheduledAt(row.scheduled_for, "scheduled_for");
  if (
    parsedScheduledAt &&
    parsedScheduledFor &&
    parsedScheduledAt.getTime() !== parsedScheduledFor.getTime()
  ) {
    invalid("scheduled_at");
  }
  const scheduledAt = parsedScheduledAt ?? parsedScheduledFor;
  if (testOnly && scheduledAt !== null) {
    throw new AdminInputError(
      422,
      "invalid_field",
      "Không thể hẹn lịch khi gửi email thử (test_only: true).",
      "scheduled_at",
    );
  }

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
    await withAdminTransaction(db, actor.id, async (client) => {
      await writeAudit(client, {
        actorId: actor.id,
        action: "email.test_send",
        table: "email_broadcasts",
        recordId: actor.id,
        before: null,
        after: { subject, test_only: true },
      });
    }).catch(() => undefined);
    return {
      test_only: true,
      sent_to: adminEmail,
      broadcast: null,
    };
  }

  // Persist broadcast + per-recipient outbox rows BEFORE making any Resend call.
  const enqueued = await withAdminTransaction(db, actor.id, async (client) => {
    if (idempotencyKey) {
      const existing = (
        await client.query<{ id: string }>(
          "SELECT id::text FROM email_broadcasts WHERE idempotency_key = $1",
          [idempotencyKey],
        )
      ).rows[0];
      if (existing) {
        const dto = await fetchBroadcastById(client, existing.id);
        return { deduplicated: true, broadcast: dto! };
      }
    }

    const resolved = await resolveRecipientsWithStats(client, audience, department_key);
    if (resolved.recipients.length === 0) {
      throw new AdminInputError(
        422,
        "no_recipients",
        "Không có người dùng active nào có email hợp lệ trong nhóm nhận đã chọn.",
        "audience",
      );
    }
    if (expectedDigest && expectedDigest !== resolved.audience_digest) {
      throw new AdminInputError(
        409,
        "audience_changed",
        "Danh sách người nhận đã thay đổi kể từ lần xem trước. Vui lòng preview lại trước khi gửi.",
        "expected_audience_digest",
      );
    }

    const isScheduled = scheduledAt !== null;
    const initialStatus: EmailBroadcastStatus = isScheduled ? "scheduled" : "queued";
    const scheduledIso = scheduledAt ? scheduledAt.toISOString() : null;

    const inserted = (
      await client.query<{ id: string }>(
        `INSERT INTO email_broadcasts (
           kind, subject, body_markdown, cta_label, cta_url,
           audience, department_key, course_id,
           recipient_count, sent_count, failed_count,
           idempotency_key, audience_digest, scheduled_at, scheduled_for,
           status, error_summary, created_by
         ) VALUES (
           'manual', $1, $2, $3, $4,
           $5, $6, NULL,
           $7, 0, 0,
           $8, $9, $10, $10,
           $11, NULL, $12
         )
         RETURNING id::text`,
        [
          subject,
          bodyMarkdown,
          ctaLabel,
          ctaUrl,
          audience,
          department_key,
          resolved.recipients.length,
          idempotencyKey,
          resolved.audience_digest,
          scheduledIso,
          initialStatus,
          actor.id,
        ],
      )
    ).rows[0]!;

    if (!isScheduled) {
      const recipientKeys = resolved.recipients.map(
        (email) =>
          `${inserted.id}:${createHash("sha256").update(email, "utf8").digest("hex").slice(0, 24)}`,
      );
      await client.query(
        `INSERT INTO email_deliveries (broadcast_id, recipient_email, idempotency_key, status)
         SELECT $1::uuid, u.email, u.ikey, 'queued'
         FROM unnest($2::text[], $3::text[]) AS u(email, ikey)`,
        [inserted.id, resolved.recipients, recipientKeys],
      );
    }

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
        recipient_count: resolved.recipients.length,
        audience_digest: resolved.audience_digest,
        scheduled_at: scheduledIso,
        status: initialStatus,
      },
    });

    const dto = await fetchBroadcastById(client, inserted.id);
    return { deduplicated: false, broadcast: dto! };
  });

  if (enqueued.deduplicated) {
    return {
      test_only: false,
      sent_to: null,
      deduplicated: true,
      broadcast: enqueued.broadcast,
    };
  }

  if (enqueueOnly || scheduledAt !== null) {
    return {
      test_only: false,
      sent_to: null,
      deduplicated: false,
      broadcast: enqueued.broadcast,
    };
  }

  const processed = await processBroadcastDeliveries(db, enqueued.broadcast.id, {
    timeBudgetMs: 9_000,
    badgeLabel: "THÔNG BÁO",
  });

  return {
    test_only: false,
    sent_to: null,
    deduplicated: false,
    broadcast: processed,
  };
}

export interface CoursePublishEmailNotification {
  attempted: boolean;
  status:
    | "sent"
    | "partial"
    | "failed"
    | "queued"
    | "processing"
    | "skipped_not_configured"
    | "skipped_no_recipients"
    | "skipped_already_notified";
  audience: EmailAudience;
  recipient_count: number;
  sent_count: number;
  failed_count: number;
  broadcast_id: string | null;
  error: string | null;
}

/**
 * Automatically notify learners when an admin publishes a course with `notify_learners: true`.
 * Deduplicated per course via stable `idempotency_key = course_published:<courseId>`.
 * Never throws so Resend/network outages cannot roll back or fail the course publication.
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

  const idempotencyKey = `course_published:${course.id}`;
  try {
    const enqueued = await withAdminTransaction(db, actorId, async (client) => {
      const existing = (
        await client.query<{
          id: string;
          status: EmailBroadcastStatus;
          recipient_count: number;
          sent_count: number;
          failed_count: number;
        }>(
          `SELECT id::text, status, recipient_count, sent_count, failed_count
           FROM email_broadcasts
           WHERE idempotency_key = $1`,
          [idempotencyKey],
        )
      ).rows[0];
      if (existing) {
        return { existing, createdId: null as string | null, recipientCount: existing.recipient_count };
      }

      const resolved = await resolveRecipientsWithStats(client, audience, null);
      if (resolved.recipients.length === 0) {
        return { existing: null, createdId: null as string | null, recipientCount: 0 };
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

      const inserted = (
        await client.query<{ id: string }>(
          `INSERT INTO email_broadcasts (
             kind, subject, body_markdown, cta_label, cta_url,
             audience, department_key, course_id,
             recipient_count, sent_count, failed_count,
             idempotency_key, audience_digest, status, error_summary, created_by
           ) VALUES (
             'course_published', $1, $2, $3, $4,
             $5, NULL, $6,
             $7, 0, 0,
             $8, $9, 'queued', NULL, $10
           )
           RETURNING id::text`,
          [
            subject,
            bodyMarkdown,
            ctaLabel,
            ctaUrl,
            audience,
            course.id,
            resolved.recipients.length,
            idempotencyKey,
            resolved.audience_digest,
            actorId,
          ],
        )
      ).rows[0]!;

      const recipientKeys = resolved.recipients.map(
        (email) =>
          `${inserted.id}:${createHash("sha256").update(email, "utf8").digest("hex").slice(0, 24)}`,
      );
      await client.query(
        `INSERT INTO email_deliveries (broadcast_id, recipient_email, idempotency_key, status)
         SELECT $1::uuid, u.email, u.ikey, 'queued'
         FROM unnest($2::text[], $3::text[]) AS u(email, ikey)`,
        [inserted.id, resolved.recipients, recipientKeys],
      );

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
          recipient_count: resolved.recipients.length,
          status: "queued",
        },
      });
      return { existing: null, createdId: inserted.id, recipientCount: resolved.recipients.length };
    });

    if (enqueued.existing) {
      return {
        attempted: false,
        status: "skipped_already_notified",
        audience,
        recipient_count: enqueued.existing.recipient_count,
        sent_count: enqueued.existing.sent_count,
        failed_count: enqueued.existing.failed_count,
        broadcast_id: enqueued.existing.id,
        error: null,
      };
    }
    if (!enqueued.createdId) {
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

    const processed = await processBroadcastDeliveries(db, enqueued.createdId, {
      timeBudgetMs: 8_000,
      badgeLabel: "ACADEMY",
    });

    return {
      attempted: true,
      status:
        processed.status === "sent" ||
        processed.status === "partial" ||
        processed.status === "queued" ||
        processed.status === "processing"
          ? processed.status
          : "failed",
      audience,
      recipient_count: processed.recipient_count,
      sent_count: processed.sent_count,
      failed_count: processed.failed_count,
      broadcast_id: processed.id,
      error: processed.error_summary,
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
      error:
        err instanceof Error
          ? sanitizeProviderError(err.message)
          : "Email notification failed",
    };
  }
}

/**
 * Durable outbox worker tick (`POST /internal/email/tick`).
 * Revalidates the creator's live admin permissions before processing queued/scheduled/retryable broadcasts.
 */
export async function runEmailOutboxTick(db: RouteDatabase): Promise<{
  skipped_locked: boolean;
  dispatched_scheduled: number;
  processed_broadcasts: number;
  cancelled_unauthorized: number;
}> {
  if (!emailConfig().configured) {
    return {
      skipped_locked: false,
      dispatched_scheduled: 0,
      processed_broadcasts: 0,
      cancelled_unauthorized: 0,
    };
  }
  const lockClient = await db.connect();
  const dueBroadcasts: Array<{ id: string; created_by: string }> = [];
  let dispatchedScheduled = 0;
  let cancelledUnauthorized = 0;

  try {
    await lockClient.query("BEGIN");
    const lockRes = await lockClient.query<{ ok: boolean }>(
      "SELECT pg_try_advisory_xact_lock(hashtextextended('dsuc:email:tick', 0)) AS ok",
    );
    if (!lockRes.rows[0]?.ok) {
      await lockClient.query("ROLLBACK");
      return {
        skipped_locked: true,
        dispatched_scheduled: 0,
        processed_broadcasts: 0,
        cancelled_unauthorized: 0,
      };
    }

    // 1. Materialize due `scheduled` broadcasts using live recipient resolution (excludes locked/suppressed)
    const dueScheduled = (
      await lockClient.query<{
        id: string;
        audience: EmailAudience;
        department_key: string | null;
        created_by: string;
        is_still_admin: boolean;
      }>(
        `SELECT b.id::text, b.audience, b.department_key, b.created_by::text,
                (u.status = 'active' AND u.role = 'member' AND (
                  u.position IN ('president', 'vice_president', 'corelead', 'media_lead')
                  OR EXISTS (SELECT 1 FROM departments d WHERE d.lead_user_id = u.id)
                )) AS is_still_admin
         FROM email_broadcasts b
         JOIN users u ON u.id = b.created_by
         WHERE b.status = 'scheduled'
           AND b.cancelled_at IS NULL
           AND COALESCE(b.scheduled_at, b.scheduled_for) <= now()
         ORDER BY COALESCE(b.scheduled_at, b.scheduled_for) ASC, b.id ASC
         LIMIT 10`,
      )
    ).rows;

    for (const s of dueScheduled) {
      if (!s.is_still_admin) {
        await lockClient.query(
          `UPDATE email_broadcasts
           SET cancelled_at = now(), status = 'cancelled',
               error_summary = 'Creator admin permission revoked', updated_at = now()
           WHERE id = $1::uuid AND status = 'scheduled'`,
          [s.id],
        );
        cancelledUnauthorized++;
        continue;
      }

      await lockClient.query("SAVEPOINT dispatch_scheduled");
      try {
        const lockedRow = (
          await lockClient.query<{ status: EmailBroadcastStatus }>(
            "SELECT status FROM email_broadcasts WHERE id = $1::uuid FOR UPDATE",
            [s.id],
          )
        ).rows[0];
        if (!lockedRow || lockedRow.status !== "scheduled") {
          await lockClient.query("ROLLBACK TO SAVEPOINT dispatch_scheduled");
          await lockClient.query("RELEASE SAVEPOINT dispatch_scheduled");
          continue;
        }
        const resolved = await resolveRecipientsWithStats(lockClient, s.audience, s.department_key);
        if (resolved.recipients.length === 0) {
          await lockClient.query(
            `UPDATE email_broadcasts
             SET status = 'failed', recipient_count = 0,
                 error_summary = 'No eligible active recipients at scheduled send time',
                 updated_at = now()
             WHERE id = $1::uuid`,
            [s.id],
          );
          await lockClient.query("RELEASE SAVEPOINT dispatch_scheduled");
          continue;
        }
        const recipientKeys = resolved.recipients.map(
          (email) =>
            `${s.id}:${createHash("sha256").update(email, "utf8").digest("hex").slice(0, 24)}`,
        );
        await lockClient.query(
          `INSERT INTO email_deliveries (broadcast_id, recipient_email, idempotency_key, status)
           SELECT $1::uuid, u.email, u.ikey, 'queued'
           FROM unnest($2::text[], $3::text[]) AS u(email, ikey)
           ON CONFLICT (idempotency_key) DO NOTHING`,
          [s.id, resolved.recipients, recipientKeys],
        );
        await lockClient.query(
          `UPDATE email_broadcasts
           SET status = 'queued',
               recipient_count = $2,
               audience_digest = $3,
               updated_at = now()
           WHERE id = $1::uuid`,
          [s.id, resolved.recipients.length, resolved.audience_digest],
        );
        await lockClient.query("RELEASE SAVEPOINT dispatch_scheduled");
        dispatchedScheduled++;
      } catch (err) {
        await lockClient.query("ROLLBACK TO SAVEPOINT dispatch_scheduled").catch(() => undefined);
        await lockClient.query("RELEASE SAVEPOINT dispatch_scheduled").catch(() => undefined);
        throw err;
      }
    }

    // 2. Recover stuck `processing` deliveries older than 5 minutes back to `queued`
    await lockClient.query(
      `UPDATE email_deliveries
       SET status = CASE WHEN attempt_count < $1 THEN 'queued' ELSE 'failed' END,
           last_error = COALESCE(last_error, 'Worker timeout recovered'),
           updated_at = now()
       WHERE status = 'processing' AND updated_at < now() - interval '5 minutes'`,
      [MAX_DELIVERY_ATTEMPTS],
    );

    const rows = (
      await lockClient.query<{ id: string; created_by: string; is_still_admin: boolean }>(
        `SELECT b.id::text, b.created_by::text,
                (u.status = 'active' AND u.role = 'member' AND (
                  u.position IN ('president', 'vice_president', 'corelead', 'media_lead')
                  OR EXISTS (SELECT 1 FROM departments d WHERE d.lead_user_id = u.id)
                )) AS is_still_admin
         FROM email_broadcasts b
         JOIN users u ON u.id = b.created_by
         WHERE b.cancelled_at IS NULL
           AND b.status IN ('queued', 'processing')
           AND (COALESCE(b.scheduled_at, b.scheduled_for) IS NULL OR COALESCE(b.scheduled_at, b.scheduled_for) <= now())
           AND EXISTS (
             SELECT 1 FROM email_deliveries d
             WHERE d.broadcast_id = b.id
               AND d.status = 'queued'
               AND (d.next_retry_at IS NULL OR d.next_retry_at <= now())
           )
         ORDER BY b.created_at ASC
         LIMIT 10`,
      )
    ).rows;

    for (const r of rows) {
      if (!r.is_still_admin) {
        await lockClient.query(
          `UPDATE email_deliveries
           SET status = 'cancelled', last_error = 'Creator admin permission revoked', updated_at = now()
           WHERE broadcast_id = $1::uuid AND status = 'queued'`,
          [r.id],
        );
        await lockClient.query(
          `UPDATE email_broadcasts
           SET cancelled_at = now(), status = 'cancelled', error_summary = 'Creator admin permission revoked', updated_at = now()
           WHERE id = $1::uuid`,
          [r.id],
        );
        cancelledUnauthorized++;
      } else {
        dueBroadcasts.push({ id: r.id, created_by: r.created_by });
      }
    }
    await lockClient.query("COMMIT");
  } catch (error) {
    await lockClient.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    lockClient.release();
  }

  for (const b of dueBroadcasts) {
    await processBroadcastDeliveries(db, b.id, { timeBudgetMs: 6_000 });
  }

  return {
    skipped_locked: false,
    dispatched_scheduled: dispatchedScheduled,
    processed_broadcasts: dueBroadcasts.length,
    cancelled_unauthorized: cancelledUnauthorized,
  };
}

const WEBHOOK_STATUS_MAP: Record<string, EmailDeliveryStatus> = {
  "email.sent": "accepted",
  "email.delivered": "delivered",
  "email.delivery_delayed": "delayed",
  "email.bounced": "bounced",
  "email.complained": "complained",
};

const TERMINAL_STATUSES = new Set<EmailDeliveryStatus>(["delivered", "bounced", "complained"]);

/** Process an authenticated, signature-verified Resend webhook event idempotently. */
export async function handleResendWebhookEvent(
  db: RouteDatabase,
  payload: unknown,
): Promise<{ handled: boolean; delivery_id: string | null; status: string | null }> {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { handled: false, delivery_id: null, status: null };
  }
  const event = payload as {
    type?: unknown;
    data?: { email_id?: unknown; to?: unknown };
  };
  const nextStatus = typeof event.type === "string" ? WEBHOOK_STATUS_MAP[event.type] : undefined;
  const emailId = typeof event.data?.email_id === "string" ? event.data.email_id.trim() : "";
  if (!nextStatus || !emailId) {
    return { handled: false, delivery_id: null, status: null };
  }

  const row = (
    await db.query<{ id: string; broadcast_id: string; recipient_email: string; status: EmailDeliveryStatus }>(
      `SELECT id::text, broadcast_id::text, recipient_email, status
       FROM email_deliveries
       WHERE provider_message_id = $1`,
      [emailId],
    )
  ).rows[0];

  if (!row) {
    return { handled: false, delivery_id: null, status: null };
  }

  // Out-of-order guard: never downgrade a terminal status (delivered/bounced/complained) back to accepted/delayed
  if (TERMINAL_STATUSES.has(row.status) && !TERMINAL_STATUSES.has(nextStatus)) {
    return { handled: true, delivery_id: row.id, status: row.status };
  }

  await db.query(
    `UPDATE email_deliveries
     SET status = $2, updated_at = now()
     WHERE id = $1::uuid`,
    [row.id, nextStatus],
  );

  if (nextStatus === "bounced" || nextStatus === "complained") {
    await db.query(
      `INSERT INTO email_suppressions (email, reason, provider_message_id)
       VALUES ($1, $2, $3)
       ON CONFLICT (email) DO UPDATE SET reason = EXCLUDED.reason, provider_message_id = EXCLUDED.provider_message_id`,
      [row.recipient_email.toLowerCase(), nextStatus, emailId],
    );
  }

  await refreshBroadcastStats(db, row.broadcast_id);
  return { handled: true, delivery_id: row.id, status: nextStatus };
}
