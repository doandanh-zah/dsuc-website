import type { QueryResultRow } from "pg";
import type { RouteDatabase } from "../../routes/types.ts";
import {
  formatDateOnly,
  formatShortStamp,
  todayVnIso,
  todayVnLabel,
  toPersonRef,
  type SocialPersonRef,
} from "./permissions.ts";
import type { SocialAgentId, SocialChannelKey } from "./validation.ts";

interface Queryable {
  query<Row extends QueryResultRow = QueryResultRow>(sql: string, values?: unknown[]): Promise<{ rows: Row[] }>;
}

interface UserRow {
  id: string;
  display_name: string | null;
  handle: string | null;
  email: string | null;
  role: string;
  position: string | null;
  department: string | null;
}

function personFromJoin(row: {
  user_id: string;
  display_name: string | null;
  handle: string | null;
  email: string | null;
  role: string;
  position: string | null;
  department: string | null;
}): SocialPersonRef {
  return toPersonRef({
    id: row.user_id,
    display_name: row.display_name,
    handle: row.handle,
    email: row.email,
    role: row.role,
    position: row.position,
    department: row.department,
  });
}

function formatIsoDate(value: Date | string): string {
  if (typeof value === "string") return value.slice(0, 10);
  return value.toISOString().slice(0, 10);
}

export async function loadPlan(db: Queryable, planId: string) {
  const planRows = (await db.query<{
    id: string; title: string; goal: string; start_date: Date | string; end_date: Date | string;
    channels: SocialChannelKey[]; event_url: string | null; status: string;
    created_at: Date | string; submitted_at: Date | string | null;
    review_feedback: Record<string, unknown> | null; approved_by: Record<string, unknown> | null;
    owner_user_id: string; display_name: string | null; handle: string | null; email: string | null;
    role: string; position: string | null; department: string | null;
  }>(
    `SELECT p.id::text, p.title, p.goal, p.start_date::text, p.end_date::text, p.channels, p.event_url,
            p.status, p.created_at, p.submitted_at, p.review_feedback, p.approved_by,
            p.owner_user_id::text, u.display_name, u.handle, u.email, u.role, u.position, u.department
     FROM social_plans p
     JOIN users u ON u.id = p.owner_user_id
     WHERE p.id = $1`,
    [planId],
  )).rows;
  const row = planRows[0];
  if (!row) return null;

  const events = (await db.query<{
    id: string; kind: string; actor_name: string; actor_role: string | null;
    summary: string; note: string | null; created_at: Date | string;
  }>(
    `SELECT id::text, kind, actor_name, actor_role, summary, note, created_at
     FROM social_plan_events
     WHERE plan_id = $1
     ORDER BY created_at DESC`,
    [planId],
  )).rows;

  const owner = personFromJoin({
    user_id: row.owner_user_id,
    display_name: row.display_name,
    handle: row.handle,
    email: row.email,
    role: row.role,
    position: row.position,
    department: row.department,
  });

  return {
    id: row.id,
    title: row.title,
    goal: row.goal,
    start_date: formatIsoDate(row.start_date),
    end_date: formatIsoDate(row.end_date),
    channels: row.channels,
    owner,
    members: [owner],
    event_url: row.event_url,
    status: row.status,
    created_at: formatDateOnly(row.created_at),
    submitted_at: row.submitted_at ? `Gửi ${formatShortStamp(row.submitted_at)}` : null,
    review_feedback: row.review_feedback,
    approved_by: row.approved_by,
    events: events.map((ev) => ({
      id: ev.id,
      kind: ev.kind,
      actor_name: ev.actor_name,
      ...(ev.actor_role ? { actor_role: ev.actor_role } : {}),
      summary: ev.summary,
      at: formatShortStamp(ev.created_at),
      ...(ev.note !== null ? { note: ev.note } : {}),
    })),
  };
}

export async function loadPost(db: Queryable, postId: string) {
  const rows = (await db.query<{
    id: string; title: string; plan_id: string | null; plan_title: string | null;
    channels: SocialChannelKey[]; primary_channel: SocialChannelKey; status: string;
    scheduled_date: Date | string; scheduled_time: string; auto_schedule: boolean;
    caption_shared: string; caption_overrides: Record<string, string>;
    media_ids: string[]; author_user_id: string; media_by: string | null;
    approved_by: Record<string, unknown> | null; submitted_at: Date | string | null;
    error_message: string | null; recovered_message: string | null; review_note: string | null;
    agent_checks: Array<{ id: string; status: string; text: string }>;
    display_name: string | null; handle: string | null; email: string | null;
    role: string; position: string | null; department: string | null;
  }>(
    `SELECT po.id::text, po.title, po.plan_id::text, pl.title AS plan_title,
            po.channels, po.primary_channel, po.status, po.scheduled_date::text, po.scheduled_time,
            po.auto_schedule, po.caption_shared, po.caption_overrides, po.media_ids::text[],
            po.author_user_id::text, po.media_by, po.approved_by, po.submitted_at,
            po.error_message, po.recovered_message, po.review_note, po.agent_checks,
            u.display_name, u.handle, u.email, u.role, u.position, u.department
     FROM social_posts po
     LEFT JOIN social_plans pl ON pl.id = po.plan_id
     JOIN users u ON u.id = po.author_user_id
     WHERE po.id = $1`,
    [postId],
  )).rows;
  const row = rows[0];
  if (!row) return null;

  const history = (await db.query<{
    id: string; kind: string; text: string; created_at: Date | string;
  }>(
    `SELECT id::text, kind, text, created_at
     FROM social_post_history
     WHERE post_id = $1
     ORDER BY created_at DESC`,
    [postId],
  )).rows;

  const mediaIds = row.media_ids ?? [];
  const media = mediaIds.length === 0 ? [] : (await db.query<{
    id: string; name: string; kind: "image" | "video"; dimensions: string | null;
    duration: string | null; size_label: string; url: string | null;
    uploaded_by_name: string; created_at: Date | string; usage_status: string;
    usage_count: number;
  }>(
    `SELECT m.id::text, m.name, m.kind, m.dimensions, m.duration, m.size_label, m.url,
            m.uploaded_by_name, m.created_at, m.usage_status,
            (SELECT count(*)::int FROM social_posts sp WHERE m.id = ANY(sp.media_ids)) AS usage_count
     FROM social_media_assets m
     WHERE m.id = ANY($1::uuid[])`,
    [mediaIds],
  )).rows.map((m) => ({
    id: m.id,
    name: m.name,
    kind: m.kind,
    ...(m.dimensions ? { dimensions: m.dimensions } : {}),
    ...(m.duration ? { duration: m.duration } : {}),
    size_label: m.size_label,
    url: m.url,
    uploaded_by: m.uploaded_by_name,
    uploaded_at: formatShortStamp(m.created_at),
    usage_count: m.usage_count,
    usage_status: m.usage_count > 0 ? "used" : m.usage_status,
  }));

  return {
    id: row.id,
    title: row.title,
    plan_id: row.plan_id,
    plan_title: row.plan_title,
    channels: row.channels,
    primary_channel: row.primary_channel,
    status: row.status,
    scheduled_date: formatIsoDate(row.scheduled_date),
    scheduled_time: row.scheduled_time,
    auto_schedule: row.auto_schedule,
    caption_shared: row.caption_shared,
    caption_overrides: row.caption_overrides ?? {},
    media,
    author: personFromJoin({
      user_id: row.author_user_id,
      display_name: row.display_name,
      handle: row.handle,
      email: row.email,
      role: row.role,
      position: row.position,
      department: row.department,
    }),
    media_by: row.media_by,
    approved_by: row.approved_by,
    submitted_at: row.submitted_at ? `Gửi ${formatShortStamp(row.submitted_at)}` : null,
    error_message: row.error_message,
    recovered_message: row.recovered_message,
    review_note: row.review_note,
    agent_checks: Array.isArray(row.agent_checks) ? row.agent_checks : [],
    history: history.map((h) => ({
      id: h.id,
      kind: h.kind,
      text: h.text,
      at: formatShortStamp(h.created_at),
    })),
  };
}

export async function loadAgent(db: Queryable, agentId: SocialAgentId) {
  const row = (await db.query<{
    id: SocialAgentId; name: string; description: string; summary_line: string;
    enabled: boolean; channels: SocialChannelKey[]; llm_model: string; tone: string;
    language: string; rules: string; window_start: string; window_end: string;
    active_days: string[]; require_approval: boolean; auto_retry: boolean;
    notify_on_error: boolean; auto_shorten_caption: boolean;
    updated_by_name: string; updated_at: Date | string;
  }>(
    `SELECT id, name, description, summary_line, enabled, channels, llm_model, tone,
            language, rules, window_start, window_end, active_days, require_approval,
            auto_retry, notify_on_error, auto_shorten_caption, updated_by_name, updated_at
     FROM social_agents
     WHERE id = $1`,
    [agentId],
  )).rows[0];
  if (!row) return null;

  const logs = (await db.query<{
    id: string; status: string; text: string; created_at: Date | string;
  }>(
    `SELECT id::text, status, text, created_at
     FROM social_agent_logs
     WHERE agent_id = $1
     ORDER BY created_at DESC
     LIMIT 30`,
    [agentId],
  )).rows;

  return {
    id: row.id,
    name: row.name,
    description: row.description,
    summary_line: row.summary_line,
    status: row.enabled ? "running" : "paused",
    enabled: row.enabled,
    updated_by: row.updated_by_name,
    updated_at: formatDateOnly(row.updated_at),
    channels: row.channels,
    llm_model: row.llm_model,
    tone: row.tone,
    language: row.language,
    rules: row.rules,
    window_start: row.window_start,
    window_end: row.window_end,
    active_days: row.active_days,
    require_approval: row.require_approval,
    auto_retry: row.auto_retry,
    notify_on_error: row.notify_on_error,
    auto_shorten_caption: row.auto_shorten_caption,
    logs: logs.map((l) => ({
      id: l.id,
      at: formatShortStamp(l.created_at),
      text: l.text,
      status: l.status,
    })),
  };
}

export async function loadSocialWorkspace(db: RouteDatabase | Queryable) {
  const now = new Date();
  const referenceDate = todayVnIso(now);
  const referenceLabel = todayVnLabel(now);
  const currentMonthPrefix = referenceDate.slice(0, 7);

  const [
    settingsRes,
    plansRes,
    planEventsRes,
    mediaRes,
    postsRes,
    postHistoryRes,
    submissionsRes,
    agentsRes,
    agentLogsRes,
    channelsRes,
    approvalsRes,
  ] = await Promise.all([
    db.query<{ emergency_paused: boolean; emergency_pause_reason: string | null }>(
      "SELECT emergency_paused, emergency_pause_reason FROM social_settings WHERE id = 1",
    ),
    db.query<{
      id: string; title: string; goal: string; start_date: string; end_date: string;
      channels: SocialChannelKey[]; event_url: string | null; status: string;
      created_at: Date | string; submitted_at: Date | string | null;
      review_feedback: Record<string, unknown> | null; approved_by: Record<string, unknown> | null;
      owner_user_id: string; display_name: string | null; handle: string | null; email: string | null;
      role: string; position: string | null; department: string | null;
    }>(
      `SELECT p.id::text, p.title, p.goal, p.start_date::text, p.end_date::text, p.channels, p.event_url,
              p.status, p.created_at, p.submitted_at, p.review_feedback, p.approved_by,
              p.owner_user_id::text, u.display_name, u.handle, u.email, u.role, u.position, u.department
       FROM social_plans p
       JOIN users u ON u.id = p.owner_user_id
       ORDER BY p.created_at DESC`,
    ),
    db.query<{
      id: string; plan_id: string; kind: string; actor_name: string; actor_role: string | null;
      summary: string; note: string | null; created_at: Date | string;
    }>(
      `SELECT id::text, plan_id::text, kind, actor_name, actor_role, summary, note, created_at
       FROM social_plan_events
       ORDER BY created_at DESC`,
    ),
    db.query<{
      id: string; name: string; kind: "image" | "video"; dimensions: string | null;
      duration: string | null; size_label: string; url: string | null;
      uploaded_by_name: string; created_at: Date | string; usage_status: string;
    }>(
      `SELECT id::text, name, kind, dimensions, duration, size_label, url,
              uploaded_by_name, created_at, usage_status
       FROM social_media_assets
       ORDER BY created_at DESC`,
    ),
    db.query<{
      id: string; title: string; plan_id: string | null; plan_title: string | null;
      channels: SocialChannelKey[]; primary_channel: SocialChannelKey; status: string;
      scheduled_date: string; scheduled_time: string; auto_schedule: boolean;
      caption_shared: string; caption_overrides: Record<string, string>;
      media_ids: string[]; author_user_id: string; media_by: string | null;
      approved_by: Record<string, unknown> | null; submitted_at: Date | string | null;
      error_message: string | null; recovered_message: string | null; review_note: string | null;
      agent_checks: Array<{ id: string; status: string; text: string }>;
      display_name: string | null; handle: string | null; email: string | null;
      role: string; position: string | null; department: string | null;
    }>(
      `SELECT po.id::text, po.title, po.plan_id::text, pl.title AS plan_title,
              po.channels, po.primary_channel, po.status, po.scheduled_date::text, po.scheduled_time,
              po.auto_schedule, po.caption_shared, po.caption_overrides, po.media_ids::text[],
              po.author_user_id::text, po.media_by, po.approved_by, po.submitted_at,
              po.error_message, po.recovered_message, po.review_note, po.agent_checks,
              u.display_name, u.handle, u.email, u.role, u.position, u.department
       FROM social_posts po
       LEFT JOIN social_plans pl ON pl.id = po.plan_id
       JOIN users u ON u.id = po.author_user_id
       ORDER BY po.scheduled_date DESC, po.scheduled_time DESC, po.created_at DESC`,
    ),
    db.query<{
      id: string; post_id: string; kind: string; text: string; created_at: Date | string;
    }>(
      `SELECT id::text, post_id::text, kind, text, created_at
       FROM social_post_history
       ORDER BY created_at DESC`,
    ),
    db.query<{
      id: string; title: string; summary: string; plan_id: string; plan_title: string;
      post_id: string | null; post_title: string | null; media_kind: string;
      brief: string; needed_before: string; status: string; feedback: string | null;
      used_in_note: string | null; created_at: Date | string;
      submitted_by_user_id: string; display_name: string | null; handle: string | null;
      email: string | null; role: string; position: string | null; department: string | null;
    }>(
      `SELECT s.id::text, s.title, s.summary, s.plan_id::text, pl.title AS plan_title,
              s.post_id::text, po.title AS post_title, s.media_kind, s.brief,
              s.needed_before, s.status, s.feedback, s.used_in_note, s.created_at,
              s.submitted_by_user_id::text, u.display_name, u.handle, u.email, u.role, u.position, u.department
       FROM social_submissions s
       JOIN social_plans pl ON pl.id = s.plan_id
       LEFT JOIN social_posts po ON po.id = s.post_id
       JOIN users u ON u.id = s.submitted_by_user_id
       ORDER BY s.created_at DESC`,
    ),
    db.query<{
      id: SocialAgentId; name: string; description: string; summary_line: string;
      enabled: boolean; channels: SocialChannelKey[]; llm_model: string; tone: string;
      language: string; rules: string; window_start: string; window_end: string;
      active_days: string[]; require_approval: boolean; auto_retry: boolean;
      notify_on_error: boolean; auto_shorten_caption: boolean;
      updated_by_name: string; updated_at: Date | string;
    }>(
      `SELECT id, name, description, summary_line, enabled, channels, llm_model, tone,
              language, rules, window_start, window_end, active_days, require_approval,
              auto_retry, notify_on_error, auto_shorten_caption, updated_by_name, updated_at
       FROM social_agents
       ORDER BY CASE id WHEN 'scheduler' THEN 1 WHEN 'publisher' THEN 2 ELSE 3 END`,
    ),
    db.query<{
      id: string; agent_id: string; status: string; text: string; created_at: Date | string;
    }>(
      `SELECT id::text, agent_id, status, text, created_at
       FROM social_agent_logs
       ORDER BY created_at DESC`,
    ),
    db.query<{
      key: SocialChannelKey; name: string; account_name: string | null;
      account_subtitle: string; status: string; token_label: string;
      token_tone: string; last_posted_at: Date | string | null; revoked_at: Date | string | null;
    }>(
      `SELECT key, name, account_name, account_subtitle, status, token_label,
              token_tone, last_posted_at, revoked_at
       FROM social_channels
       ORDER BY CASE key
         WHEN 'facebook' THEN 1
         WHEN 'x' THEN 2
         WHEN 'instagram' THEN 3
         WHEN 'tiktok' THEN 4
         WHEN 'linkedin' THEN 5
         ELSE 6
       END`,
    ),
    db.query<{
      id: string; kind: string; target_id: string; title: string;
      approved_by_name: string; approved_by_role: string; created_at: Date | string;
    }>(
      `SELECT id::text, kind, target_id::text, title, approved_by_name, approved_by_role, created_at
       FROM social_approval_history
       ORDER BY created_at DESC
       LIMIT 50`,
    ),
  ]);

  // Compute media usage counts from posts
  const mediaUsage = new Map<string, number>();
  for (const post of postsRes.rows) {
    for (const mid of post.media_ids ?? []) {
      mediaUsage.set(mid, (mediaUsage.get(mid) ?? 0) + 1);
    }
  }

  const mediaById = new Map<string, {
    id: string; name: string; kind: "image" | "video"; dimensions?: string; duration?: string;
    size_label: string; url: string | null; uploaded_by: string; uploaded_at: string;
    usage_count: number; usage_status: string;
  }>();
  const media = mediaRes.rows.map((m) => {
    const count = mediaUsage.get(m.id) ?? 0;
    const item = {
      id: m.id,
      name: m.name,
      kind: m.kind,
      ...(m.dimensions ? { dimensions: m.dimensions } : {}),
      ...(m.duration ? { duration: m.duration } : {}),
      size_label: m.size_label,
      url: m.url,
      uploaded_by: m.uploaded_by_name,
      uploaded_at: formatShortStamp(m.created_at),
      usage_count: count,
      usage_status: count > 0 ? "used" : m.usage_status,
    };
    mediaById.set(m.id, item);
    return item;
  });

  const eventsByPlan = new Map<string, Array<{
    id: string; kind: string; actor_name: string; actor_role?: string;
    summary: string; at: string; note?: string | null;
  }>>();
  for (const ev of planEventsRes.rows) {
    const list = eventsByPlan.get(ev.plan_id) ?? [];
    list.push({
      id: ev.id,
      kind: ev.kind,
      actor_name: ev.actor_name,
      ...(ev.actor_role ? { actor_role: ev.actor_role } : {}),
      summary: ev.summary,
      at: formatShortStamp(ev.created_at),
      ...(ev.note !== null ? { note: ev.note } : {}),
    });
    eventsByPlan.set(ev.plan_id, list);
  }

  const plans = plansRes.rows.map((row) => {
    const owner = personFromJoin({
      user_id: row.owner_user_id,
      display_name: row.display_name,
      handle: row.handle,
      email: row.email,
      role: row.role,
      position: row.position,
      department: row.department,
    });
    return {
      id: row.id,
      title: row.title,
      goal: row.goal,
      start_date: formatIsoDate(row.start_date),
      end_date: formatIsoDate(row.end_date),
      channels: row.channels,
      owner,
      members: [owner],
      event_url: row.event_url,
      status: row.status,
      created_at: formatDateOnly(row.created_at),
      submitted_at: row.submitted_at ? `Gửi ${formatShortStamp(row.submitted_at)}` : null,
      review_feedback: row.review_feedback,
      approved_by: row.approved_by,
      events: eventsByPlan.get(row.id) ?? [],
    };
  });

  const historyByPost = new Map<string, Array<{ id: string; kind: string; text: string; at: string }>>();
  for (const h of postHistoryRes.rows) {
    const list = historyByPost.get(h.post_id) ?? [];
    list.push({ id: h.id, kind: h.kind, text: h.text, at: formatShortStamp(h.created_at) });
    historyByPost.set(h.post_id, list);
  }

  const posts = postsRes.rows.map((row) => ({
    id: row.id,
    title: row.title,
    plan_id: row.plan_id,
    plan_title: row.plan_title,
    channels: row.channels,
    primary_channel: row.primary_channel,
    status: row.status,
    scheduled_date: formatIsoDate(row.scheduled_date),
    scheduled_time: row.scheduled_time,
    auto_schedule: row.auto_schedule,
    caption_shared: row.caption_shared,
    caption_overrides: row.caption_overrides ?? {},
    media: (row.media_ids ?? []).map((id) => mediaById.get(id)).filter((x): x is NonNullable<typeof x> => Boolean(x)),
    author: personFromJoin({
      user_id: row.author_user_id,
      display_name: row.display_name,
      handle: row.handle,
      email: row.email,
      role: row.role,
      position: row.position,
      department: row.department,
    }),
    media_by: row.media_by,
    approved_by: row.approved_by,
    submitted_at: row.submitted_at ? `Gửi ${formatShortStamp(row.submitted_at)}` : null,
    error_message: row.error_message,
    recovered_message: row.recovered_message,
    review_note: row.review_note,
    agent_checks: Array.isArray(row.agent_checks) ? row.agent_checks : [],
    history: historyByPost.get(row.id) ?? [],
  }));

  const submissions = submissionsRes.rows.map((s) => ({
    id: s.id,
    title: s.title,
    summary: s.summary,
    plan_id: s.plan_id,
    plan_title: s.plan_title,
    post_id: s.post_id,
    post_title: s.post_title,
    media_kind: s.media_kind,
    brief: s.brief,
    needed_before: s.needed_before,
    submitted_by: personFromJoin({
      user_id: s.submitted_by_user_id,
      display_name: s.display_name,
      handle: s.handle,
      email: s.email,
      role: s.role,
      position: s.position,
      department: s.department,
    }),
    submitted_at: formatShortStamp(s.created_at),
    status: s.status,
    feedback: s.feedback,
    used_in_note: s.used_in_note,
  }));

  const logsByAgent = new Map<string, Array<{ id: string; at: string; text: string; status: string }>>();
  for (const log of agentLogsRes.rows) {
    const list = logsByAgent.get(log.agent_id) ?? [];
    if (list.length < 30) {
      list.push({ id: log.id, at: formatShortStamp(log.created_at), text: log.text, status: log.status });
      logsByAgent.set(log.agent_id, list);
    }
  }

  const agents = agentsRes.rows.map((a) => ({
    id: a.id,
    name: a.name,
    description: a.description,
    summary_line: a.summary_line,
    status: a.enabled ? "running" : "paused",
    enabled: a.enabled,
    updated_by: a.updated_by_name,
    updated_at: formatDateOnly(a.updated_at),
    channels: a.channels,
    llm_model: a.llm_model,
    tone: a.tone,
    language: a.language,
    rules: a.rules,
    window_start: a.window_start,
    window_end: a.window_end,
    active_days: a.active_days,
    require_approval: a.require_approval,
    auto_retry: a.auto_retry,
    notify_on_error: a.notify_on_error,
    auto_shorten_caption: a.auto_shorten_caption,
    logs: logsByAgent.get(a.id) ?? [],
  }));

  const failedByChannel = new Map<SocialChannelKey, string>();
  for (const p of posts) {
    if (p.status === "failed") {
      for (const ch of p.channels) {
        if (!failedByChannel.has(ch)) failedByChannel.set(ch, p.title);
      }
    }
  }

  const channels = channelsRes.rows.map((c) => ({
    key: c.key,
    name: c.name,
    account_name: c.account_name,
    account_subtitle: c.account_subtitle,
    status: c.status,
    token_label: c.token_label,
    token_tone: c.token_tone,
    last_posted_at: c.last_posted_at ? formatShortStamp(c.last_posted_at) : null,
    pending_error_post_title: failedByChannel.get(c.key) ?? null,
    revoked_date: c.revoked_at ? formatShortStamp(c.revoked_at).slice(0, 5) : null,
  }));

  const approval_history = approvalsRes.rows.map((a) => ({
    id: a.id,
    kind: a.kind,
    target_id: a.target_id,
    title: a.title,
    approved_by_name: a.approved_by_name,
    approved_by_role: a.approved_by_role,
    approved_at: formatShortStamp(a.created_at),
  }));

  // Compute next_publish_label and published_month_count
  const publishedMonthCount = posts.filter(
    (p) => p.status === "published" && p.scheduled_date.startsWith(currentMonthPrefix),
  ).length;

  const nextScheduled = posts
    .filter((p) => p.status === "scheduled" && p.scheduled_date >= referenceDate)
    .sort((a, b) => `${a.scheduled_date} ${a.scheduled_time}`.localeCompare(`${b.scheduled_date} ${b.scheduled_time}`))[0];

  const nextPublishLabel = nextScheduled
    ? nextScheduled.scheduled_date === referenceDate
      ? `${nextScheduled.scheduled_time} hôm nay`
      : `${nextScheduled.scheduled_time} · ${nextScheduled.scheduled_date.slice(8, 10)}/${nextScheduled.scheduled_date.slice(5, 7)}`
    : "Chưa có bài lên lịch";

  const settings = settingsRes.rows[0] ?? { emergency_paused: false, emergency_pause_reason: null };

  return {
    reference_date: referenceDate,
    reference_label: referenceLabel,
    next_publish_label: nextPublishLabel,
    emergency_paused: settings.emergency_paused,
    emergency_pause_reason: settings.emergency_pause_reason,
    published_month_count: publishedMonthCount,
    plans,
    posts,
    submissions,
    media,
    agents,
    channels,
    approval_history,
  };
}
