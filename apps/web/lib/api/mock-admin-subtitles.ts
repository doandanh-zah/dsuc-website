// Mock backend for Admin Video & Subtitle endpoints (/admin/videos*) in NEXT_PUBLIC_API_MOCK=1 mode.

import { ApiError } from "./errors";
import {
  detectVideoProvider,
  extractYouTubeId,
  LANG_PATTERN,
  parseTimeInput,
  type CuePatch,
  type SplitOptions,
  type SubtitleCue,
  type SubtitleFormat,
  type ValidationIssue,
  type ValidationReport,
  type VideoProvider,
  type VideoUsage,
} from "@/lib/admin/subtitles";
import type { Me } from "./types";

export const MOCK_ADMIN_VIDEOS_KEY = "dsuc.mockAdminVideos";

type StoredRevision = {
  id: string;
  version: number;
  cues: SubtitleCue[];
  cue_count: number;
  content_sha256: string;
  source_format: string;
  change_note: string | null;
  rolled_back_from_version: number | null;
  metadata: Record<string, unknown>;
  created_at: string;
  created_by: string;
  via_client_id: string | null;
};

type StoredTrack = {
  id: string;
  lang: string;
  label: string;
  is_default: boolean;
  draft_cues: SubtitleCue[];
  draft_source_format: string;
  draft_metadata: Record<string, unknown>;
  published_revision_id: string | null;
  latest_version: number;
  pending_changes: boolean;
  updated_at: string;
  revisions: StoredRevision[];
};

type StoredVideo = {
  id: string;
  provider: VideoProvider;
  external_id: string;
  source_url: string;
  title: string;
  duration_seconds: number | null;
  default_lang: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
  tracks: StoredTrack[];
  usages: VideoUsage[];
};

function fakeSha(cues: SubtitleCue[]): string {
  const s = JSON.stringify(cues);
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  const hex = ((h1 >>> 0).toString(16).padStart(8, "0") + (h2 >>> 0).toString(16).padStart(8, "0")).repeat(4);
  return hex.slice(0, 64);
}

function makeUuid(): string {
  return globalThis.crypto?.randomUUID?.() ?? `00000000-0000-4000-8000-${Date.now().toString(16).padStart(12, "0").slice(-12)}`;
}

function seedVideos(): StoredVideo[] {
  const viCuesV1: SubtitleCue[] = [
    { start_ms: 0, end_ms: 4200, text: "Chào mừng các bạn đến với bài học Solana Account Model tại DSUC." },
    { start_ms: 4400, end_ms: 9100, text: "Mọi dữ liệu trên Solana đều được lưu trong các Account có chủ sở hữu rõ ràng." },
    { start_ms: 9300, end_ms: 14800, text: "Program là stateless; trạng thái nằm ở PDA hoặc Account được truyền vào instruction." },
  ];
  const viCuesV2: SubtitleCue[] = [
    { start_ms: 0, end_ms: 4200, text: "Chào mừng các bạn đến với bài học Solana Account Model tại DSUC Academy." },
    { start_ms: 4400, end_ms: 9100, text: "Mọi dữ liệu trên Solana đều được lưu trong các Account có owner xác định." },
    { start_ms: 9300, end_ms: 14800, text: "Program không giữ trạng thái; dữ liệu nằm trong PDA hoặc Account truyền vào." },
    { start_ms: 15000, end_ms: 19800, text: "Hãy cùng xem cách Anchor xác thực tài khoản thông qua macro #[derive(Accounts)]." },
  ];
  const enCuesDraft: SubtitleCue[] = [
    { start_ms: 0, end_ms: 4200, text: "Welcome to the Solana Account Model lesson at DSUC Academy." },
    { start_ms: 4400, end_ms: 9100, text: "All on-chain state on Solana lives inside Accounts owned by a program." },
    { start_ms: 9300, end_ms: 14800, text: "Programs are stateless; state is passed via PDAs or explicit accounts." },
  ];
  const html5Cues: SubtitleCue[] = [
    { start_ms: 0, end_ms: 3800, text: "Demo gọi RPC getBalance trên Solana Devnet bằng TypeScript." },
    { start_ms: 4000, end_ms: 8200, text: "Luôn xác thực PublicKey trước khi gửi giao dịch để tránh lỗi runtime." },
  ];

  return [
    {
      id: "11111111-1111-4111-8111-111111111101",
      provider: "youtube",
      external_id: "dQw4w9WgXcQ",
      source_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      title: "Solana Account Model & PDA cơ bản",
      duration_seconds: 642,
      default_lang: "vi",
      metadata: {},
      created_at: "2026-11-20T08:00:00.000Z",
      updated_at: "2026-11-24T09:30:00.000Z",
      tracks: [
        {
          id: "22222222-2222-4222-8222-222222222201",
          lang: "vi",
          label: "Tiếng Việt",
          is_default: true,
          draft_cues: viCuesV2,
          draft_source_format: "srt",
          draft_metadata: {},
          published_revision_id: "33333333-3333-4333-8333-333333333302",
          latest_version: 2,
          pending_changes: false,
          updated_at: "2026-11-24T09:30:00.000Z",
          revisions: [
            {
              id: "33333333-3333-4333-8333-333333333302",
              version: 2,
              cues: viCuesV2,
              cue_count: viCuesV2.length,
              content_sha256: fakeSha(viCuesV2),
              source_format: "srt",
              change_note: "Bổ sung đoạn giải thích Anchor Accounts",
              rolled_back_from_version: null,
              metadata: {},
              created_at: "2026-11-24T09:30:00.000Z",
              created_by: "admin-1",
              via_client_id: null,
            },
            {
              id: "33333333-3333-4333-8333-333333333301",
              version: 1,
              cues: viCuesV1,
              cue_count: viCuesV1.length,
              content_sha256: fakeSha(viCuesV1),
              source_format: "srt",
              change_note: "Bản phụ đề đầu tiên",
              rolled_back_from_version: null,
              metadata: {},
              created_at: "2026-11-21T10:15:00.000Z",
              created_by: "admin-1",
              via_client_id: null,
            },
          ],
        },
        {
          id: "22222222-2222-4222-8222-222222222202",
          lang: "en",
          label: "English",
          is_default: false,
          draft_cues: enCuesDraft,
          draft_source_format: "vtt",
          draft_metadata: {},
          published_revision_id: null,
          latest_version: 0,
          pending_changes: true,
          updated_at: "2026-11-24T10:05:00.000Z",
          revisions: [],
        },
      ],
      usages: [
        {
          lesson_id: "solana-101-accounts",
          lesson_title: "Account Model & Ownership",
          lesson_kind: "video",
          course_id: "solana-101",
          course_slug: "solana-101",
          course_title: "Solana Foundation 101",
          source: "draft",
        },
        {
          lesson_id: "solana-101-pda-reading",
          lesson_title: "Đọc hiểu PDA trong Anchor",
          lesson_kind: "reading",
          course_id: "solana-101",
          course_slug: "solana-101",
          course_title: "Solana Foundation 101",
          source: "published",
        },
      ],
    },
    {
      id: "11111111-1111-4111-8111-111111111102",
      provider: "html5",
      external_id: "https://cdn.dsuc.website/videos/devnet-rpc-demo.mp4",
      source_url: "https://cdn.dsuc.website/videos/devnet-rpc-demo.mp4",
      title: "Demo RPC Devnet & ký giao dịch",
      duration_seconds: 185,
      default_lang: "vi",
      metadata: {},
      created_at: "2026-11-22T07:00:00.000Z",
      updated_at: "2026-11-23T14:20:00.000Z",
      tracks: [
        {
          id: "22222222-2222-4222-8222-222222222203",
          lang: "vi",
          label: "Tiếng Việt",
          is_default: true,
          draft_cues: html5Cues,
          draft_source_format: "manual",
          draft_metadata: {},
          published_revision_id: "33333333-3333-4333-8333-333333333303",
          latest_version: 1,
          pending_changes: false,
          updated_at: "2026-11-23T14:20:00.000Z",
          revisions: [
            {
              id: "33333333-3333-4333-8333-333333333303",
              version: 1,
              cues: html5Cues,
              cue_count: html5Cues.length,
              content_sha256: fakeSha(html5Cues),
              source_format: "manual",
              change_note: "Xuất bản lần đầu",
              rolled_back_from_version: null,
              metadata: {},
              created_at: "2026-11-23T14:20:00.000Z",
              created_by: "admin-1",
              via_client_id: null,
            },
          ],
        },
      ],
      usages: [
        {
          lesson_id: "solana-101-rpc",
          lesson_title: "Kết nối RPC Devnet",
          lesson_kind: "reading",
          course_id: "solana-101",
          course_slug: "solana-101",
          course_title: "Solana Foundation 101",
          source: "draft",
        },
      ],
    },
    {
      id: "11111111-1111-4111-8111-111111111103",
      provider: "youtube",
      external_id: "M7lc1UVf-VE",
      source_url: "https://www.youtube.com/watch?v=M7lc1UVf-VE",
      title: "Workshop Anchor Testing (chưa gắn bài học)",
      duration_seconds: 420,
      default_lang: null,
      metadata: {},
      created_at: "2026-11-24T04:00:00.000Z",
      updated_at: "2026-11-24T04:00:00.000Z",
      tracks: [],
      usages: [],
    },
  ];
}

let memoryStore: StoredVideo[] | null = null;

function readStore(): StoredVideo[] {
  try {
    const raw = globalThis.localStorage?.getItem(MOCK_ADMIN_VIDEOS_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed as StoredVideo[];
    }
  } catch {
    // ignore
  }
  if (!memoryStore) memoryStore = seedVideos();
  return structuredClone(memoryStore);
}

function writeStore(videos: StoredVideo[]): void {
  memoryStore = structuredClone(videos);
  try {
    globalThis.localStorage?.setItem(MOCK_ADMIN_VIDEOS_KEY, JSON.stringify(videos));
  } catch {
    // ignore
  }
}

export function resetMockAdminSubtitles(): void {
  memoryStore = null;
  try {
    globalThis.localStorage?.removeItem(MOCK_ADMIN_VIDEOS_KEY);
  } catch {
    // ignore
  }
}

function parseBody(init: RequestInit | undefined): Record<string, unknown> {
  if (!init?.body || typeof init.body !== "string") return {};
  try {
    const parsed: unknown = JSON.parse(init.body);
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // fall through
  }
  throw new ApiError(400, "invalid_request", "Body không hợp lệ (mock).");
}

function sanitizeText(raw: string): string {
  return raw
    .replace(/\r\n?/g, "\n")
    .replace(/<[^>]*>/g, "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .join("\n")
    .trim();
}

function parseRawContent(raw: string, format: Exclude<SubtitleFormat, "manual">): SubtitleCue[] {
  if (format === "cues_json") {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) throw new ApiError(422, "invalid_cues", "cues_json phải là mảng JSON.");
    return parsed as SubtitleCue[];
  }
  const text = raw.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  if (format === "srt" || format === "vtt") {
    const blocks = text.split(/\n{2,}/);
    const cues: SubtitleCue[] = [];
    for (const block of blocks) {
      const lines = block.split("\n").map((l) => l.trimEnd()).filter((l) => l.trim().length > 0);
      if (!lines.length) continue;
      if (format === "vtt" && /^(WEBVTT|NOTE|STYLE|REGION)/.test(lines[0].trim())) continue;
      let timeIdx = 0;
      if (!lines[0].includes("-->") && lines[1]?.includes("-->")) timeIdx = 1;
      const m = (lines[timeIdx] ?? "").match(/^((?:\d{1,2}:)?\d{1,2}:\d{2}(?:[,.]\d{1,3})?)\s*-->\s*((?:\d{1,2}:)?\d{1,2}:\d{2}(?:[,.]\d{1,3})?)/);
      if (!m?.[1] || !m[2]) continue;
      const start_ms = parseTimeInput(m[1]);
      const end_ms = parseTimeInput(m[2]);
      if (start_ms == null || end_ms == null || end_ms <= start_ms) continue;
      const body = sanitizeText(lines.slice(timeIdx + 1).join("\n"));
      if (!body) continue;
      cues.push({ start_ms, end_ms, text: body });
    }
    return cues;
  }
  // transcript
  const lines = text.split("\n");
  const entries: { start_ms: number; text: string }[] = [];
  let pendingStart: number | null = null;
  let pendingLines: string[] = [];
  const flush = () => {
    if (pendingStart !== null) {
      const body = sanitizeText(pendingLines.join("\n"));
      if (body) entries.push({ start_ms: pendingStart, text: body });
    }
    pendingStart = null;
    pendingLines = [];
  };
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    const solo = /^[\[(]?((?:\d{1,2}:)?\d{1,2}:\d{2}(?:[.,]\d{1,3})?)[\])]?$/.exec(trimmed);
    if (solo?.[1]) {
      const ts = parseTimeInput(solo[1]);
      if (ts !== null) {
        flush();
        pendingStart = ts;
        continue;
      }
    }
    const inline = /^[\[(]?((?:\d{1,2}:)?\d{1,2}:\d{2}(?:[.,]\d{1,3})?)[\])]?(?:\s*[-–—:]\s*|\s+)(.+)$/.exec(trimmed);
    if (inline?.[1] && inline[2]) {
      const ts = parseTimeInput(inline[1]);
      if (ts !== null) {
        flush();
        pendingStart = ts;
        pendingLines.push(inline[2]);
        continue;
      }
    }
    if (pendingStart !== null) pendingLines.push(trimmed);
  }
  flush();
  return entries.map((cur, i) => {
    const next = entries[i + 1];
    const end_ms = next && next.start_ms > cur.start_ms ? next.start_ms : cur.start_ms + 4000;
    return { start_ms: cur.start_ms, end_ms, text: cur.text };
  });
}

function splitCues(cues: SubtitleCue[], opts: SplitOptions): SubtitleCue[] {
  const maxChars = opts.max_chars ?? 84;
  const maxDur = opts.max_duration_ms ?? 7000;
  const out: SubtitleCue[] = [];
  for (const cue of cues) {
    const dur = cue.end_ms - cue.start_ms;
    if (cue.text.length <= maxChars && dur <= maxDur) {
      out.push(cue);
      continue;
    }
    const words = cue.text.split(/\s+/).filter(Boolean);
    const partsByChar = Math.max(1, Math.ceil(cue.text.length / maxChars));
    const partsByDur = Math.max(1, Math.ceil(dur / maxDur));
    const n = Math.min(words.length || 1, Math.max(partsByChar, partsByDur));
    if (n <= 1) {
      out.push(cue);
      continue;
    }
    const step = Math.floor(dur / n);
    for (let i = 0; i < n; i++) {
      const wStart = Math.floor((i * words.length) / n);
      const wEnd = i === n - 1 ? words.length : Math.floor(((i + 1) * words.length) / n);
      const text = words.slice(wStart, wEnd).join(" ").trim();
      if (!text) continue;
      const start_ms = cue.start_ms + i * step;
      const end_ms = i === n - 1 ? cue.end_ms : cue.start_ms + (i + 1) * step;
      out.push({ start_ms, end_ms: Math.max(start_ms + 1, end_ms), text });
    }
  }
  return out;
}

function validateCuesMock(cues: SubtitleCue[], durationSeconds: number | null): ValidationReport {
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];
  for (let i = 0; i < cues.length; i++) {
    const c = cues[i];
    if (c.start_ms < 0) errors.push({ index: i, code: "negative_start", message: "start_ms không được âm." });
    if (c.end_ms <= c.start_ms) errors.push({ index: i, code: "invalid_range", message: "end_ms phải lớn hơn start_ms." });
    if (!c.text.trim()) errors.push({ index: i, code: "empty_text", message: "Nội dung cue không được trống." });
    if (c.text.length > 84) warnings.push({ index: i, code: "long_cue", message: `Cue dài ${c.text.length} ký tự (> 84).` });
    if (c.end_ms - c.start_ms > 7000) warnings.push({ index: i, code: "long_duration", message: "Thời lượng cue dài hơn 7 giây." });
    if (i > 0 && c.start_ms < cues[i - 1].end_ms) {
      warnings.push({ index: i, code: "overlap", message: `Cue #${i + 1} chồng lấn thời gian với cue #${i}.` });
    }
    if (durationSeconds && c.end_ms > durationSeconds * 1000 + 2000) {
      warnings.push({ index: i, code: "exceeds_duration", message: "Cue vượt quá thời lượng video." });
    }
  }
  return { valid: errors.length === 0, cue_count: cues.length, errors, warnings };
}

function checkLock(actualUpdatedAt: string, baseUpdatedAt: unknown): void {
  if (typeof baseUpdatedAt !== "string" || !baseUpdatedAt.trim()) {
    throw new ApiError(422, "base_updated_at_required", "Thiếu mốc cập nhật (base_updated_at).");
  }
  const expected = Date.parse(baseUpdatedAt);
  const actual = Date.parse(actualUpdatedAt);
  if (!Number.isFinite(expected) || Math.abs(actual - expected) > 1) {
    throw new ApiError(409, "write_conflict", "Phụ đề vừa được chỉnh sửa ở nơi khác. Tải lại phiên bản mới nhất trước khi lưu.");
  }
}

function trackSummary(t: StoredTrack) {
  const pubRev = t.revisions.find((r) => r.id === t.published_revision_id) ?? null;
  return {
    id: t.id,
    lang: t.lang,
    label: t.label,
    is_default: t.is_default,
    draft_cue_count: t.draft_cues.length,
    draft_source_format: t.draft_source_format,
    draft_metadata: t.draft_metadata,
    published_revision_id: t.published_revision_id,
    published_version: pubRev?.version ?? null,
    published_cue_count: pubRev?.cue_count ?? null,
    published_at: pubRev?.created_at ?? null,
    latest_version: t.latest_version,
    pending_changes: t.pending_changes,
    updated_at: t.updated_at,
  };
}

function sliceCues(cues: SubtitleCue[], params: URLSearchParams) {
  let filtered = cues;
  const startRaw = params.get("start_ms");
  const endRaw = params.get("end_ms");
  if (startRaw !== null && startRaw !== "") {
    const startMs = Number(startRaw);
    filtered = filtered.filter((c) => c.end_ms > startMs);
  }
  if (endRaw !== null && endRaw !== "") {
    const endMs = Number(endRaw);
    filtered = filtered.filter((c) => c.start_ms < endMs);
  }
  const total = filtered.length;
  const offset = Math.max(0, Number(params.get("offset") ?? 0) || 0);
  const limitParam = params.get("limit");
  const limit = limitParam ? Math.min(500, Math.max(1, Number(limitParam) || 500)) : filtered.length;
  return { total, cues: filtered.slice(offset, offset + limit) };
}

export function mockAdminSubtitlesFetch(
  method: string,
  pathname: string,
  params: URLSearchParams,
  init: RequestInit | undefined,
  me: Me,
): unknown {
  const videos = readStore();

  // GET / POST /admin/videos
  if (pathname === "/admin/videos") {
    if (method === "GET") {
      const q = (params.get("q") ?? "").trim().toLowerCase();
      const provider = (params.get("provider") ?? "").trim();
      const limit = Math.min(100, Math.max(1, Number(params.get("limit") ?? 50) || 50));
      const offset = Math.max(0, Number(params.get("cursor") ?? 0) || 0);
      const filtered = videos
        .filter((v) => {
          if (provider && v.provider !== provider) return false;
          if (!q) return true;
          return (
            v.title.toLowerCase().includes(q) ||
            v.external_id.toLowerCase().includes(q) ||
            v.source_url.toLowerCase().includes(q)
          );
        })
        .sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
      const page = filtered.slice(offset, offset + limit);
      return {
        items: page.map((v) => ({
          id: v.id,
          provider: v.provider,
          external_id: v.external_id,
          source_url: v.source_url,
          title: v.title,
          duration_seconds: v.duration_seconds,
          default_lang: v.default_lang,
          metadata: v.metadata,
          track_count: v.tracks.length,
          published_track_count: v.tracks.filter((t) => t.published_revision_id != null).length,
          usage_count: v.usages.length,
          tracks: v.tracks.map((t) => {
            const pub = t.revisions.find((r) => r.id === t.published_revision_id);
            return {
              lang: t.lang,
              label: t.label,
              is_default: t.is_default,
              published_version: pub?.version ?? null,
              pending_changes: t.pending_changes,
              draft_cue_count: t.draft_cues.length,
            };
          }),
          created_at: v.created_at,
          updated_at: v.updated_at,
        })),
        next_cursor: offset + limit < filtered.length ? String(offset + limit) : null,
      };
    }

    if (method === "POST") {
      const body = parseBody(init);
      const sourceUrl = String(body.source_url ?? "").trim();
      const title = String(body.title ?? "").trim();
      if (!sourceUrl || !title) {
        throw new ApiError(422, "invalid_field", "Cần nhập đường dẫn video và tiêu đề.");
      }
      const detected = detectVideoProvider(sourceUrl);
      if (!detected) throw new ApiError(422, "invalid_field", "Đường dẫn video không hợp lệ.");
      const provider = (body.provider === "youtube" || body.provider === "html5" ? body.provider : detected) as VideoProvider;
      const ytId = extractYouTubeId(sourceUrl);
      if (provider === "youtube" && !ytId) {
        throw new ApiError(422, "invalid_field", "Không trích xuất được YouTube video ID.");
      }
      const externalId = provider === "youtube" ? ytId! : sourceUrl;
      const normalizedUrl = provider === "youtube" ? `https://www.youtube.com/watch?v=${ytId}` : sourceUrl;
      const existing = videos.find((v) => v.provider === provider && v.external_id === externalId);
      if (existing) {
        return {
          ...existing,
          track_count: existing.tracks.length,
          published_track_count: existing.tracks.filter((t) => t.published_revision_id != null).length,
          usage_count: existing.usages.length,
        };
      }
      const now = new Date().toISOString();
      const created: StoredVideo = {
        id: makeUuid(),
        provider,
        external_id: externalId,
        source_url: normalizedUrl,
        title,
        duration_seconds: typeof body.duration_seconds === "number" ? body.duration_seconds : null,
        default_lang: typeof body.default_lang === "string" && body.default_lang ? body.default_lang : null,
        metadata: typeof body.metadata === "object" && body.metadata !== null ? (body.metadata as Record<string, unknown>) : {},
        created_at: now,
        updated_at: now,
        tracks: [],
        usages: [],
      };
      writeStore([created, ...videos]);
      return { ...created, track_count: 0, published_track_count: 0, usage_count: 0 };
    }
  }

  // /admin/videos/{id}
  const detailMatch = /^\/admin\/videos\/([^/]+)$/.exec(pathname);
  if (detailMatch?.[1]) {
    const videoId = decodeURIComponent(detailMatch[1]);
    const idx = videos.findIndex((v) => v.id === videoId);
    if (idx === -1) throw new ApiError(404, "not_found", "Không tìm thấy video (mock).");
    const video = videos[idx];

    if (method === "GET") {
      return {
        id: video.id,
        provider: video.provider,
        external_id: video.external_id,
        source_url: video.source_url,
        title: video.title,
        duration_seconds: video.duration_seconds,
        default_lang: video.default_lang,
        metadata: video.metadata,
        created_at: video.created_at,
        updated_at: video.updated_at,
        tracks: video.tracks.map(trackSummary),
        usages: video.usages,
      };
    }

    if (method === "PATCH") {
      const body = parseBody(init);
      if (typeof body.title === "string" && body.title.trim()) video.title = body.title.trim();
      if ("duration_seconds" in body) {
        video.duration_seconds = typeof body.duration_seconds === "number" ? body.duration_seconds : null;
      }
      if ("default_lang" in body) {
        video.default_lang = typeof body.default_lang === "string" && body.default_lang ? body.default_lang : null;
      }
      video.updated_at = new Date().toISOString();
      writeStore(videos);
      return {
        ...video,
        track_count: video.tracks.length,
        published_track_count: video.tracks.filter((t) => t.published_revision_id != null).length,
      };
    }

    if (method === "DELETE") {
      if (video.usages.length > 0) {
        throw new ApiError(409, "record_in_use", `Video đang được dùng ở ${video.usages.length} bài học.`);
      }
      writeStore(videos.filter((v) => v.id !== videoId));
      return undefined;
    }
  }

  // /admin/videos/{id}/subtitles/{lang}
  const trackMatch = /^\/admin\/videos\/([^/]+)\/subtitles\/([^/]+)$/.exec(pathname);
  if (trackMatch?.[1] && trackMatch[2]) {
    const videoId = decodeURIComponent(trackMatch[1]);
    const lang = decodeURIComponent(trackMatch[2]).trim();
    if (!LANG_PATTERN.test(lang)) throw new ApiError(422, "invalid_lang", "Mã ngôn ngữ không hợp lệ.");
    const video = videos.find((v) => v.id === videoId);
    if (!video) throw new ApiError(404, "not_found", "Không tìm thấy video (mock).");
    const trackIdx = video.tracks.findIndex((t) => t.lang === lang);

    if (method === "GET") {
      if (trackIdx === -1) throw new ApiError(404, "not_found", "Không tìm thấy track phụ đề.");
      const t = video.tracks[trackIdx];
      const sliced = sliceCues(t.draft_cues, params);
      return {
        ...trackSummary(t),
        video_asset_id: video.id,
        total_filtered_cues: sliced.total,
        cues: sliced.cues,
      };
    }

    if (method === "PUT") {
      const body = parseBody(init);
      let cues: SubtitleCue[];
      let format = "manual";
      if (Array.isArray(body.cues)) {
        cues = body.cues as SubtitleCue[];
        format = body.format === "cues_json" ? "cues_json" : "manual";
      } else if (typeof body.raw_content === "string") {
        const fmt = body.format as Exclude<SubtitleFormat, "manual">;
        if (!["srt", "vtt", "transcript", "cues_json"].includes(fmt)) {
          throw new ApiError(422, "invalid_field", "Định dạng phải là srt, vtt, transcript hoặc cues_json.");
        }
        format = fmt;
        cues = parseRawContent(body.raw_content, fmt);
      } else {
        throw new ApiError(422, "invalid_field", "Cần truyền cues[] hoặc raw_content + format.");
      }

      if (typeof body.align_with_lang === "string" && body.align_with_lang.trim()) {
        const ref = video.tracks.find((t) => t.lang === body.align_with_lang);
        if (!ref) throw new ApiError(422, "reference_track_not_found", `Không tìm thấy track tham chiếu '${body.align_with_lang}'.`);
        cues = cues.map((c, i) => {
          const refCue = ref.draft_cues[i];
          return refCue ? { ...c, start_ms: refCue.start_ms, end_ms: refCue.end_ms } : c;
        });
      }

      if (body.split_options && typeof body.split_options === "object") {
        cues = splitCues(cues, body.split_options as SplitOptions);
      }

      const report = validateCuesMock(cues, video.duration_seconds);
      if (!report.valid) {
        throw new ApiError(422, "invalid_cues", report.errors[0]?.message ?? "Dữ liệu cue không hợp lệ.");
      }

      const now = new Date().toISOString();
      if (trackIdx >= 0) {
        const existing = video.tracks[trackIdx];
        checkLock(existing.updated_at, body.base_updated_at);
        if (body.is_default === true) {
          for (const tr of video.tracks) tr.is_default = false;
        }
        existing.label = typeof body.label === "string" && body.label.trim() ? body.label.trim() : existing.label;
        existing.is_default = typeof body.is_default === "boolean" ? body.is_default : existing.is_default;
        existing.draft_cues = cues;
        existing.draft_source_format = format;
        existing.pending_changes = true;
        existing.updated_at = now;
        video.updated_at = now;
        writeStore(videos);
        return {
          ...trackSummary(existing),
          video_asset_id: video.id,
          validation: report,
        };
      }

      if (body.is_default === true) {
        for (const tr of video.tracks) tr.is_default = false;
      }
      const created: StoredTrack = {
        id: makeUuid(),
        lang,
        label: typeof body.label === "string" && body.label.trim() ? body.label.trim() : lang.toUpperCase(),
        is_default: body.is_default === true || video.tracks.length === 0,
        draft_cues: cues,
        draft_source_format: format,
        draft_metadata: {},
        published_revision_id: null,
        latest_version: 0,
        pending_changes: true,
        updated_at: now,
        revisions: [],
      };
      video.tracks.push(created);
      video.updated_at = now;
      writeStore(videos);
      return {
        ...trackSummary(created),
        video_asset_id: video.id,
        validation: report,
      };
    }

    if (method === "PATCH") {
      if (trackIdx === -1) throw new ApiError(404, "not_found", "Không tìm thấy track phụ đề.");
      const existing = video.tracks[trackIdx];
      const body = parseBody(init);
      checkLock(existing.updated_at, body.base_updated_at);
      let cues = structuredClone(existing.draft_cues);

      if (typeof body.shift_ms === "number" && Number.isInteger(body.shift_ms)) {
        const shift = body.shift_ms;
        cues = cues.map((c) => {
          const start_ms = c.start_ms + shift;
          const end_ms = c.end_ms + shift;
          if (start_ms < 0) throw new ApiError(422, "invalid_shift", "shift_ms làm start_ms bị âm.");
          return { ...c, start_ms, end_ms };
        });
      }

      if (Array.isArray(body.cue_patches)) {
        const deleted = new Set<number>();
        for (const rawPatch of body.cue_patches as CuePatch[]) {
          const idx = rawPatch.index;
          if (!Number.isInteger(idx) || idx < 0 || idx >= cues.length) {
            throw new ApiError(422, "invalid_field", `Cue index ${idx} ngoài phạm vi.`);
          }
          if (rawPatch.delete) {
            deleted.add(idx);
            continue;
          }
          const target = cues[idx];
          if (rawPatch.start_ms !== undefined) target.start_ms = rawPatch.start_ms;
          if (rawPatch.end_ms !== undefined) target.end_ms = rawPatch.end_ms;
          if (rawPatch.text !== undefined) target.text = sanitizeText(rawPatch.text);
        }
        if (deleted.size > 0) cues = cues.filter((_, i) => !deleted.has(i));
      }

      if (Array.isArray(body.append_cues)) {
        cues = [...cues, ...(body.append_cues as SubtitleCue[])];
      }

      const report = validateCuesMock(cues, video.duration_seconds);
      if (!report.valid) {
        throw new ApiError(422, "invalid_cues", report.errors[0]?.message ?? "Dữ liệu cue không hợp lệ.");
      }

      if (body.is_default === true) {
        for (const tr of video.tracks) tr.is_default = false;
      }
      if (typeof body.label === "string" && body.label.trim()) existing.label = body.label.trim();
      if (typeof body.is_default === "boolean") existing.is_default = body.is_default;
      existing.draft_cues = cues;
      existing.pending_changes = true;
      const now = new Date().toISOString();
      existing.updated_at = now;
      video.updated_at = now;
      writeStore(videos);
      return {
        ...trackSummary(existing),
        video_asset_id: video.id,
        validation: report,
      };
    }

    if (method === "DELETE") {
      if (trackIdx === -1) throw new ApiError(404, "not_found", "Không tìm thấy track phụ đề.");
      video.tracks.splice(trackIdx, 1);
      video.updated_at = new Date().toISOString();
      writeStore(videos);
      return undefined;
    }
  }

  // /admin/videos/{id}/subtitles/{lang}/(validate|publish|revisions|rollback)
  const actionMatch = /^\/admin\/videos\/([^/]+)\/subtitles\/([^/]+)\/(validate|publish|revisions|rollback)$/.exec(pathname);
  if (actionMatch?.[1] && actionMatch[2] && actionMatch[3]) {
    const videoId = decodeURIComponent(actionMatch[1]);
    const lang = decodeURIComponent(actionMatch[2]).trim();
    const action = actionMatch[3];
    const video = videos.find((v) => v.id === videoId);
    if (!video) throw new ApiError(404, "not_found", "Không tìm thấy video (mock).");
    const track = video.tracks.find((t) => t.lang === lang);
    if (!track) throw new ApiError(404, "not_found", "Không tìm thấy track phụ đề.");

    if (method === "POST" && action === "validate") {
      return validateCuesMock(track.draft_cues, video.duration_seconds);
    }

    if (method === "POST" && action === "publish") {
      const body = parseBody(init);
      checkLock(track.updated_at, body.base_updated_at);
      const report = validateCuesMock(track.draft_cues, video.duration_seconds);
      if (!report.valid) {
        throw new ApiError(422, "invalid_cues", report.errors[0]?.message ?? "Draft cues không hợp lệ.");
      }
      const nextVersion = track.latest_version + 1;
      const now = new Date().toISOString();
      const sha = fakeSha(track.draft_cues);
      const changeNote = typeof body.change_note === "string" && body.change_note.trim() ? body.change_note.trim() : null;
      const rev: StoredRevision = {
        id: makeUuid(),
        version: nextVersion,
        cues: structuredClone(track.draft_cues),
        cue_count: track.draft_cues.length,
        content_sha256: sha,
        source_format: track.draft_source_format,
        change_note: changeNote,
        rolled_back_from_version: null,
        metadata: structuredClone(track.draft_metadata),
        created_at: now,
        created_by: me.id,
        via_client_id: null,
      };
      track.revisions.unshift(rev);
      track.published_revision_id = rev.id;
      track.latest_version = nextVersion;
      track.pending_changes = false;
      track.updated_at = now;
      video.updated_at = now;
      writeStore(videos);
      return {
        track_id: track.id,
        video_asset_id: video.id,
        lang: track.lang,
        revision_id: rev.id,
        version: nextVersion,
        cue_count: rev.cue_count,
        content_sha256: sha,
        change_note: changeNote,
        published_at: now,
        updated_at: now,
      };
    }

    if (method === "GET" && action === "revisions") {
      return {
        track_id: track.id,
        video_asset_id: video.id,
        lang: track.lang,
        published_revision_id: track.published_revision_id,
        items: track.revisions.map((r) => ({
          id: r.id,
          version: r.version,
          cue_count: r.cue_count,
          content_sha256: r.content_sha256,
          source_format: r.source_format,
          change_note: r.change_note,
          rolled_back_from_version: r.rolled_back_from_version,
          metadata: r.metadata,
          created_at: r.created_at,
          created_by: r.created_by,
          via_client_id: r.via_client_id,
          is_published: r.id === track.published_revision_id,
        })),
      };
    }

    if (method === "POST" && action === "rollback") {
      const body = parseBody(init);
      const targetVersion = Number(body.target_version);
      if (!Number.isInteger(targetVersion) || targetVersion < 1) {
        throw new ApiError(422, "invalid_field", "target_version không hợp lệ.");
      }
      const target = track.revisions.find((r) => r.version === targetVersion);
      if (!target) throw new ApiError(404, "not_found", "Không tìm thấy phiên bản đích.");
      const syncDraft = body.sync_draft === undefined ? true : Boolean(body.sync_draft);
      const nextVersion = track.latest_version + 1;
      const now = new Date().toISOString();
      const changeNote =
        typeof body.change_note === "string" && body.change_note.trim()
          ? body.change_note.trim()
          : `Rollback to v${targetVersion}`;
      const rev: StoredRevision = {
        id: makeUuid(),
        version: nextVersion,
        cues: structuredClone(target.cues),
        cue_count: target.cue_count,
        content_sha256: target.content_sha256,
        source_format: "rollback",
        change_note: changeNote,
        rolled_back_from_version: targetVersion,
        metadata: structuredClone(target.metadata),
        created_at: now,
        created_by: me.id,
        via_client_id: null,
      };
      track.revisions.unshift(rev);
      track.published_revision_id = rev.id;
      track.latest_version = nextVersion;
      if (syncDraft) {
        track.draft_cues = structuredClone(target.cues);
        track.pending_changes = false;
      } else {
        track.pending_changes = true;
      }
      track.updated_at = now;
      video.updated_at = now;
      writeStore(videos);
      return {
        track_id: track.id,
        video_asset_id: video.id,
        lang: track.lang,
        revision_id: rev.id,
        version: nextVersion,
        rolled_back_from_version: targetVersion,
        sync_draft: syncDraft,
        cue_count: rev.cue_count,
        content_sha256: rev.content_sha256,
        published_at: now,
        updated_at: now,
      };
    }
  }

  // GET /admin/videos/{id}/subtitles/{lang}/revisions/{version}
  const revMatch = /^\/admin\/videos\/([^/]+)\/subtitles\/([^/]+)\/revisions\/(\d+)$/.exec(pathname);
  if (method === "GET" && revMatch?.[1] && revMatch[2] && revMatch[3]) {
    const videoId = decodeURIComponent(revMatch[1]);
    const lang = decodeURIComponent(revMatch[2]).trim();
    const version = Number(revMatch[3]);
    const video = videos.find((v) => v.id === videoId);
    if (!video) throw new ApiError(404, "not_found", "Không tìm thấy video (mock).");
    const track = video.tracks.find((t) => t.lang === lang);
    if (!track) throw new ApiError(404, "not_found", "Không tìm thấy track phụ đề.");
    const rev = track.revisions.find((r) => r.version === version);
    if (!rev) throw new ApiError(404, "not_found", "Không tìm thấy phiên bản.");
    const sliced = sliceCues(rev.cues, params);
    return {
      id: rev.id,
      track_id: track.id,
      video_asset_id: video.id,
      lang: track.lang,
      version: rev.version,
      cue_count: rev.cue_count,
      content_sha256: rev.content_sha256,
      source_format: rev.source_format,
      change_note: rev.change_note,
      rolled_back_from_version: rev.rolled_back_from_version,
      metadata: rev.metadata,
      created_at: rev.created_at,
      created_by: rev.created_by,
      via_client_id: rev.via_client_id,
      cues: sliced.cues,
    };
  }

  throw new ApiError(405, "method_not_allowed", `Mock không hỗ trợ ${method} ${pathname}.`);
}
