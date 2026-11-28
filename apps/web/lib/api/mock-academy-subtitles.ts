import type {
  LessonSubtitlesResponse,
  LessonSubtitleTrack,
  SubtitleCue,
  SubtitleTrackSummary,
} from "@/lib/academy/lesson";
import { ApiError } from "./errors";

export const MOCK_YOUTUBE_ASSET_ID = "11111111-1111-4111-8111-111111111101";
export const MOCK_HTML5_ASSET_ID = "11111111-1111-4111-8111-111111111102";

const UPDATED_AT = "2026-11-24T09:00:00.000Z";

type MockAssetTracks = {
  tracks: LessonSubtitleTrack[];
  etagSeed: string;
};

function makeTrack(
  lang: string,
  label: string,
  isDefault: boolean,
  version: number,
  cues: SubtitleCue[],
): LessonSubtitleTrack {
  return {
    lang,
    label,
    is_default: isDefault,
    version,
    cue_count: cues.length,
    updated_at: UPDATED_AT,
    cues,
  };
}

const YOUTUBE_VI_CUES: SubtitleCue[] = [
  {
    start_ms: 0,
    end_ms: 9500,
    text: "Chào mừng các bạn đến với chương Token SPL trong khoá Rust & Anchor.",
  },
  {
    start_ms: 10000,
    end_ms: 18500,
    text: "Trên Solana, mỗi loại token đều bắt đầu từ một Mint account lưu tổng cung và quyền phát hành.",
  },
  {
    start_ms: 19000,
    end_ms: 28000,
    text: "Số dư của người dùng không nằm trực tiếp trên ví mà nằm trong một Associated Token Account (ATA).",
  },
  {
    start_ms: 28500,
    end_ms: 39000,
    text: "Địa chỉ ATA được suy diễn tất định từ địa chỉ ví chủ sở hữu và địa chỉ Mint account.",
  },
  {
    start_ms: 39500,
    end_ms: 52000,
    text: "Khi mint thêm token bằng CPI, Token Program bắt buộc mint authority phải ký giao dịch.",
  },
  {
    start_ms: 52500,
    end_ms: 65000,
    text: "Nếu chữ ký sai hoặc thiếu quyền, runtime sẽ từ chối ngay ở bước kiểm tra account.",
  },
  {
    start_ms: 66000,
    end_ms: 78000,
    text: "Ở phần tiếp theo, ta sẽ triển khai chương trình mẫu lên devnet và chạy kiểm thử tự động.",
  },
];

const YOUTUBE_EN_CUES: SubtitleCue[] = [
  {
    start_ms: 0,
    end_ms: 9500,
    text: "Welcome to the SPL Token chapter of the Rust & Anchor course.",
  },
  {
    start_ms: 10000,
    end_ms: 18500,
    text: "On Solana, every token starts with a Mint account storing total supply and mint authority.",
  },
  {
    start_ms: 19000,
    end_ms: 28000,
    text: "User balances live in an Associated Token Account (ATA) rather than directly on the wallet.",
  },
  {
    start_ms: 28500,
    end_ms: 39000,
    text: "The ATA address is deterministically derived from the owner wallet and the Mint account.",
  },
  {
    start_ms: 39500,
    end_ms: 52000,
    text: "When minting tokens via CPI, the Token Program requires the mint authority to sign.",
  },
  {
    start_ms: 52500,
    end_ms: 65000,
    text: "If the signer is missing or mismatched, the runtime rejects the transaction immediately.",
  },
  {
    start_ms: 66000,
    end_ms: 78000,
    text: "Next, we will deploy the sample program to devnet and run automated tests.",
  },
];

const HTML5_VI_CUES: SubtitleCue[] = [
  {
    start_ms: 0,
    end_ms: 4200,
    text: "Đây là minh hoạ luồng Cross-Program Invocation (CPI) trong Anchor.",
  },
  {
    start_ms: 4400,
    end_ms: 9200,
    text: "Bước 1: khởi tạo CpiContext với Token Program và ba account: mint, to, authority.",
  },
  {
    start_ms: 9500,
    end_ms: 14500,
    text: "Bước 2: gọi token::mint_to(cpi, amount) để phát hành token an toàn vào ATA đích.",
  },
  {
    start_ms: 14800,
    end_ms: 19800,
    text: "Bạn có thể chuyển đổi giữa chế độ Overlay và Docked ngay trên thanh điều khiển bên dưới.",
  },
];

const HTML5_EN_CUES: SubtitleCue[] = [
  {
    start_ms: 0,
    end_ms: 4200,
    text: "Here is a walkthrough of Cross-Program Invocation (CPI) in Anchor.",
  },
  {
    start_ms: 4400,
    end_ms: 9200,
    text: "Step 1: build a CpiContext with the Token Program and three accounts: mint, to, and authority.",
  },
  {
    start_ms: 9500,
    end_ms: 14500,
    text: "Step 2: invoke token::mint_to(cpi, amount) to safely mint tokens into the target ATA.",
  },
  {
    start_ms: 14800,
    end_ms: 19800,
    text: "You can switch between Overlay and Docked modes directly from the controls bar below.",
  },
];

const MOCK_ASSETS: Record<string, MockAssetTracks> = {
  [MOCK_YOUTUBE_ASSET_ID]: {
    etagSeed: "yt-v2",
    tracks: [
      makeTrack("vi", "Tiếng Việt", true, 2, YOUTUBE_VI_CUES),
      makeTrack("en", "English", false, 1, YOUTUBE_EN_CUES),
    ],
  },
  [MOCK_HTML5_ASSET_ID]: {
    etagSeed: "h5-v1",
    tracks: [
      makeTrack("vi", "Tiếng Việt", true, 1, HTML5_VI_CUES),
      makeTrack("en", "English", false, 1, HTML5_EN_CUES),
    ],
  },
};

export function mockSubtitleSummaries(assetId: string): SubtitleTrackSummary[] {
  const asset = MOCK_ASSETS[assetId];
  if (!asset) return [];
  return asset.tracks.map(({ lang, label, is_default, version, cue_count, updated_at }) => ({
    lang,
    label,
    is_default,
    version,
    cue_count,
    updated_at,
  }));
}

type LessonAssetBinding = {
  kind: "video" | "reading";
  defaultAssetId?: string;
  startSeconds?: number | null;
  endSeconds?: number | null;
  mediaAssets?: Record<string, { startSeconds?: number | null; endSeconds?: number | null }>;
};

const LESSON_BINDINGS: Record<string, LessonAssetBinding> = {
  "l-1-1": {
    kind: "video",
    defaultAssetId: MOCK_HTML5_ASSET_ID,
    startSeconds: 0,
    endSeconds: null,
  },
  "l-2-1": {
    kind: "video",
    defaultAssetId: MOCK_YOUTUBE_ASSET_ID,
    startSeconds: 10,
    endSeconds: 65,
  },
  "l-2-2": {
    kind: "reading",
    mediaAssets: {
      [MOCK_HTML5_ASSET_ID]: { startSeconds: 0, endSeconds: null },
      [MOCK_YOUTUBE_ASSET_ID]: { startSeconds: 10, endSeconds: 52 },
    },
  },
};

function clipCues(cues: SubtitleCue[], startSeconds: number | null, endSeconds: number | null): SubtitleCue[] {
  const minMs = startSeconds != null ? startSeconds * 1000 : 0;
  const maxMs = endSeconds != null ? endSeconds * 1000 : Number.POSITIVE_INFINITY;
  return cues.filter((cue) => cue.end_ms > minMs && cue.start_ms < maxMs);
}

export type MockSubtitlesResult =
  | { status: 304; etag: string }
  | { status: 200; etag: string; body: LessonSubtitlesResponse };

export function mockLessonSubtitlesWithEtag(
  lessonId: string,
  params: {
    videoAssetId?: string | null;
    mediaId?: string | null;
    langs?: string[] | null;
    clip?: boolean;
    ifNoneMatch?: string | null;
  } = {},
): MockSubtitlesResult {
  const binding = LESSON_BINDINGS[lessonId];
  if (!binding) {
    throw new ApiError(404, "not_found", "Không tìm thấy phụ đề cho bài học này (mock).");
  }

  let resolvedAssetId: string | null = params.videoAssetId?.trim() || null;
  let startSeconds: number | null = null;
  let endSeconds: number | null = null;

  if (binding.kind === "reading") {
    if (!resolvedAssetId) {
      throw new ApiError(422, "invalid_field", "Thiếu video_asset_id cho bài đọc.", "video_asset_id");
    }
    const mediaMeta = binding.mediaAssets?.[resolvedAssetId];
    if (!mediaMeta) {
      throw new ApiError(404, "not_found", "Không tìm thấy video đính kèm trong bài đọc.");
    }
    startSeconds = mediaMeta.startSeconds ?? null;
    endSeconds = mediaMeta.endSeconds ?? null;
  } else {
    resolvedAssetId = resolvedAssetId ?? binding.defaultAssetId ?? null;
    if (!resolvedAssetId || (binding.defaultAssetId && resolvedAssetId !== binding.defaultAssetId)) {
      throw new ApiError(404, "not_found", "Không tìm thấy phụ đề cho video này.");
    }
    startSeconds = binding.startSeconds ?? null;
    endSeconds = binding.endSeconds ?? null;
  }

  const asset = MOCK_ASSETS[resolvedAssetId];
  if (!asset) {
    throw new ApiError(404, "not_found", "Không tìm thấy kho phụ đề cho video này.");
  }

  const requestedLangs = params.langs?.map((l) => l.trim().toLowerCase()).filter(Boolean) ?? [];
  const filteredTracks = requestedLangs.length
    ? asset.tracks.filter((t) => requestedLangs.includes(t.lang.toLowerCase()))
    : asset.tracks;

  const clip = Boolean(params.clip);
  const tracks: LessonSubtitleTrack[] = filteredTracks.map((t) => {
    const cues = clip ? clipCues(t.cues, startSeconds, endSeconds) : t.cues;
    return { ...t, cues, cue_count: cues.length };
  });

  const langKey = requestedLangs.length ? [...requestedLangs].sort().join(",") : "all";
  const mediaKey = params.mediaId?.trim() || "default";
  const etag = `"mock-sub-${asset.etagSeed}-${langKey}-${clip ? `clip-${mediaKey}-${startSeconds ?? 0}-${endSeconds ?? "end"}` : "full"}"`;

  if (params.ifNoneMatch && params.ifNoneMatch.trim() === etag) {
    return { status: 304, etag };
  }

  return {
    status: 200,
    etag,
    body: {
      video_asset_id: resolvedAssetId,
      clip,
      start_seconds: startSeconds,
      end_seconds: endSeconds,
      tracks,
    },
  };
}
