import { beforeEach, describe, expect, it } from "vitest";
import {
  adminSubtitlesApi,
  detectVideoProvider,
  extractYouTubeId,
  formatMs,
  parseTimeInput,
  videoEditPath,
  videoIdFromPath,
} from "@/lib/admin/subtitles";
import {
  contentProblems,
  parseContentDraft,
  serializeContent,
  type ReadingDraft,
  type ReadingMediaDraft,
  type VideoDraft,
} from "@/lib/admin/lesson-content";
import { ApiError } from "@/lib/api/errors";
import { mockFetch, type MockIdentity } from "@/lib/api/mock";
import { resetMockAdminSubtitles } from "@/lib/api/mock-admin-subtitles";
import type { ApiFetch } from "@/lib/api/client";

const ADMIN_IDENTITY: MockIdentity = {
  did: "did:privy:admin-test",
  email: "admin@dsuc.website",
  solanaAddress: "11111111111111111111111111111111",
};

const memStorage = new Map<string, string>();
const storageStub = {
  getItem: (k: string) => memStorage.get(k) ?? null,
  setItem: (k: string, v: string) => {
    memStorage.set(k, v);
  },
  removeItem: (k: string) => {
    memStorage.delete(k);
  },
  clear: () => {
    memStorage.clear();
  },
  key: (i: number) => [...memStorage.keys()][i] ?? null,
  get length() {
    return memStorage.size;
  },
};

if (!globalThis.localStorage) {
  Object.defineProperty(globalThis, "localStorage", { value: storageStub, configurable: true });
}

const adminFetcher: ApiFetch = async <T,>(path: string, init?: RequestInit): Promise<T> => {
  const prev = globalThis.localStorage.getItem("dsuc.mockMe");
  globalThis.localStorage.setItem(
    "dsuc.mockMe",
    JSON.stringify({ role: "member", position: "president" }),
  );
  try {
    return (await mockFetch(path, init, ADMIN_IDENTITY)) as T;
  } finally {
    if (prev == null) globalThis.localStorage.removeItem("dsuc.mockMe");
    else globalThis.localStorage.setItem("dsuc.mockMe", prev);
  }
};

const api = adminSubtitlesApi(adminFetcher);

describe("Admin Video & Subtitle helpers", () => {
  it("parses and builds video editor routes", () => {
    expect(videoEditPath("abc-123")).toBe("/admin/videos/abc-123");
    expect(videoIdFromPath("/admin/videos/abc-123")).toBe("abc-123");
    expect(videoIdFromPath("/videos/abc-123")).toBe("abc-123");
    expect(videoIdFromPath("/admin/videos")).toBeNull();
  });

  it("detects video providers and extracts YouTube IDs", () => {
    expect(detectVideoProvider("https://youtu.be/dQw4w9WgXcQ")).toBe("youtube");
    expect(extractYouTubeId("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=30")).toBe("dQw4w9WgXcQ");
    expect(detectVideoProvider("https://cdn.dsuc.website/demo.mp4")).toBe("html5");
    expect(detectVideoProvider("not-a-url")).toBeNull();
  });

  it("formats and parses cue timestamps", () => {
    expect(formatMs(0)).toBe("00:00.000");
    expect(formatMs(65432)).toBe("01:05.432");
    expect(formatMs(3661005)).toBe("01:01:01.005");
    expect(parseTimeInput("01:05.432")).toBe(65432);
    expect(parseTimeInput("01:01:01,005")).toBe(3661005);
    expect(parseTimeInput("12.5")).toBe(12500);
    expect(parseTimeInput("bad")).toBeNull();
  });
});

describe("Admin Video & Subtitle API client (mock integration)", () => {
  beforeEach(() => {
    resetMockAdminSubtitles();
  });

  it("lists videos, filters by provider & query, and upserts/resolves by (provider, external_id)", async () => {
    const all = await api.listVideos();
    expect(all.items.length).toBeGreaterThanOrEqual(3);

    const html5Only = await api.listVideos({ provider: "html5" });
    expect(html5Only.items.every((v) => v.provider === "html5")).toBe(true);

    const created = await api.upsertVideo({
      source_url: "https://youtu.be/abcdefghijk",
      title: "New Workshop Video",
      duration_seconds: 300,
    });
    expect(created.provider).toBe("youtube");
    expect(created.external_id).toBe("abcdefghijk");

    // Resolve existing by same (provider, external_id)
    const resolved = await api.upsertVideo({
      source_url: "https://www.youtube.com/watch?v=abcdefghijk",
      title: "Different Title Ignored On Resolve",
    });
    expect(resolved.id).toBe(created.id);
  });

  it("blocks deleting a referenced video with 409 record_in_use and allows deleting unreferenced video", async () => {
    const list = await api.listVideos();
    const usedVideo = list.items.find((v) => (v.usage_count ?? 0) > 0)!;
    const unusedVideo = list.items.find((v) => (v.usage_count ?? 0) === 0)!;

    await expect(api.deleteVideo(usedVideo.id)).rejects.toMatchObject({
      status: 409,
      code: "record_in_use",
    });

    await api.deleteVideo(unusedVideo.id);
    await expect(api.getVideo(unusedVideo.id)).rejects.toMatchObject({ status: 404 });
  });

  it("enforces optimistic locking (base_updated_at -> 409 write_conflict)", async () => {
    const list = await api.listVideos();
    const video = list.items[0];
    const track = await api.getTrack(video.id, "vi");

    // Valid patch advances updated_at
    const patched = await api.patchTrack(video.id, "vi", {
      base_updated_at: track.updated_at,
      label: "Tiếng Việt (Updated)",
    });
    expect(patched.label).toBe("Tiếng Việt (Updated)");

    // Reusing stale base_updated_at throws 409 write_conflict
    await expect(
      api.patchTrack(video.id, "vi", {
        base_updated_at: "2020-01-01T00:00:00.000Z",
        label: "Stale Write",
      }),
    ).rejects.toSatisfy((e: unknown) => e instanceof ApiError && e.status === 409 && e.code === "write_conflict");
  });

  it("supports shift_ms and rejects negative start_ms with 422 invalid_shift", async () => {
    const list = await api.listVideos();
    const video = list.items[0];
    const track = await api.getTrack(video.id, "vi");
    const firstStart = track.cues[0].start_ms;

    const shifted = await api.patchTrack(video.id, "vi", {
      base_updated_at: track.updated_at,
      shift_ms: 500,
    });
    const afterPos = await api.getTrack(video.id, "vi");
    expect(afterPos.cues[0].start_ms).toBe(firstStart + 500);

    await expect(
      api.patchTrack(video.id, "vi", {
        base_updated_at: shifted.updated_at,
        shift_ms: -5000,
      }),
    ).rejects.toMatchObject({ status: 422, code: "invalid_shift" });
  });

  it("validates, publishes, paginates revisions, and rolls back with sync_draft", async () => {
    const list = await api.listVideos();
    const video = list.items[0];
    const initial = await api.getTrack(video.id, "vi");

    // Import 5 cues via SRT
    const srt = [
      "1\n00:00:00,000 --> 00:00:02,000\nCue one",
      "2\n00:00:02,000 --> 00:00:04,000\nCue two",
      "3\n00:00:04,000 --> 00:00:06,000\nCue three",
      "4\n00:00:06,000 --> 00:00:08,000\nCue four",
      "5\n00:00:08,000 --> 00:00:10,000\nCue five",
    ].join("\n\n");

    const imported = await api.putTrack(video.id, "vi", {
      raw_content: srt,
      format: "srt",
      base_updated_at: initial.updated_at,
    });
    expect(imported.draft_cue_count).toBe(5);

    const report = await api.validateTrack(video.id, "vi");
    expect(report.valid).toBe(true);
    expect(report.cue_count).toBe(5);

    const published = await api.publishTrack(video.id, "vi", {
      base_updated_at: imported.updated_at,
      change_note: "Publish 5 cues",
    });
    expect(published.version).toBe(initial.latest_version + 1);

    const revs = await api.listRevisions(video.id, "vi");
    expect(revs.items[0].version).toBe(published.version);
    expect(revs.items[0].is_published).toBe(true);

    // Paginate revision cues
    const page1 = await api.getRevision(video.id, "vi", published.version, { offset: 0, limit: 2 });
    const page2 = await api.getRevision(video.id, "vi", published.version, { offset: 2, limit: 2 });
    expect(page1.cues).toHaveLength(2);
    expect(page2.cues).toHaveLength(2);
    expect(page1.cues[0].text).toBe("Cue one");
    expect(page2.cues[0].text).toBe("Cue three");

    // Rollback to v1 with sync_draft: true
    const rb = await api.rollbackTrack(video.id, "vi", {
      target_version: 1,
      sync_draft: true,
      change_note: "Revert to v1",
    });
    expect(rb.version).toBe(published.version + 1);
    expect(rb.rolled_back_from_version).toBe(1);
    expect(rb.sync_draft).toBe(true);

    const afterRb = await api.getTrack(video.id, "vi");
    expect(afterRb.pending_changes).toBe(false);
    expect(afterRb.cues.length).toBe(3); // v1 had 3 cues
  });
});

describe("VideoEditor & ReadingEditor lesson-content validation", () => {
  it("validates VideoDraft start_seconds/end_seconds and preserves backward compatibility", () => {
    const legacy: VideoDraft = {
      type: "video",
      video_url: "https://youtu.be/dQw4w9WgXcQ",
      poster_url: "",
      summary: "",
      resources: [],
    };
    expect(contentProblems(legacy)).toEqual([]);
    expect(serializeContent(legacy)).toEqual({
      type: "video",
      video_url: "https://youtu.be/dQw4w9WgXcQ",
      resources: [],
    });

    const badRange: VideoDraft = {
      ...legacy,
      video_asset_id: "11111111-1111-4111-8111-111111111101",
      start_seconds: 120,
      end_seconds: 90,
    };
    const probs = contentProblems(badRange);
    expect(probs.some((p) => p.field === "end_seconds")).toBe(true);

    const goodRange: VideoDraft = { ...badRange, end_seconds: 180 };
    expect(contentProblems(goodRange)).toEqual([]);
    expect(serializeContent(goodRange)).toMatchObject({
      video_asset_id: "11111111-1111-4111-8111-111111111101",
      start_seconds: 120,
      end_seconds: 180,
    });
  });

  it("validates ReadingDraft media[] (<= 6 items, slug regex, unique slug, no .svg poster, time range)", () => {
    const makeMedia = (i: number, overrides?: Partial<ReadingMediaDraft>): ReadingMediaDraft => ({
      id: `clip-${i}`,
      title: `Clip ${i}`,
      video_asset_id: null,
      video_url: "https://cdn.dsuc.website/demo.mp4",
      poster_url: "https://cdn.dsuc.website/poster.jpg",
      start_seconds: 0,
      end_seconds: 60,
      ...overrides,
    });

    // 7 items exceeds limit of 6
    const tooMany: ReadingDraft = {
      type: "reading",
      markdown: "## Hello",
      files: [],
      media: Array.from({ length: 7 }, (_, i) => makeMedia(i + 1)),
    };
    expect(contentProblems(tooMany).some((p) => p.field === "media")).toBe(true);

    // Invalid slug + duplicate slug + .svg poster + bad time range
    const invalid: ReadingDraft = {
      type: "reading",
      markdown: "## Hello",
      files: [],
      media: [
        makeMedia(1, { id: "Bad Slug!" }),
        makeMedia(2, { id: "dup-id", poster_url: "https://cdn.dsuc.website/evil.svg" }),
        makeMedia(3, { id: "dup-id", start_seconds: 50, end_seconds: 50 }),
      ],
    };
    const probs = contentProblems(invalid);
    expect(probs.some((p) => p.field === "media.0.id")).toBe(true);
    expect(probs.some((p) => p.field === "media.1.poster_url")).toBe(true);
    expect(probs.some((p) => p.field === "media.2.id")).toBe(true);
    expect(probs.some((p) => p.field === "media.2.end_seconds")).toBe(true);

    // Valid media round-trip parse & serialize
    const valid: ReadingDraft = {
      type: "reading",
      markdown: "## Hello\n\n[Demo](#media:clip-1)",
      files: [],
      media: [makeMedia(1, { video_asset_id: "11111111-1111-4111-8111-111111111101" })],
    };
    expect(contentProblems(valid)).toEqual([]);
    const wire = serializeContent(valid);
    const parsed = parseContentDraft("reading", wire) as ReadingDraft;
    expect(parsed.media).toHaveLength(1);
    expect(parsed.media?.[0].id).toBe("clip-1");
    expect(parsed.media?.[0].video_asset_id).toBe("11111111-1111-4111-8111-111111111101");
  });
});
