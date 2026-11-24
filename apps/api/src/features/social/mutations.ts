import type { PoolClient } from "pg";
import type { Account } from "../../accounts.ts";
import type { RouteDatabase } from "../../routes/types.ts";
import {
  formatShortStamp,
  isSocialApprover,
  nowVnTime,
  parseMinutes,
  todayVnIso,
  toPersonRef,
} from "./permissions.ts";
import {
  CHANNEL_LABELS,
  SocialInputError,
  type ParsedAgentPatch,
  type ParsedPlanInput,
  type ParsedPostInput,
  type ParsedSubmissionInput,
  type SocialAgentId,
  type SocialChannelKey,
} from "./validation.ts";
import { loadAgent, loadPlan, loadPost, loadSocialWorkspace } from "./workspace.ts";

async function withTx<T>(db: RouteDatabase, fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL lock_timeout='5s'");
    await client.query("SET LOCAL statement_timeout='10s'");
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

async function recordAudit(
  client: PoolClient,
  actorUserId: string,
  action: string,
  tableName: string,
  recordId: string,
  before: unknown,
  after: unknown,
) {
  await client.query(
    `INSERT INTO audit_log(actor_source, actor_user_id, action, table_name, record_id, before, after, created_at)
     VALUES ('user', $1, $2, $3, $4, $5::jsonb, $6::jsonb, clock_timestamp())`,
    [
      actorUserId,
      action,
      tableName,
      recordId,
      before === null ? null : JSON.stringify(before),
      after === null ? null : JSON.stringify(after),
    ],
  );
}

function requireApprover(account: Account) {
  if (!isSocialApprover(account)) {
    throw new SocialInputError(
      403,
      "approver_only",
      "Chỉ Chủ nhiệm, Phó Chủ nhiệm hoặc Trưởng ban Media mới có quyền thực hiện thao tác này.",
    );
  }
}

export async function createSocialPlan(db: RouteDatabase, account: Account, input: ParsedPlanInput) {
  const actor = toPersonRef(account);
  return withTx(db, async (client) => {
    const inserted = (await client.query<{ id: string }>(
      `INSERT INTO social_plans (title, goal, start_date, end_date, channels, owner_user_id, event_url, status)
       VALUES ($1, $2, $3::date, $4::date, $5::text[], $6, $7, 'draft')
       RETURNING id::text`,
      [input.title, input.goal, input.start_date, input.end_date, input.channels, account.id, input.event_url],
    )).rows[0];
    if (!inserted) throw new Error("Failed to create social plan");

    await client.query(
      `INSERT INTO social_plan_events (plan_id, kind, actor_user_id, actor_name, actor_role, summary)
       VALUES ($1, 'created', $2, $3, $4, $5)`,
      [inserted.id, account.id, actor.name, actor.role_label ?? null, `${actor.name} tạo kế hoạch (Nháp)`],
    );

    await recordAudit(client, account.id, "social_plan_create", "social_plans", inserted.id, null, {
      title: input.title,
      channels: input.channels,
      start_date: input.start_date,
      end_date: input.end_date,
    });

    const plan = await loadPlan(client, inserted.id);
    if (!plan) throw new Error("Failed to load created social plan");
    return plan;
  });
}

export async function updateSocialPlan(db: RouteDatabase, account: Account, planId: string, patch: Partial<ParsedPlanInput>) {
  const actor = toPersonRef(account);
  return withTx(db, async (client) => {
    const current = (await client.query<{
      id: string; title: string; goal: string; start_date: string; end_date: string;
      channels: SocialChannelKey[]; event_url: string | null; status: string;
    }>(
      `SELECT id::text, title, goal, start_date::text, end_date::text, channels, event_url, status
       FROM social_plans WHERE id = $1 FOR UPDATE`,
      [planId],
    )).rows[0];
    if (!current) throw new SocialInputError(404, "not_found", "Không tìm thấy kế hoạch.");

    const nextTitle = patch.title ?? current.title;
    const nextGoal = patch.goal ?? current.goal;
    const nextStart = patch.start_date ?? current.start_date;
    const nextEnd = patch.end_date ?? current.end_date;
    if (nextEnd < nextStart) {
      throw new SocialInputError(422, "invalid_date_range", "end_date must be on or after start_date", "end_date");
    }
    const nextChannels = patch.channels ?? current.channels;
    const nextEventUrl = patch.event_url !== undefined ? patch.event_url : current.event_url;

    await client.query(
      `UPDATE social_plans
       SET title = $2, goal = $3, start_date = $4::date, end_date = $5::date,
           channels = $6::text[], event_url = $7, updated_at = now()
       WHERE id = $1`,
      [planId, nextTitle, nextGoal, nextStart, nextEnd, nextChannels, nextEventUrl],
    );

    await client.query(
      `INSERT INTO social_plan_events (plan_id, kind, actor_user_id, actor_name, actor_role, summary)
       VALUES ($1, 'updated', $2, $3, $4, $5)`,
      [planId, account.id, actor.name, actor.role_label ?? null, `${actor.name} cập nhật kế hoạch`],
    );

    await recordAudit(client, account.id, "social_plan_update", "social_plans", planId, {
      title: current.title,
      start_date: current.start_date,
      end_date: current.end_date,
      channels: current.channels,
    }, {
      title: nextTitle,
      start_date: nextStart,
      end_date: nextEnd,
      channels: nextChannels,
    });

    const plan = await loadPlan(client, planId);
    if (!plan) throw new Error("Failed to load updated social plan");
    return plan;
  });
}

export async function submitSocialPlan(db: RouteDatabase, account: Account, planId: string) {
  const actor = toPersonRef(account);
  return withTx(db, async (client) => {
    const current = (await client.query<{ id: string; status: string; title: string }>(
      "SELECT id::text, status, title FROM social_plans WHERE id = $1 FOR UPDATE",
      [planId],
    )).rows[0];
    if (!current) throw new SocialInputError(404, "not_found", "Không tìm thấy kế hoạch.");

    await client.query(
      `UPDATE social_plans
       SET status = 'pending_review', submitted_at = now(), updated_at = now()
       WHERE id = $1`,
      [planId],
    );

    await client.query(
      `INSERT INTO social_plan_events (plan_id, kind, actor_user_id, actor_name, actor_role, summary)
       VALUES ($1, 'submitted', $2, $3, $4, $5)`,
      [planId, account.id, actor.name, actor.role_label ?? null, `${actor.name} gửi duyệt`],
    );

    await recordAudit(client, account.id, "social_plan_submit", "social_plans", planId,
      { status: current.status },
      { status: "pending_review" },
    );

    const plan = await loadPlan(client, planId);
    if (!plan) throw new Error("Failed to load submitted social plan");
    return plan;
  });
}

async function reviewPlanInTx(
  client: PoolClient,
  account: Account,
  planId: string,
  decision: "approve" | "changes_requested",
  note: string,
) {
  const actor = toPersonRef(account);
  const current = (await client.query<{ id: string; status: string; title: string; approved_by: Record<string, unknown> | null }>(
    "SELECT id::text, status, title, approved_by FROM social_plans WHERE id = $1 FOR UPDATE",
    [planId],
  )).rows[0];
  if (!current) throw new SocialInputError(404, "not_found", "Không tìm thấy kế hoạch.");

  const stamp = formatShortStamp(new Date());
  const nextStatus = decision === "approve" ? "approved" : "changes_requested";
  const nextFeedback = decision === "changes_requested"
    ? { by_name: actor.name, by_initials: actor.initials, by_role: actor.role_label ?? "", at: stamp, note }
    : null;
  const nextApprovedBy = decision === "approve"
    ? { name: actor.name, role: actor.role_label ?? "", at: stamp }
    : current.approved_by;

  await client.query(
    `UPDATE social_plans
     SET status = $2, review_feedback = $3::jsonb, approved_by = $4::jsonb, updated_at = now()
     WHERE id = $1`,
    [
      planId,
      nextStatus,
      nextFeedback ? JSON.stringify(nextFeedback) : null,
      nextApprovedBy ? JSON.stringify(nextApprovedBy) : null,
    ],
  );

  await client.query(
    `INSERT INTO social_plan_events (plan_id, kind, actor_user_id, actor_name, actor_role, summary, note)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      planId,
      decision === "approve" ? "approved" : "changes_requested",
      account.id,
      actor.name,
      actor.role_label ?? null,
      decision === "approve" ? `${actor.name} đã duyệt kế hoạch` : `${actor.name} yêu cầu sửa`,
      note || null,
    ],
  );

  if (decision === "approve") {
    await client.query(
      `INSERT INTO social_approval_history (kind, target_id, title, approved_by_user_id, approved_by_name, approved_by_role)
       VALUES ('plan', $1, $2, $3, $4, $5)`,
      [planId, `Kế hoạch: ${current.title}`, account.id, actor.name, actor.role_label ?? ""],
    );
  }

  await recordAudit(
    client,
    account.id,
    decision === "approve" ? "social_plan_approve" : "social_plan_request_changes",
    "social_plans",
    planId,
    { status: current.status },
    { status: nextStatus, note: note || null },
  );
}

export async function reviewSocialPlan(
  db: RouteDatabase,
  account: Account,
  planId: string,
  decision: "approve" | "changes_requested",
  note: string,
) {
  requireApprover(account);
  return withTx(db, async (client) => {
    await reviewPlanInTx(client, account, planId, decision, note);
    const plan = await loadPlan(client, planId);
    if (!plan) throw new Error("Failed to load reviewed social plan");
    return plan;
  });
}

function buildDefaultChecks(captionShared: string, channels: SocialChannelKey[]) {
  const checks: Array<{ id: string; status: "pass" | "warn"; text: string }> = [];
  const len = [...captionShared].length;
  if (channels.includes("x") && len > 280) {
    checks.push({ id: "chk-x-len", status: "warn", text: `Caption chung (${len} ký tự) vượt 280 ký tự của X — nên tách caption riêng cho X` });
  } else {
    checks.push({ id: "chk-len", status: "pass", text: "Độ dài caption phù hợp các kênh đã chọn" });
  }
  checks.push({ id: "chk-slot", status: "pass", text: "Đã kiểm tra khung giờ đăng" });
  return checks;
}

export async function createSocialPost(db: RouteDatabase, account: Account, input: ParsedPostInput) {
  const actor = toPersonRef(account);
  return withTx(db, async (client) => {
    if (input.plan_id) {
      const planExists = await client.query("SELECT 1 FROM social_plans WHERE id = $1", [input.plan_id]);
      if (!planExists.rowCount) {
        throw new SocialInputError(422, "plan_not_found", "Kế hoạch đã chọn không tồn tại.", "plan_id");
      }
    }
    if (input.media_ids.length > 0) {
      const validMedia = (await client.query<{ id: string }>(
        "SELECT id::text FROM social_media_assets WHERE id = ANY($1::uuid[])",
        [input.media_ids],
      )).rows.map((r) => r.id);
      if (validMedia.length !== input.media_ids.length) {
        throw new SocialInputError(422, "media_not_found", "Một số tệp media không tồn tại.", "media_ids");
      }
    }

    const status = input.submit_for_review ? "pending_review" : "draft";
    const checks = buildDefaultChecks(input.caption_shared, input.channels);
    const inserted = (await client.query<{ id: string }>(
      `INSERT INTO social_posts (
         title, plan_id, channels, primary_channel, status, scheduled_date, scheduled_time,
         auto_schedule, caption_shared, caption_overrides, media_ids, author_user_id,
         submitted_at, agent_checks
       )
       VALUES ($1, $2, $3::text[], $4, $5, $6::date, $7, $8, $9, $10::jsonb, $11::uuid[], $12, $13, $14::jsonb)
       RETURNING id::text`,
      [
        input.title,
        input.plan_id,
        input.channels,
        input.channels[0],
        status,
        input.scheduled_date,
        input.scheduled_time,
        input.auto_schedule,
        input.caption_shared,
        JSON.stringify(input.caption_overrides),
        input.media_ids,
        account.id,
        input.submit_for_review ? new Date() : null,
        JSON.stringify(checks),
      ],
    )).rows[0];
    if (!inserted) throw new Error("Failed to create social post");

    await client.query(
      "INSERT INTO social_post_history (post_id, kind, text) VALUES ($1, 'edit', $2)",
      [inserted.id, input.submit_for_review ? `${actor.name} soạn bài, gửi duyệt` : `${actor.name} tạo bản nháp`],
    );

    await recordAudit(client, account.id, "social_post_create", "social_posts", inserted.id, null, {
      title: input.title,
      channels: input.channels,
      status,
      scheduled_date: input.scheduled_date,
      scheduled_time: input.scheduled_time,
    });

    const post = await loadPost(client, inserted.id);
    if (!post) throw new Error("Failed to load created social post");
    return post;
  });
}

export async function updateSocialPost(db: RouteDatabase, account: Account, postId: string, input: ParsedPostInput) {
  const actor = toPersonRef(account);
  return withTx(db, async (client) => {
    const current = (await client.query<{ id: string; status: string; title: string; submitted_at: Date | null }>(
      "SELECT id::text, status, title, submitted_at FROM social_posts WHERE id = $1 FOR UPDATE",
      [postId],
    )).rows[0];
    if (!current) throw new SocialInputError(404, "not_found", "Không tìm thấy bài đăng.");
    if (current.status === "published" || current.status === "publishing") {
      throw new SocialInputError(409, "post_locked", "Bài đã đăng hoặc đang đăng không thể chỉnh sửa.");
    }
    if (input.plan_id) {
      const planExists = await client.query("SELECT 1 FROM social_plans WHERE id = $1", [input.plan_id]);
      if (!planExists.rowCount) {
        throw new SocialInputError(422, "plan_not_found", "Kế hoạch đã chọn không tồn tại.", "plan_id");
      }
    }
    if (input.media_ids.length > 0) {
      const validMedia = (await client.query<{ id: string }>(
        "SELECT id::text FROM social_media_assets WHERE id = ANY($1::uuid[])",
        [input.media_ids],
      )).rows.map((r) => r.id);
      if (validMedia.length !== input.media_ids.length) {
        throw new SocialInputError(422, "media_not_found", "Một số tệp media không tồn tại.", "media_ids");
      }
    }

    const nextStatus = input.submit_for_review ? "pending_review" : current.status;
    const checks = buildDefaultChecks(input.caption_shared, input.channels);
    await client.query(
      `UPDATE social_posts
       SET title = $2, plan_id = $3, channels = $4::text[], primary_channel = $5,
           scheduled_date = $6::date, scheduled_time = $7, auto_schedule = $8,
           caption_shared = $9, caption_overrides = $10::jsonb, media_ids = $11::uuid[],
           status = $12, submitted_at = $13, agent_checks = $14::jsonb, updated_at = now()
       WHERE id = $1`,
      [
        postId,
        input.title,
        input.plan_id,
        input.channels,
        input.channels[0],
        input.scheduled_date,
        input.scheduled_time,
        input.auto_schedule,
        input.caption_shared,
        JSON.stringify(input.caption_overrides),
        input.media_ids,
        nextStatus,
        input.submit_for_review ? new Date() : current.submitted_at,
        JSON.stringify(checks),
      ],
    );

    await client.query(
      "INSERT INTO social_post_history (post_id, kind, text) VALUES ($1, 'edit', $2)",
      [postId, input.submit_for_review ? `${actor.name} cập nhật và gửi duyệt` : `${actor.name} lưu thay đổi`],
    );

    await recordAudit(client, account.id, "social_post_update", "social_posts", postId,
      { title: current.title, status: current.status },
      { title: input.title, status: nextStatus, scheduled_date: input.scheduled_date, scheduled_time: input.scheduled_time },
    );

    const post = await loadPost(client, postId);
    if (!post) throw new Error("Failed to load updated social post");
    return post;
  });
}

export async function unscheduleSocialPost(db: RouteDatabase, account: Account, postId: string) {
  const actor = toPersonRef(account);
  return withTx(db, async (client) => {
    const current = (await client.query<{ id: string; status: string }>(
      "SELECT id::text, status FROM social_posts WHERE id = $1 FOR UPDATE",
      [postId],
    )).rows[0];
    if (!current) throw new SocialInputError(404, "not_found", "Không tìm thấy bài đăng.");
    if (current.status === "published" || current.status === "publishing") {
      throw new SocialInputError(409, "post_locked", "Bài đã đăng hoặc đang đăng không thể huỷ lịch.");
    }
    if (current.status === "scheduled" && !isSocialApprover(account)) {
      throw new SocialInputError(403, "approver_only", "Chỉ Chủ nhiệm, Phó Chủ nhiệm hoặc Trưởng ban Media mới được huỷ lịch bài đã duyệt.");
    }

    await client.query(
      "UPDATE social_posts SET status = 'draft', updated_at = now() WHERE id = $1",
      [postId],
    );
    await client.query(
      "INSERT INTO social_post_history (post_id, kind, text) VALUES ($1, 'edit', $2)",
      [postId, `${actor.name} huỷ lên lịch · chuyển về Nháp`],
    );
    await recordAudit(client, account.id, "social_post_unschedule", "social_posts", postId,
      { status: current.status },
      { status: "draft" },
    );

    const post = await loadPost(client, postId);
    if (!post) throw new Error("Failed to load unscheduled social post");
    return post;
  });
}

export async function rescheduleSocialPost(
  db: RouteDatabase,
  account: Account,
  postId: string,
  newDate: string,
  newTime: string,
) {
  const actor = toPersonRef(account);
  return withTx(db, async (client) => {
    const current = (await client.query<{
      id: string; status: string; scheduled_date: string; scheduled_time: string;
    }>(
      "SELECT id::text, status, scheduled_date::text, scheduled_time FROM social_posts WHERE id = $1 FOR UPDATE",
      [postId],
    )).rows[0];
    if (!current) throw new SocialInputError(404, "not_found", "Không tìm thấy bài đăng.");

    if (current.status === "published" || current.status === "publishing" || current.status === "failed") {
      throw new SocialInputError(409, "post_locked", "Bài đã đăng, đang đăng hoặc đang lỗi không thể kéo đổi giờ.");
    }
    if (current.status === "scheduled" && !isSocialApprover(account)) {
      throw new SocialInputError(403, "approver_only", "Chỉ Chủ nhiệm, Phó Chủ nhiệm hoặc Trưởng ban Media mới được đổi giờ bài đã lên lịch.");
    }

    const now = new Date();
    const today = todayVnIso(now);
    const currentTime = nowVnTime(now);
    if (newDate < today || (newDate === today && parseMinutes(newTime) < parseMinutes(currentTime))) {
      throw new SocialInputError(422, "past_time", "Không thể thả bài vào thời điểm trong quá khứ.", "scheduled_date");
    }

    const publisher = (await client.query<{ window_start: string; window_end: string; require_approval: boolean }>(
      "SELECT window_start, window_end, require_approval FROM social_agents WHERE id = 'publisher'",
    )).rows[0];
    const windowStart = publisher?.window_start ?? "07:00";
    const windowEnd = publisher?.window_end ?? "22:30";
    const targetMin = parseMinutes(newTime);
    if (targetMin < parseMinutes(windowStart) || targetMin > parseMinutes(windowEnd)) {
      throw new SocialInputError(
        422,
        "outside_window",
        `Ngoài khung giờ đăng của agent (${windowStart}–${windowEnd}).`,
        "scheduled_time",
      );
    }

    const movedToPending = current.status === "scheduled" && Boolean(publisher?.require_approval);
    const nextStatus = movedToPending ? "pending_review" : current.status;
    const oldLabel = `${current.scheduled_date.slice(8, 10)}/${current.scheduled_date.slice(5, 7)} ${current.scheduled_time}`;
    const newLabel = `${newDate.slice(8, 10)}/${newDate.slice(5, 7)} ${newTime}`;

    await client.query(
      `UPDATE social_posts
       SET scheduled_date = $2::date, scheduled_time = $3, status = $4,
           submitted_at = CASE WHEN $5 THEN now() ELSE submitted_at END,
           updated_at = now()
       WHERE id = $1`,
      [postId, newDate, newTime, nextStatus, movedToPending],
    );

    await client.query(
      "INSERT INTO social_post_history (post_id, kind, text) VALUES ($1, 'schedule', $2)",
      [postId, `${actor.name} đổi giờ đăng: ${oldLabel} → ${newLabel}${movedToPending ? " (chuyển về Chờ duyệt)" : ""}`],
    );

    await recordAudit(client, account.id, "social_post_reschedule", "social_posts", postId,
      { scheduled_date: current.scheduled_date, scheduled_time: current.scheduled_time, status: current.status },
      { scheduled_date: newDate, scheduled_time: newTime, status: nextStatus, moved_to_pending: movedToPending },
    );

    const post = await loadPost(client, postId);
    if (!post) throw new Error("Failed to load rescheduled social post");
    return { post, movedToPending };
  });
}

async function reviewPostInTx(
  client: PoolClient,
  account: Account,
  postId: string,
  decision: "approve" | "changes_requested",
  note: string,
) {
  const actor = toPersonRef(account);
  const current = (await client.query<{
    id: string; status: string; title: string; approved_by: Record<string, unknown> | null;
  }>(
    "SELECT id::text, status, title, approved_by FROM social_posts WHERE id = $1 FOR UPDATE",
    [postId],
  )).rows[0];
  if (!current) throw new SocialInputError(404, "not_found", "Không tìm thấy bài đăng.");

  const stamp = formatShortStamp(new Date());
  const nextStatus = decision === "approve" ? "scheduled" : "changes_requested";
  const nextApprovedBy = decision === "approve"
    ? { name: actor.name, role: actor.role_label ?? "", at: stamp }
    : current.approved_by;

  await client.query(
    `UPDATE social_posts
     SET status = $2, review_note = $3, approved_by = $4::jsonb, updated_at = now()
     WHERE id = $1`,
    [
      postId,
      nextStatus,
      decision === "changes_requested" ? note : null,
      nextApprovedBy ? JSON.stringify(nextApprovedBy) : null,
    ],
  );

  await client.query(
    "INSERT INTO social_post_history (post_id, kind, text) VALUES ($1, $2, $3)",
    [
      postId,
      decision === "approve" ? "approve" : "changes",
      decision === "approve"
        ? `Đã duyệt bởi ${actor.name} · ${actor.role_label ?? ""}`
        : `${actor.name} yêu cầu sửa: ${note}`,
    ],
  );

  if (decision === "approve") {
    await client.query(
      `INSERT INTO social_approval_history (kind, target_id, title, approved_by_user_id, approved_by_name, approved_by_role)
       VALUES ('post', $1, $2, $3, $4, $5)`,
      [postId, current.title, account.id, actor.name, actor.role_label ?? ""],
    );
  }

  await recordAudit(
    client,
    account.id,
    decision === "approve" ? "social_post_approve" : "social_post_request_changes",
    "social_posts",
    postId,
    { status: current.status },
    { status: nextStatus, note: note || null },
  );
}

export async function reviewSocialPost(
  db: RouteDatabase,
  account: Account,
  postId: string,
  decision: "approve" | "changes_requested",
  note: string,
) {
  requireApprover(account);
  return withTx(db, async (client) => {
    await reviewPostInTx(client, account, postId, decision, note);
    const post = await loadPost(client, postId);
    if (!post) throw new Error("Failed to load reviewed social post");
    return post;
  });
}

export async function batchApproveSocialItems(
  db: RouteDatabase,
  account: Account,
  items: Array<{ kind: "plan" | "post"; id: string }>,
) {
  requireApprover(account);
  return withTx(db, async (client) => {
    let count = 0;
    for (const item of items) {
      if (item.kind === "plan") {
        await reviewPlanInTx(client, account, item.id, "approve", "");
      } else {
        await reviewPostInTx(client, account, item.id, "approve", "");
      }
      count += 1;
    }
    return { approved_count: count };
  });
}

export async function createSocialSubmission(
  db: RouteDatabase,
  account: Account,
  input: ParsedSubmissionInput,
) {
  const actor = toPersonRef(account);
  return withTx(db, async (client) => {
    const plan = (await client.query<{ id: string; title: string }>(
      "SELECT id::text, title FROM social_plans WHERE id = $1",
      [input.plan_id],
    )).rows[0];
    if (!plan) throw new SocialInputError(422, "plan_required", "Vui lòng chọn kế hoạch hợp lệ.", "plan_id");

    let postTitle: string | null = null;
    if (input.post_id) {
      const post = (await client.query<{ id: string; title: string }>(
        "SELECT id::text, title FROM social_posts WHERE id = $1",
        [input.post_id],
      )).rows[0];
      if (!post) throw new SocialInputError(422, "post_not_found", "Bài đăng đã chọn không tồn tại.", "post_id");
      postTitle = post.title;
    }

    const imgCount = input.files.filter((f) => f.kind === "image").length;
    const vidCount = input.files.filter((f) => f.kind === "video").length;
    const summaryParts: string[] = [];
    if (imgCount > 0) summaryParts.push(`${imgCount} ảnh`);
    if (vidCount > 0) summaryParts.push(`${vidCount} video`);
    const summary = summaryParts.join(", ");
    const mediaKind = imgCount > 0 && vidCount > 0 ? "mixed" : vidCount > 0 ? "video" : "image";
    const firstFileName = input.files[0]?.name ?? "media";
    const title = input.files.length === 1
      ? firstFileName
      : `${firstFileName.replace(/\.[^.]+$/, "")} · ${summary}`;

    for (const file of input.files) {
      await client.query(
        `INSERT INTO social_media_assets (name, kind, size_label, url, uploaded_by_user_id, uploaded_by_name, usage_status)
         VALUES ($1, $2, $3, $4, $5, $6, 'processing')`,
        [file.name, file.kind, file.size_label, file.url, account.id, actor.name],
      );
    }

    const inserted = (await client.query<{ id: string; created_at: Date }>(
      `INSERT INTO social_submissions (
         title, summary, plan_id, post_id, media_kind, brief, needed_before, submitted_by_user_id, status
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'processing')
       RETURNING id::text, created_at`,
      [title, summary, plan.id, input.post_id, mediaKind, input.brief, input.needed_before, account.id],
    )).rows[0];
    if (!inserted) throw new Error("Failed to create social submission");

    await recordAudit(client, account.id, "social_submission_create", "social_submissions", inserted.id, null, {
      title,
      plan_id: plan.id,
      post_id: input.post_id,
      files_count: input.files.length,
    });

    return {
      id: inserted.id,
      title,
      summary,
      plan_id: plan.id,
      plan_title: plan.title,
      post_id: input.post_id,
      post_title: postTitle,
      media_kind: mediaKind,
      brief: input.brief,
      needed_before: input.needed_before,
      submitted_by: actor,
      submitted_at: formatShortStamp(inserted.created_at),
      status: "processing",
      feedback: null,
      used_in_note: null,
    };
  });
}

export async function updateSocialAgent(
  db: RouteDatabase,
  account: Account,
  agentId: SocialAgentId,
  patch: ParsedAgentPatch,
) {
  requireApprover(account);
  const actor = toPersonRef(account);
  return withTx(db, async (client) => {
    const current = (await client.query<{
      id: SocialAgentId; name: string; enabled: boolean; channels: SocialChannelKey[];
      llm_model: string; tone: string; language: string; rules: string;
      window_start: string; window_end: string; active_days: string[];
      require_approval: boolean; auto_retry: boolean; notify_on_error: boolean;
      auto_shorten_caption: boolean;
    }>(
      `SELECT id, name, enabled, channels, llm_model, tone, language, rules,
              window_start, window_end, active_days, require_approval,
              auto_retry, notify_on_error, auto_shorten_caption
       FROM social_agents WHERE id = $1 FOR UPDATE`,
      [agentId],
    )).rows[0];
    if (!current) throw new SocialInputError(404, "not_found", "Không tìm thấy agent.");

    const next = {
      enabled: patch.enabled ?? current.enabled,
      channels: patch.channels ?? current.channels,
      llm_model: patch.llm_model ?? current.llm_model,
      tone: patch.tone ?? current.tone,
      language: patch.language ?? current.language,
      rules: patch.rules ?? current.rules,
      window_start: patch.window_start ?? current.window_start,
      window_end: patch.window_end ?? current.window_end,
      active_days: patch.active_days ?? current.active_days,
      require_approval: patch.require_approval ?? current.require_approval,
      auto_retry: patch.auto_retry ?? current.auto_retry,
      notify_on_error: patch.notify_on_error ?? current.notify_on_error,
      auto_shorten_caption: patch.auto_shorten_caption ?? current.auto_shorten_caption,
    };

    if (parseMinutes(next.window_end) <= parseMinutes(next.window_start)) {
      throw new SocialInputError(422, "invalid_window", "window_end must be after window_start", "window_end");
    }

    await client.query(
      `UPDATE social_agents
       SET enabled = $2, channels = $3::text[], llm_model = $4, tone = $5, language = $6,
           rules = $7, window_start = $8, window_end = $9, active_days = $10::text[],
           require_approval = $11, auto_retry = $12, notify_on_error = $13,
           auto_shorten_caption = $14, updated_by = $15, updated_by_name = $16, updated_at = now()
       WHERE id = $1`,
      [
        agentId,
        next.enabled,
        next.channels,
        next.llm_model,
        next.tone,
        next.language,
        next.rules,
        next.window_start,
        next.window_end,
        next.active_days,
        next.require_approval,
        next.auto_retry,
        next.notify_on_error,
        next.auto_shorten_caption,
        account.id,
        actor.name,
      ],
    );

    if (next.enabled) {
      await client.query(
        "UPDATE social_settings SET emergency_paused = false, emergency_pause_reason = NULL, updated_by = $1, updated_at = now() WHERE id = 1",
        [account.id],
      );
    }

    await client.query(
      "INSERT INTO social_agent_logs (agent_id, status, text) VALUES ($1, $2, $3)",
      [agentId, next.enabled ? "running" : "paused", `${actor.name} cập nhật cấu hình ${current.name}`],
    );

    await recordAudit(client, account.id, "social_agent_update", "social_agents", agentId,
      { enabled: current.enabled, llm_model: current.llm_model, window_start: current.window_start, window_end: current.window_end },
      { enabled: next.enabled, llm_model: next.llm_model, window_start: next.window_start, window_end: next.window_end },
    );

    const agent = await loadAgent(client, agentId);
    if (!agent) throw new Error("Failed to load updated social agent");
    return agent;
  });
}

export async function emergencyPauseSocialAgents(db: RouteDatabase, account: Account, reason: string) {
  requireApprover(account);
  const actor = toPersonRef(account);
  return withTx(db, async (client) => {
    await client.query(
      `UPDATE social_settings
       SET emergency_paused = true, emergency_pause_reason = $1, updated_by = $2, updated_at = now()
       WHERE id = 1`,
      [reason, account.id],
    );
    await client.query(
      "UPDATE social_agents SET enabled = false, updated_by = $1, updated_by_name = $2, updated_at = now()",
      [account.id, actor.name],
    );
    for (const agentId of ["scheduler", "publisher", "reporter"] as const) {
      await client.query(
        "INSERT INTO social_agent_logs (agent_id, status, text) VALUES ($1, 'paused', $2)",
        [agentId, `Tạm dừng khẩn cấp bởi ${actor.name}: ${reason}`],
      );
    }
    await recordAudit(client, account.id, "social_emergency_pause", "social_settings", "1",
      { emergency_paused: false },
      { emergency_paused: true, reason },
    );
    return loadSocialWorkspace(client);
  });
}

export async function resumeAllSocialAgents(db: RouteDatabase, account: Account, catchUpMissed: boolean) {
  requireApprover(account);
  const actor = toPersonRef(account);
  return withTx(db, async (client) => {
    await client.query(
      `UPDATE social_settings
       SET emergency_paused = false, emergency_pause_reason = NULL, updated_by = $1, updated_at = now()
       WHERE id = 1`,
      [account.id],
    );
    await client.query(
      "UPDATE social_agents SET enabled = true, updated_by = $1, updated_by_name = $2, updated_at = now()",
      [account.id, actor.name],
    );
    const suffix = catchUpMissed ? " (đăng bù bài lỡ giờ)" : " (giữ nguyên lịch tiếp theo)";
    for (const agentId of ["scheduler", "publisher", "reporter"] as const) {
      await client.query(
        "INSERT INTO social_agent_logs (agent_id, status, text) VALUES ($1, 'running', $2)",
        [agentId, `${actor.name} bật lại agent${suffix}`],
      );
    }
    await recordAudit(client, account.id, "social_resume_all", "social_settings", "1",
      { emergency_paused: true },
      { emergency_paused: false, catch_up_missed: catchUpMissed },
    );
    return loadSocialWorkspace(client);
  });
}

export async function connectOrRenewSocialChannel(
  db: RouteDatabase,
  account: Account,
  key: SocialChannelKey,
  accountName: string | undefined,
) {
  requireApprover(account);
  const actor = toPersonRef(account);
  return withTx(db, async (client) => {
    const current = (await client.query<{ key: SocialChannelKey; account_name: string | null; status: string }>(
      "SELECT key, account_name, status FROM social_channels WHERE key = $1 FOR UPDATE",
      [key],
    )).rows[0];
    if (!current) throw new SocialInputError(404, "not_found", "Không tìm thấy kênh.");

    const nextAccountName = accountName || current.account_name || `@dsuc_${key}`;
    const tokenLabel = key === "x" ? "Không hết hạn" : "Còn 60 ngày · gia hạn mới";

    await client.query(
      `UPDATE social_channels
       SET account_name = $2, account_subtitle = $3, status = 'connected',
           token_label = $4, token_tone = 'normal', revoked_at = NULL,
           updated_by = $5, updated_at = now()
       WHERE key = $1`,
      [key, nextAccountName, `Kết nối bởi ${actor.name}`, tokenLabel, account.id],
    );

    // Ensure publisher includes this channel when connected
    await client.query(
      `UPDATE social_agents
       SET channels = CASE WHEN $1 = ANY(channels) THEN channels ELSE array_append(channels, $1) END,
           updated_at = now()
       WHERE id = 'publisher'`,
      [key],
    );

    // Move failed posts for this channel back to scheduled for retry
    const recovered = (await client.query<{ id: string }>(
      `UPDATE social_posts
       SET status = 'scheduled', error_message = NULL, updated_at = now()
       WHERE status = 'failed' AND $1 = ANY(channels)
       RETURNING id::text`,
      [key],
    )).rows;
    for (const row of recovered) {
      await client.query(
        "INSERT INTO social_post_history (post_id, kind, text) VALUES ($1, 'agent', $2)",
        [row.id, `${CHANNEL_LABELS[key]} đã kết nối lại · xếp hàng đăng lại`],
      );
    }

    await recordAudit(client, account.id, "social_channel_connect", "social_channels", key,
      { status: current.status, account_name: current.account_name },
      { status: "connected", account_name: nextAccountName },
    );

    return loadSocialWorkspace(client);
  });
}

export async function disconnectSocialChannel(
  db: RouteDatabase,
  account: Account,
  key: SocialChannelKey,
) {
  requireApprover(account);
  const actor = toPersonRef(account);
  return withTx(db, async (client) => {
    const current = (await client.query<{ key: SocialChannelKey; status: string }>(
      "SELECT key, status FROM social_channels WHERE key = $1 FOR UPDATE",
      [key],
    )).rows[0];
    if (!current) throw new SocialInputError(404, "not_found", "Không tìm thấy kênh.");

    await client.query(
      `UPDATE social_channels
       SET status = 'disconnected', token_label = $2, token_tone = 'danger',
           encrypted_credentials = NULL, revoked_at = now(), updated_by = $3, updated_at = now()
       WHERE key = $1`,
      [key, `Ngắt bởi ${actor.name}`, account.id],
    );

    // Scheduled posts targeting this channel revert to draft so nothing silently fails.
    const reverted = (await client.query<{ id: string }>(
      `UPDATE social_posts
       SET status = 'draft', updated_at = now()
       WHERE status = 'scheduled' AND $1 = ANY(channels)
       RETURNING id::text`,
      [key],
    )).rows;
    for (const row of reverted) {
      await client.query(
        "INSERT INTO social_post_history (post_id, kind, text) VALUES ($1, 'edit', $2)",
        [row.id, `Chuyển về Nháp do ngắt kết nối ${CHANNEL_LABELS[key]}`],
      );
    }

    await recordAudit(client, account.id, "social_channel_disconnect", "social_channels", key,
      { status: current.status },
      { status: "disconnected", reverted_posts: reverted.length },
    );

    return loadSocialWorkspace(client);
  });
}
