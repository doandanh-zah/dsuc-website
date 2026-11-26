import type { PoolClient } from "pg";
import type { Account } from "../../accounts.ts";
import type { RouteDatabase } from "../../routes/types.ts";
import { bool, object } from "../admin-users/common.ts";
import { decryptChannelCredentials, type StoredChannelCredentials } from "./crypto.ts";
import { isSocialApprover, nowVnTime, parseMinutes, todayVnIso } from "./permissions.ts";
import { CHANNEL_LABELS, SocialInputError, type SocialChannelKey } from "./validation.ts";

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
const VN_DAY_CODES = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"] as const;
const LOCK_KEY = "dsuc:social:publish";
const PUBLISH_TIMEOUT_MS = 15_000;

function vnDayCode(now: Date): string {
  const shifted = new Date(now.getTime() + VN_OFFSET_MS);
  return VN_DAY_CODES[shifted.getUTCDay()] ?? "T2";
}

export class SocialPublishError extends Error {
  readonly statusCode: number;
  readonly authExpired: boolean;

  constructor(message: string, statusCode = 502, authExpired = false) {
    super(message);
    this.name = "SocialPublishError";
    this.statusCode = statusCode;
    this.authExpired = authExpired;
  }
}

export interface PublishChannelRequest {
  channel: SocialChannelKey;
  postId: string;
  title: string;
  caption: string;
  mediaUrls: string[];
  credentials: StoredChannelCredentials;
}

export interface PublishChannelResult {
  externalId: string | null;
  externalUrl: string | null;
}

export type SocialChannelPublisher = (request: PublishChannelRequest) => Promise<PublishChannelResult>;

function truncateCaption(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, Math.max(0, maxChars - 1)).trimEnd()}…`;
}

async function readJsonSafe(response: Response): Promise<Record<string, unknown>> {
  const raw = await response.text().catch(() => "");
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return { raw: raw.slice(0, 200) };
  }
}

function providerErrorMessage(channel: SocialChannelKey, status: number, payload: Record<string, unknown>): string {
  const detail =
    typeof payload.detail === "string" ? payload.detail
      : typeof payload.message === "string" ? payload.message
      : payload.error && typeof payload.error === "object" && typeof (payload.error as Record<string, unknown>).message === "string"
        ? String((payload.error as Record<string, unknown>).message)
      : `HTTP ${status}`;
  return `${CHANNEL_LABELS[channel]} từ chối đăng bài (${status}): ${detail.slice(0, 180)}`;
}

async function defaultChannelPublisher(req: PublishChannelRequest): Promise<PublishChannelResult> {
  const token = req.credentials.access_token;
  if (!token) {
    throw new SocialPublishError(
      `Kênh ${CHANNEL_LABELS[req.channel]} thiếu access token.`,
      401,
      true,
    );
  }

  if (req.channel === "x") {
    const response = await fetch("https://api.x.com/2/tweets", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ text: truncateCaption(req.caption, 280) }),
      signal: AbortSignal.timeout(PUBLISH_TIMEOUT_MS),
    });
    const payload = await readJsonSafe(response);
    if (!response.ok) {
      throw new SocialPublishError(
        providerErrorMessage("x", response.status, payload),
        response.status,
        response.status === 401 || response.status === 403,
      );
    }
    const data = payload.data && typeof payload.data === "object" ? (payload.data as Record<string, unknown>) : {};
    const id = typeof data.id === "string" ? data.id : null;
    return { externalId: id, externalUrl: id ? `https://x.com/i/web/status/${id}` : null };
  }

  if (req.channel === "facebook") {
    const target = encodeURIComponent(req.credentials.account_id || "me");
    const params = new URLSearchParams({ message: req.caption, access_token: token });
    const response = await fetch(`https://graph.facebook.com/v21.0/${target}/feed`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: params.toString(),
      signal: AbortSignal.timeout(PUBLISH_TIMEOUT_MS),
    });
    const payload = await readJsonSafe(response);
    if (!response.ok) {
      throw new SocialPublishError(
        providerErrorMessage("facebook", response.status, payload),
        response.status,
        response.status === 401 || response.status === 403,
      );
    }
    const id = typeof payload.id === "string" ? payload.id : null;
    return { externalId: id, externalUrl: id ? `https://www.facebook.com/${id}` : null };
  }

  if (req.channel === "linkedin") {
    const author = req.credentials.account_id?.startsWith("urn:li:")
      ? req.credentials.account_id
      : req.credentials.account_id
        ? `urn:li:person:${req.credentials.account_id}`
        : null;
    if (!author) {
      throw new SocialPublishError("Kênh LinkedIn thiếu account_id (URN tác giả).", 422, false);
    }
    const response = await fetch("https://api.linkedin.com/v2/ugcPosts", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "X-Restli-Protocol-Version": "2.0.0",
      },
      body: JSON.stringify({
        author,
        lifecycleState: "PUBLISHED",
        specificContent: {
          "com.linkedin.ugc.ShareContent": {
            shareCommentary: { text: req.caption },
            shareMediaCategory: "NONE",
          },
        },
        visibility: { "com.linkedin.ugc.MemberNetworkVisibility": "PUBLIC" },
      }),
      signal: AbortSignal.timeout(PUBLISH_TIMEOUT_MS),
    });
    const payload = await readJsonSafe(response);
    if (!response.ok) {
      throw new SocialPublishError(
        providerErrorMessage("linkedin", response.status, payload),
        response.status,
        response.status === 401 || response.status === 403,
      );
    }
    const id = typeof payload.id === "string" ? payload.id : response.headers.get("x-restli-id");
    return { externalId: id, externalUrl: id ? `https://www.linkedin.com/feed/update/${id}` : null };
  }

  if (req.channel === "threads") {
    const target = encodeURIComponent(req.credentials.account_id || "me");
    const createParams = new URLSearchParams({
      media_type: "TEXT",
      text: truncateCaption(req.caption, 500),
      access_token: token,
    });
    const createRes = await fetch(`https://graph.threads.net/v1.0/${target}/threads`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: createParams.toString(),
      signal: AbortSignal.timeout(PUBLISH_TIMEOUT_MS),
    });
    const createPayload = await readJsonSafe(createRes);
    if (!createRes.ok || typeof createPayload.id !== "string") {
      throw new SocialPublishError(
        providerErrorMessage("threads", createRes.status, createPayload),
        createRes.status,
        createRes.status === 401 || createRes.status === 403,
      );
    }
    const pubParams = new URLSearchParams({
      creation_id: createPayload.id,
      access_token: token,
    });
    const pubRes = await fetch(`https://graph.threads.net/v1.0/${target}/threads_publish`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: pubParams.toString(),
      signal: AbortSignal.timeout(PUBLISH_TIMEOUT_MS),
    });
    const pubPayload = await readJsonSafe(pubRes);
    if (!pubRes.ok) {
      throw new SocialPublishError(
        providerErrorMessage("threads", pubRes.status, pubPayload),
        pubRes.status,
        pubRes.status === 401 || pubRes.status === 403,
      );
    }
    const id = typeof pubPayload.id === "string" ? pubPayload.id : createPayload.id;
    return { externalId: id, externalUrl: null };
  }

  if (req.channel === "instagram") {
    const mediaUrl = req.mediaUrls[0];
    if (!mediaUrl) {
      throw new SocialPublishError("Instagram yêu cầu ít nhất 1 ảnh có URL công khai để đăng tự động.", 422, false);
    }
    const target = encodeURIComponent(req.credentials.account_id || "me");
    const createParams = new URLSearchParams({
      image_url: mediaUrl,
      caption: req.caption,
      access_token: token,
    });
    const createRes = await fetch(`https://graph.facebook.com/v21.0/${target}/media`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: createParams.toString(),
      signal: AbortSignal.timeout(PUBLISH_TIMEOUT_MS),
    });
    const createPayload = await readJsonSafe(createRes);
    if (!createRes.ok || typeof createPayload.id !== "string") {
      throw new SocialPublishError(
        providerErrorMessage("instagram", createRes.status, createPayload),
        createRes.status,
        createRes.status === 401 || createRes.status === 403,
      );
    }
    const pubParams = new URLSearchParams({
      creation_id: createPayload.id,
      access_token: token,
    });
    const pubRes = await fetch(`https://graph.facebook.com/v21.0/${target}/media_publish`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: pubParams.toString(),
      signal: AbortSignal.timeout(PUBLISH_TIMEOUT_MS),
    });
    const pubPayload = await readJsonSafe(pubRes);
    if (!pubRes.ok) {
      throw new SocialPublishError(
        providerErrorMessage("instagram", pubRes.status, pubPayload),
        pubRes.status,
        pubRes.status === 401 || pubRes.status === 403,
      );
    }
    const id = typeof pubPayload.id === "string" ? pubPayload.id : createPayload.id;
    return { externalId: id, externalUrl: null };
  }

  // TikTok requires video URL via Direct Post API
  const videoUrl = req.mediaUrls[0];
  if (!videoUrl) {
    throw new SocialPublishError("TikTok yêu cầu video URL công khai để đăng tự động.", 422, false);
  }
  const response = await fetch("https://open.tiktokapis.com/v2/post/publish/video/init/", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json; charset=UTF-8",
    },
    body: JSON.stringify({
      post_info: { title: truncateCaption(req.caption, 150), privacy_level: "PUBLIC_TO_EVERYONE" },
      source_info: { source: "PULL_FROM_URL", video_url: videoUrl },
    }),
    signal: AbortSignal.timeout(PUBLISH_TIMEOUT_MS),
  });
  const payload = await readJsonSafe(response);
  if (!response.ok) {
    throw new SocialPublishError(
      providerErrorMessage("tiktok", response.status, payload),
      response.status,
      response.status === 401 || response.status === 403,
    );
  }
  const data = payload.data && typeof payload.data === "object" ? (payload.data as Record<string, unknown>) : {};
  const id = typeof data.publish_id === "string" ? data.publish_id : null;
  return { externalId: id, externalUrl: null };
}

let activePublisher: SocialChannelPublisher = defaultChannelPublisher;

export function setSocialChannelPublisher(fn: SocialChannelPublisher | null) {
  activePublisher = fn ?? defaultChannelPublisher;
}

export interface PublisherRunItem {
  post_id: string;
  title: string;
  status: "published" | "failed";
  channels: SocialChannelKey[];
  external_ids: Partial<Record<SocialChannelKey, string | null>>;
  error_message: string | null;
}

export interface PublisherRunReport {
  skipped_reason:
    | "locked"
    | "emergency_paused"
    | "agent_disabled"
    | "outside_window"
    | null;
  checked_at: string;
  processed: number;
  published: number;
  failed: number;
  results: PublisherRunItem[];
}

export interface ParsedPublisherRunInput {
  force_outside_window: boolean;
  limit: number;
}

export function parsePublisherRunInput(raw: unknown): ParsedPublisherRunInput {
  if (raw === undefined || raw === null) {
    return { force_outside_window: true, limit: 10 };
  }
  const row = object(raw, ["force_outside_window", "limit"]);
  const force = Object.hasOwn(row, "force_outside_window")
    ? bool(row.force_outside_window, "force_outside_window")
    : true;
  let limit = 10;
  if (Object.hasOwn(row, "limit")) {
    if (typeof row.limit !== "number" || !Number.isInteger(row.limit) || row.limit < 1 || row.limit > 25) {
      throw new SocialInputError(422, "invalid_limit", "limit must be an integer between 1 and 25", "limit");
    }
    limit = row.limit;
  }
  return { force_outside_window: force, limit };
}

async function withTx<T>(db: RouteDatabase, fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL lock_timeout='5s'");
    await client.query("SET LOCAL statement_timeout='15s'");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

interface DuePostRow {
  id: string;
  title: string;
  channels: SocialChannelKey[];
  caption_shared: string;
  caption_overrides: Record<string, string>;
  media_ids: string[];
  scheduled_date: string;
  scheduled_time: string;
}

interface ChannelCredRow {
  key: SocialChannelKey;
  status: string;
  encrypted_credentials: Buffer | null;
  token_expires_at: Date | string | null;
}

export async function runScheduledSocialPublish(
  db: RouteDatabase,
  options: {
    actor: Account | null;
    forceOutsideWindow?: boolean;
    limit?: number;
    now?: Date;
  },
): Promise<PublisherRunReport> {
  if (options.actor && !isSocialApprover(options.actor)) {
    throw new SocialInputError(
      403,
      "approver_only",
      "Chỉ Chủ nhiệm, Phó Chủ nhiệm hoặc Trưởng ban Media mới được chạy bộ đăng bài thủ công.",
    );
  }

  const now = options.now ?? new Date();
  const todayIso = todayVnIso(now);
  const nowTime = nowVnTime(now);
  const dayCode = vnDayCode(now);
  const limit = Math.max(1, Math.min(25, options.limit ?? 10));
  const actorUserId = options.actor?.id ?? null;
  const actorSource = options.actor ? "user" : "system";

  return withTx(db, async (client) => {
    const lockRes = await client.query<{ locked: boolean }>(
      "SELECT pg_try_advisory_xact_lock(hashtextextended($1, 0)) AS locked",
      [LOCK_KEY],
    );
    if (!lockRes.rows[0]?.locked) {
      return {
        skipped_reason: "locked",
        checked_at: now.toISOString(),
        processed: 0,
        published: 0,
        failed: 0,
        results: [],
      };
    }

    const settings = (await client.query<{ emergency_paused: boolean }>(
      "SELECT emergency_paused FROM social_settings WHERE id = 1",
    )).rows[0];
    if (settings?.emergency_paused) {
      return {
        skipped_reason: "emergency_paused",
        checked_at: now.toISOString(),
        processed: 0,
        published: 0,
        failed: 0,
        results: [],
      };
    }

    const agent = (await client.query<{
      enabled: boolean;
      window_start: string;
      window_end: string;
      active_days: string[];
    }>(
      `SELECT enabled, window_start, window_end, active_days
       FROM social_agents
       WHERE id = 'publisher'`,
    )).rows[0];

    if (agent && !agent.enabled && !options.forceOutsideWindow) {
      return {
        skipped_reason: "agent_disabled",
        checked_at: now.toISOString(),
        processed: 0,
        published: 0,
        failed: 0,
        results: [],
      };
    }

    if (agent && !options.forceOutsideWindow) {
      const nowMin = parseMinutes(nowTime);
      const startMin = parseMinutes(agent.window_start);
      const endMin = parseMinutes(agent.window_end);
      const dayAllowed = agent.active_days.length === 0 || agent.active_days.includes(dayCode);
      if (!dayAllowed || nowMin < startMin || nowMin > endMin) {
        return {
          skipped_reason: "outside_window",
          checked_at: now.toISOString(),
          processed: 0,
          published: 0,
          failed: 0,
          results: [],
        };
      }
    }

    const duePosts = (await client.query<DuePostRow>(
      `SELECT id::text, title, channels, caption_shared, caption_overrides,
              media_ids::text[], scheduled_date::text, scheduled_time
       FROM social_posts
       WHERE status = 'scheduled'
         AND (scheduled_date < $1::date OR (scheduled_date = $1::date AND scheduled_time <= $2))
       ORDER BY scheduled_date ASC, scheduled_time ASC, created_at ASC
       LIMIT $3
       FOR UPDATE SKIP LOCKED`,
      [todayIso, nowTime, limit],
    )).rows;

    if (duePosts.length === 0) {
      return {
        skipped_reason: null,
        checked_at: now.toISOString(),
        processed: 0,
        published: 0,
        failed: 0,
        results: [],
      };
    }

    const channelRows = (await client.query<ChannelCredRow>(
      "SELECT key, status, encrypted_credentials, token_expires_at FROM social_channels",
    )).rows;
    const channelMap = new Map<SocialChannelKey, ChannelCredRow>();
    for (const row of channelRows) {
      channelMap.set(row.key, row);
    }

    const allMediaIds = [...new Set(duePosts.flatMap((p) => p.media_ids ?? []))];
    const mediaUrlMap = new Map<string, string>();
    if (allMediaIds.length > 0) {
      const mediaRows = (await client.query<{ id: string; url: string | null }>(
        "SELECT id::text, url FROM social_media_assets WHERE id = ANY($1::uuid[]) AND url IS NOT NULL",
        [allMediaIds],
      )).rows;
      for (const m of mediaRows) {
        if (m.url) mediaUrlMap.set(m.id, m.url);
      }
    }

    const results: PublisherRunItem[] = [];
    let publishedCount = 0;
    let failedCount = 0;

    for (const post of duePosts) {
      const externalIds: Partial<Record<SocialChannelKey, string | null>> = {};
      const channelErrors: string[] = [];
      const mediaUrls = (post.media_ids ?? [])
        .map((id) => mediaUrlMap.get(id))
        .filter((u): u is string => Boolean(u));

      for (const ch of post.channels) {
        const chRow = channelMap.get(ch);
        if (!chRow || chRow.status !== "connected") {
          channelErrors.push(`${CHANNEL_LABELS[ch]} chưa kết nối hoặc đang bị ngắt.`);
          continue;
        }
        if (!chRow.encrypted_credentials) {
          channelErrors.push(`${CHANNEL_LABELS[ch]} chưa có OAuth token (hãy kết nối lại bằng OAuth).`);
          continue;
        }
        if (chRow.token_expires_at && new Date(chRow.token_expires_at).getTime() <= now.getTime()) {
          channelErrors.push(`Token ${CHANNEL_LABELS[ch]} đã hết hạn, cần kết nối lại.`);
          await client.query(
            "UPDATE social_channels SET status = 'disconnected', updated_at = now() WHERE key = $1",
            [ch],
          );
          chRow.status = "disconnected";
          continue;
        }

        let creds: StoredChannelCredentials;
        try {
          creds = decryptChannelCredentials(ch, Buffer.from(chRow.encrypted_credentials));
        } catch {
          channelErrors.push(`Không thể giải mã token ${CHANNEL_LABELS[ch]}.`);
          continue;
        }

        const caption = (post.caption_overrides?.[ch]?.trim() || post.caption_shared).trim();
        try {
          const outcome = await activePublisher({
            channel: ch,
            postId: post.id,
            title: post.title,
            caption,
            mediaUrls,
            credentials: creds,
          });
          externalIds[ch] = outcome.externalId;
          await client.query(
            "UPDATE social_channels SET last_posted_at = now(), updated_at = now() WHERE key = $1",
            [ch],
          );
        } catch (err) {
          const message = err instanceof Error ? err.message : `Lỗi đăng bài lên ${CHANNEL_LABELS[ch]}`;
          channelErrors.push(message);
          if (err instanceof SocialPublishError && err.authExpired) {
            await client.query(
              "UPDATE social_channels SET status = 'disconnected', updated_at = now() WHERE key = $1",
              [ch],
            );
            chRow.status = "disconnected";
          }
        }
      }

      if (channelErrors.length === 0) {
        publishedCount += 1;
        await client.query(
          `UPDATE social_posts
           SET status = 'published',
               published_at = now(),
               error_message = NULL,
               recovered_message = NULL,
               updated_at = now()
           WHERE id = $1`,
          [post.id],
        );
        const channelList = post.channels.map((c) => CHANNEL_LABELS[c]).join(", ");
        await client.query(
          `INSERT INTO social_post_history (post_id, kind, text)
           VALUES ($1, 'published', $2)`,
          [post.id, `Agent Đăng bài đã xuất bản lên ${channelList}`],
        );
        await client.query(
          `INSERT INTO social_agent_logs (agent_id, status, text)
           VALUES ('publisher', 'ok', $1)`,
          [`Đã đăng "${post.title}" lên ${channelList}`],
        );
        await client.query(
          `INSERT INTO audit_log (actor_source, actor_user_id, action, table_name, record_id, before, after, created_at)
           VALUES ($1, $2, 'social.post.published', 'social_posts', $3, $4::jsonb, $5::jsonb, clock_timestamp())`,
          [
            actorSource,
            actorUserId,
            post.id,
            JSON.stringify({ status: "scheduled" }),
            JSON.stringify({ status: "published", channels: post.channels, external_ids: externalIds }),
          ],
        );
        results.push({
          post_id: post.id,
          title: post.title,
          status: "published",
          channels: post.channels,
          external_ids: externalIds,
          error_message: null,
        });
      } else {
        failedCount += 1;
        const summary = channelErrors.join(" · ").slice(0, 500);
        await client.query(
          `UPDATE social_posts
           SET status = 'failed',
               error_message = $2,
               updated_at = now()
           WHERE id = $1`,
          [post.id, summary],
        );
        await client.query(
          `INSERT INTO social_post_history (post_id, kind, text)
           VALUES ($1, 'error', $2)`,
          [post.id, `Đăng bài thất bại: ${summary}`],
        );
        await client.query(
          `INSERT INTO social_agent_logs (agent_id, status, text)
           VALUES ('publisher', 'error', $1)`,
          [`Lỗi đăng "${post.title}": ${summary}`],
        );
        await client.query(
          `INSERT INTO audit_log (actor_source, actor_user_id, action, table_name, record_id, before, after, created_at)
           VALUES ($1, $2, 'social.post.publish_failed', 'social_posts', $3, $4::jsonb, $5::jsonb, clock_timestamp())`,
          [
            actorSource,
            actorUserId,
            post.id,
            JSON.stringify({ status: "scheduled" }),
            JSON.stringify({ status: "failed", error_message: summary }),
          ],
        );
        results.push({
          post_id: post.id,
          title: post.title,
          status: "failed",
          channels: post.channels,
          external_ids: externalIds,
          error_message: summary,
        });
      }
    }

    return {
      skipped_reason: null,
      checked_at: now.toISOString(),
      processed: duePosts.length,
      published: publishedCount,
      failed: failedCount,
      results,
    };
  });
}
