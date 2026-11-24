import type { PoolClient } from "pg";
import type { Account } from "../../accounts.ts";
import type { RouteDatabase } from "../../routes/types.ts";
import { nowVnTime, parseMinutes, todayVnIso, toPersonRef } from "./permissions.ts";
import {
  CHANNEL_LABELS,
  isChannelKey,
  SocialInputError,
  type ParsedDraftCaptionInput,
  type ParsedSuggestScheduleInput,
  type SocialChannelKey,
} from "./validation.ts";

export interface SocialLlmRequest {
  model: string;
  system: string;
  user: string;
  maxTokens?: number;
}

export interface SocialLlmClient {
  isConfigured(): boolean;
  completeJson(req: SocialLlmRequest): Promise<string>;
}

const DEFAULT_BASE_URL = "https://ai-gateway.vercel.sh/v1";
const MAX_RESPONSE_BYTES = 131072;
const LLM_TIMEOUT_MS = 25000;

function readEnvConfig() {
  const apiKey = process.env.SOCIAL_LLM_API_KEY?.trim() ?? "";
  const baseUrl = (process.env.SOCIAL_LLM_BASE_URL?.trim() || DEFAULT_BASE_URL).replace(/\/+$/, "");
  const modelOverride = process.env.SOCIAL_LLM_MODEL?.trim() || "";
  return { apiKey, baseUrl, modelOverride };
}

export function createEnvSocialLlmClient(): SocialLlmClient {
  return {
    isConfigured() {
      return readEnvConfig().apiKey.length > 0;
    },
    async completeJson(req) {
      const { apiKey, baseUrl, modelOverride } = readEnvConfig();
      if (!apiKey) {
        throw new SocialInputError(
          503,
          "llm_not_configured",
          "Chưa cấu hình khóa API cho Social LLM trên máy chủ (SOCIAL_LLM_API_KEY).",
        );
      }
      const model = modelOverride || req.model;
      let res: Response;
      try {
        res = await fetch(`${baseUrl}/chat/completions`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model,
            temperature: 0.4,
            max_tokens: req.maxTokens ?? 900,
            response_format: { type: "json_object" },
            messages: [
              { role: "system", content: req.system },
              { role: "user", content: req.user },
            ],
          }),
          signal: AbortSignal.timeout(LLM_TIMEOUT_MS),
        });
      } catch {
        throw new SocialInputError(
          502,
          "llm_upstream_error",
          "Không kết nối được dịch vụ LLM. Thử lại sau ít phút.",
        );
      }
      if (!res.ok) {
        throw new SocialInputError(
          502,
          "llm_upstream_error",
          `Dịch vụ LLM trả về mã ${res.status}.`,
        );
      }
      const rawText = await res.text();
      if (Buffer.byteLength(rawText, "utf8") > MAX_RESPONSE_BYTES) {
        throw new SocialInputError(502, "llm_upstream_error", "Phản hồi LLM vượt giới hạn kích thước.");
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        throw new SocialInputError(502, "llm_upstream_error", "Phản hồi LLM không hợp lệ.");
      }
      const choices = (parsed as { choices?: Array<{ message?: { content?: unknown } }> })?.choices;
      const content = choices?.[0]?.message?.content;
      if (typeof content !== "string" || !content.trim()) {
        throw new SocialInputError(502, "llm_upstream_error", "Dịch vụ LLM không trả về nội dung.");
      }
      return content.trim();
    },
  };
}

let activeLlmClient: SocialLlmClient = createEnvSocialLlmClient();

/** Test seam for deterministic PG17 integration tests without external network calls. */
export function setSocialLlmClient(client: SocialLlmClient | null) {
  activeLlmClient = client ?? createEnvSocialLlmClient();
}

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

async function loadAgentAndGuard(db: RouteDatabase, agentId: "publisher" | "scheduler") {
  const [settingsRes, agentRes] = await Promise.all([
    db.query<{ emergency_paused: boolean }>("SELECT emergency_paused FROM social_settings WHERE id = 1"),
    db.query<{
      id: string; name: string; enabled: boolean; llm_model: string; tone: string;
      language: string; rules: string; window_start: string; window_end: string;
      active_days: string[]; auto_shorten_caption: boolean;
    }>(
      `SELECT id, name, enabled, llm_model, tone, language, rules, window_start, window_end,
              active_days, auto_shorten_caption
       FROM social_agents WHERE id = $1`,
      [agentId],
    ),
  ]);
  const paused = settingsRes.rows[0]?.emergency_paused ?? false;
  const agent = agentRes.rows[0];
  if (!agent) throw new SocialInputError(404, "not_found", "Không tìm thấy cấu hình agent.");
  if (paused || !agent.enabled) {
    throw new SocialInputError(
      409,
      "agent_paused",
      `${agent.name} đang tạm dừng. Bật lại agent trước khi tạo gợi ý.`,
    );
  }
  return agent;
}

function parseJsonPayload(raw: string): Record<string, unknown> {
  const trimmed = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "");
  try {
    const obj = JSON.parse(trimmed);
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
      throw new Error("not object");
    }
    return obj as Record<string, unknown>;
  } catch {
    throw new SocialInputError(502, "llm_upstream_error", "LLM trả về cấu trúc JSON không hợp lệ.");
  }
}

export async function draftSocialCaption(
  db: RouteDatabase,
  account: Account,
  input: ParsedDraftCaptionInput,
  llm: SocialLlmClient = activeLlmClient,
) {
  const agent = await loadAgentAndGuard(db, "publisher");
  if (!llm.isConfigured()) {
    throw new SocialInputError(
      503,
      "llm_not_configured",
      "Chưa cấu hình khóa API cho Social LLM trên máy chủ (SOCIAL_LLM_API_KEY).",
    );
  }

  let planContext = "";
  if (input.plan_id) {
    const plan = (await db.query<{ title: string; goal: string; event_url: string | null }>(
      "SELECT title, goal, event_url FROM social_plans WHERE id = $1",
      [input.plan_id],
    )).rows[0];
    if (plan) {
      planContext = `Kế hoạch: ${plan.title}. Mục tiêu: ${plan.goal}.${plan.event_url ? ` Link đính kèm: ${plan.event_url}.` : ""}`;
    }
  }

  const channelNames = input.channels.map((k) => `${k} (${CHANNEL_LABELS[k]})`).join(", ");
  const system = [
    "Bạn là trợ lý truyền thông của DUT Superteam University Club (DSUC).",
    `Giọng văn: ${agent.tone}. Ngôn ngữ: ${agent.language}.`,
    agent.rules ? `Quy tắc bắt buộc: ${agent.rules}` : "",
    agent.auto_shorten_caption ? "Tự động rút gọn caption cho X dưới 280 ký tự trong caption_overrides.x." : "",
    "Chỉ trả về một JSON object duy nhất có dạng:",
    '{"caption_shared": string, "caption_overrides": { [channelKey]: string }, "checks": [{"status": "pass"|"warn", "text": string}]}',
  ].filter(Boolean).join("\n");

  const user = [
    input.title ? `Tiêu đề bài: ${input.title}` : "",
    planContext,
    `Các kênh đăng: ${channelNames}`,
    `Brief: ${input.brief}`,
    input.existing_caption ? `Bản nháp hiện tại để cải thiện:\n${input.existing_caption}` : "",
  ].filter(Boolean).join("\n");

  const modelUsed = readEnvConfig().modelOverride || agent.llm_model;
  const raw = await llm.completeJson({ model: modelUsed, system, user, maxTokens: 900 });
  const parsed = parseJsonPayload(raw);

  const captionShared = typeof parsed.caption_shared === "string" ? parsed.caption_shared.trim() : "";
  if (!captionShared) {
    throw new SocialInputError(502, "llm_upstream_error", "LLM không tạo được caption_shared.");
  }

  const captionOverrides: Partial<Record<SocialChannelKey, string>> = {};
  if (parsed.caption_overrides && typeof parsed.caption_overrides === "object" && !Array.isArray(parsed.caption_overrides)) {
    for (const [k, v] of Object.entries(parsed.caption_overrides as Record<string, unknown>)) {
      if (isChannelKey(k) && input.channels.includes(k) && typeof v === "string" && v.trim()) {
        captionOverrides[k] = v.trim();
      }
    }
  }

  const checks: Array<{ id: string; status: "pass" | "warn"; text: string }> = [];
  if (Array.isArray(parsed.checks)) {
    parsed.checks.slice(0, 6).forEach((item, idx) => {
      if (item && typeof item === "object") {
        const status = (item as { status?: unknown }).status === "warn" ? "warn" : "pass";
        const text = typeof (item as { text?: unknown }).text === "string" ? (item as { text: string }).text.trim() : "";
        if (text) checks.push({ id: `llm-chk-${idx + 1}`, status, text });
      }
    });
  }
  if (checks.length === 0) {
    checks.push({ id: "llm-chk-1", status: "pass", text: `Đã soạn caption bởi ${modelUsed}` });
  }

  const actor = toPersonRef(account);
  await withTx(db, async (client) => {
    await client.query(
      "INSERT INTO social_agent_logs (agent_id, status, text) VALUES ('publisher', 'running', $1)",
      [`${actor.name} dùng ${modelUsed} soạn caption cho ${input.channels.map((c) => CHANNEL_LABELS[c]).join(", ")}`],
    );
    await client.query(
      `INSERT INTO audit_log(actor_source, actor_user_id, action, table_name, record_id, before, after, created_at)
       VALUES ('user', $1, 'social_agent_draft_caption', 'social_agents', 'publisher', NULL, $2::jsonb, clock_timestamp())`,
      [account.id, JSON.stringify({ model: modelUsed, channels: input.channels, plan_id: input.plan_id })],
    );
  });

  return {
    caption_shared: captionShared,
    caption_overrides: captionOverrides,
    checks,
    model: modelUsed,
  };
}

const DAY_LABELS = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"] as const;

function addDaysIso(isoDate: string, days: number): string {
  const parts = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(parts[0] ?? 2026, (parts[1] ?? 1) - 1, (parts[2] ?? 1) + days));
  return dt.toISOString().slice(0, 10);
}

function vnDayLabelForIso(isoDate: string): string {
  const parts = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(parts[0] ?? 2026, (parts[1] ?? 1) - 1, parts[2] ?? 1));
  return DAY_LABELS[dt.getUTCDay()] ?? "T2";
}

function computeCandidateSlots(
  today: string,
  nowTime: string,
  preferredDate: string | null,
  windowStart: string,
  windowEnd: string,
  activeDays: string[],
  existing: Array<{ scheduled_date: string; scheduled_time: string; channels: string[] }>,
  targetChannels: SocialChannelKey[],
): Array<{ scheduled_date: string; scheduled_time: string }> {
  const startMin = parseMinutes(windowStart);
  const endMin = parseMinutes(windowEnd);
  const nowMin = parseMinutes(nowTime);
  const preferredTimes = ["19:00", "12:00", "20:00", "09:00", "17:30", "15:00"].filter((t) => {
    const m = parseMinutes(t);
    return m >= startMin && m <= endMin;
  });
  const times = preferredTimes.length > 0 ? preferredTimes : [windowStart];
  const baseDate = preferredDate && preferredDate >= today ? preferredDate : today;
  const activeSet = new Set(activeDays.length > 0 ? activeDays : DAY_LABELS);
  const candidates: Array<{ scheduled_date: string; scheduled_time: string }> = [];

  for (let offset = 0; offset < 14 && candidates.length < 6; offset++) {
    const date = addDaysIso(baseDate, offset);
    if (!activeSet.has(vnDayLabelForIso(date))) continue;
    for (const time of times) {
      if (date === today && parseMinutes(time) <= nowMin + 30) continue;
      const slotMin = parseMinutes(time);
      const conflict = existing.some((p) => {
        if (p.scheduled_date !== date) return false;
        const overlapsChannel = p.channels.some((ch) => (targetChannels as readonly string[]).includes(ch));
        if (!overlapsChannel) return false;
        return Math.abs(parseMinutes(p.scheduled_time) - slotMin) < 240;
      });
      if (!conflict) {
        candidates.push({ scheduled_date: date, scheduled_time: time });
        if (candidates.length >= 6) break;
      }
    }
  }
  if (candidates.length === 0) {
    candidates.push({ scheduled_date: addDaysIso(baseDate, 1), scheduled_time: times[0] ?? "19:00" });
  }
  return candidates;
}

export async function suggestSocialSchedule(
  db: RouteDatabase,
  account: Account,
  input: ParsedSuggestScheduleInput,
  llm: SocialLlmClient = activeLlmClient,
) {
  const agent = await loadAgentAndGuard(db, "scheduler");
  const now = new Date();
  const today = todayVnIso(now);
  const nowTime = nowVnTime(now);

  const existing = (await db.query<{ scheduled_date: string; scheduled_time: string; channels: string[] }>(
    `SELECT scheduled_date::text, scheduled_time, channels
     FROM social_posts
     WHERE status IN ('scheduled', 'pending_review', 'publishing')
       AND scheduled_date >= $1::date`,
    [today],
  )).rows;

  const candidates = computeCandidateSlots(
    today,
    nowTime,
    input.preferred_date,
    agent.window_start,
    agent.window_end,
    agent.active_days,
    existing,
    input.channels,
  );
  const fallback = candidates[0]!;
  let chosen = fallback;
  let rationale = `Khung giờ trống gần nhất trong cửa sổ ${agent.window_start}–${agent.window_end}, cách các bài cùng kênh tối thiểu 4 giờ.`;
  let source: "llm" | "deterministic" = "deterministic";
  let modelUsed: string | null = null;

  if (llm.isConfigured()) {
    const model = readEnvConfig().modelOverride || agent.llm_model;
    const system = [
      "Bạn là Agent Lên lịch của DSUC Social.",
      agent.rules ? `Quy tắc: ${agent.rules}` : "",
      "Hãy chọn đúng 1 khung giờ tốt nhất từ danh sách ứng viên bên dưới và giải thích ngắn gọn bằng tiếng Việt (1 câu).",
      'Chỉ trả về JSON object: {"scheduled_date": "YYYY-MM-DD", "scheduled_time": "HH:mm", "rationale": string}',
    ].filter(Boolean).join("\n");
    const user = JSON.stringify({
      title: input.title ?? null,
      channels: input.channels,
      candidates,
    });
    try {
      const raw = await llm.completeJson({ model, system, user, maxTokens: 250 });
      const parsed = parseJsonPayload(raw);
      const picked = candidates.find(
        (c) => c.scheduled_date === parsed.scheduled_date && c.scheduled_time === parsed.scheduled_time,
      );
      if (picked) {
        chosen = picked;
        if (typeof parsed.rationale === "string" && parsed.rationale.trim()) {
          rationale = parsed.rationale.trim();
        }
        source = "llm";
        modelUsed = model;
      }
    } catch {
      // Keep deterministic slot if upstream LLM is transiently unavailable.
    }
  }

  const actor = toPersonRef(account);
  await withTx(db, async (client) => {
    await client.query(
      "INSERT INTO social_agent_logs (agent_id, status, text) VALUES ('scheduler', 'approved', $1)",
      [`Gợi ý lịch ${chosen.scheduled_date} · ${chosen.scheduled_time} cho ${actor.name} (${source})`],
    );
    await client.query(
      `INSERT INTO audit_log(actor_source, actor_user_id, action, table_name, record_id, before, after, created_at)
       VALUES ('user', $1, 'social_agent_suggest_schedule', 'social_agents', 'scheduler', NULL, $2::jsonb, clock_timestamp())`,
      [account.id, JSON.stringify({ ...chosen, channels: input.channels, source, model: modelUsed })],
    );
  });

  return {
    scheduled_date: chosen.scheduled_date,
    scheduled_time: chosen.scheduled_time,
    rationale,
    source,
    model: modelUsed,
  };
}
