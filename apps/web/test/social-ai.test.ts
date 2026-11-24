import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApiFetch } from "@/lib/api/client";
import { ApiError, apiErrorMessage } from "@/lib/api/errors";
import { draftSocialCaption, suggestSocialSchedule } from "@/lib/social/client";
import {
  loadMockSocialWorkspace,
  mockEmergencyPauseAll,
  mockUpdateAgent,
  resetMockSocialStore,
} from "@/lib/social/mock";

const APPROVER = { name: "Võ Minh Thư", initials: "MT", role_label: "Trưởng ban Media" };
const MEMBER = { name: "Lê Thu Hà", initials: "LH", role_label: "Member · Media" };
const TEST_AUTH = {
  getAccessToken: async () => "test-token",
  onSessionExpired: () => {},
};

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("DSUC Social Phase 2 AI endpoints (mock & real API)", () => {
  beforeEach(() => {
    resetMockSocialStore();
  });

  it("drafts multi-channel caption in mock mode and logs publisher activity", async () => {
    const res = await draftSocialCaption(
      {
        brief: "Recap Workshop Solana Anchor tuần 2, mời sinh viên đăng ký buổi tiếp theo.",
        title: "Recap Workshop Anchor",
        plan_id: "plan-hackathon",
        channels: ["facebook", "x", "instagram", "linkedin"],
      },
      MEMBER,
      undefined,
      true,
    );

    expect(res.caption_shared).toContain("Recap Workshop Anchor");
    expect(res.caption_shared).toContain("lu.ma/dsuc-hackathon-dn");
    expect(res.caption_overrides.x).toBeDefined();
    expect((res.caption_overrides.x ?? "").length).toBeLessThanOrEqual(280);
    expect(res.caption_overrides.instagram).toContain("bio");
    expect(res.caption_overrides.linkedin).toContain("DSUC");
    expect(res.checks.length).toBeGreaterThan(0);
    expect(res.model).toBe("gpt-4.1");

    const publisher = loadMockSocialWorkspace().agents.find((a) => a.id === "publisher");
    expect(publisher?.logs[0]?.text).toContain("soạn caption");
  });

  it("rejects mock draftCaption with 409 agent_paused when publisher or workspace is paused", async () => {
    mockUpdateAgent("publisher", { enabled: false }, APPROVER);
    await expect(
      draftSocialCaption({ brief: "Test brief", channels: ["facebook"] }, MEMBER, undefined, true),
    ).rejects.toMatchObject({ status: 409, code: "agent_paused" });

    resetMockSocialStore();
    mockEmergencyPauseAll("Tạm dừng kiểm tra nội dung", APPROVER);
    await expect(
      draftSocialCaption({ brief: "Test brief", channels: ["facebook"] }, MEMBER, undefined, true),
    ).rejects.toMatchObject({ status: 409, code: "agent_paused" });
  });

  it("suggests a conflict-free schedule slot in mock mode and respects agent pause", async () => {
    const res = await suggestSocialSchedule(
      {
        channels: ["facebook", "instagram"],
        preferred_date: "2026-11-17",
        title: "Recap phần 3",
      },
      MEMBER,
      undefined,
      true,
    );

    expect(res.scheduled_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(res.scheduled_time).toMatch(/^\d{2}:\d{2}$/);
    expect(res.rationale.length).toBeGreaterThan(10);
    expect(res.source).toBe("llm");
    expect(res.model).toBe("gpt-4.1");
    // 2026-11-17 18:00 already has post-recap-p2 on facebook+instagram, so 19:00 and 20:00 conflict (< 4h)
    expect(!(res.scheduled_date === "2026-11-17" && (res.scheduled_time === "19:00" || res.scheduled_time === "20:00"))).toBe(true);

    mockUpdateAgent("scheduler", { enabled: false }, APPROVER);
    await expect(
      suggestSocialSchedule({ channels: ["facebook"] }, MEMBER, undefined, true),
    ).rejects.toMatchObject({ status: 409, code: "agent_paused" });
  });

  it("sends exact POST /social/agents/draft-caption payload in live API mode", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      jsonResponse(200, {
        caption_shared: "Nội dung từ LLM",
        caption_overrides: { x: "Bản ngắn cho X" },
        checks: [{ id: "llm-chk-1", status: "pass", text: "Độ dài đạt chuẩn" }],
        model: "gpt-4.1",
      }),
    );
    const liveFetch = createApiFetch({
      baseUrl: "https://api.dsuc.website",
      mock: false,
      getAuth: () => TEST_AUTH,
      fetch: fetchMock,
    });

    const result = await draftSocialCaption(
      {
        brief: "Giới thiệu buổi chia sẻ Solana",
        title: "  Solana Talk  ",
        plan_id: "11111111-1111-4111-8111-111111111111",
        channels: ["facebook", "x"],
        existing_caption: "   ",
      },
      MEMBER,
      liveFetch,
      false,
    );

    expect(result.caption_shared).toBe("Nội dung từ LLM");
    expect(result.caption_overrides.x).toBe("Bản ngắn cho X");
    expect(result.model).toBe("gpt-4.1");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.dsuc.website/social/agents/draft-caption");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({
      brief: "Giới thiệu buổi chia sẻ Solana",
      title: "Solana Talk",
      plan_id: "11111111-1111-4111-8111-111111111111",
      channels: ["facebook", "x"],
    });
  });

  it("handles 503 llm_not_configured and 409 agent_paused cleanly in live API mode", async () => {
    const fetch503 = vi.fn<typeof fetch>().mockResolvedValueOnce(
      jsonResponse(503, { error: { code: "llm_not_configured", message: "Missing key" } }),
    );
    const client503 = createApiFetch({
      baseUrl: "https://api.dsuc.website",
      mock: false,
      getAuth: () => TEST_AUTH,
      fetch: fetch503,
    });

    await expect(
      draftSocialCaption({ brief: "Brief", channels: ["facebook"] }, MEMBER, client503, false),
    ).rejects.toSatisfy((err: unknown) => {
      expect(err).toBeInstanceOf(ApiError);
      const apiErr = err as ApiError;
      expect(apiErr.status).toBe(503);
      expect(apiErr.code).toBe("llm_not_configured");
      expect(apiErr.message).toContain("SOCIAL_LLM_API_KEY");
      return true;
    });

    const fetch409 = vi.fn<typeof fetch>().mockResolvedValueOnce(
      jsonResponse(409, { error: { code: "agent_paused", message: "Paused" } }),
    );
    const client409 = createApiFetch({
      baseUrl: "https://api.dsuc.website",
      mock: false,
      getAuth: () => TEST_AUTH,
      fetch: fetch409,
    });

    await expect(
      suggestSocialSchedule({ channels: ["facebook"] }, MEMBER, client409, false),
    ).rejects.toSatisfy((err: unknown) => {
      expect(err).toBeInstanceOf(ApiError);
      const apiErr = err as ApiError;
      expect(apiErr.status).toBe(409);
      expect(apiErr.code).toBe("agent_paused");
      expect(apiErr.message).toContain("tạm dừng");
      return true;
    });
  });

  it("sends exact POST /social/agents/suggest-schedule payload and supports deterministic fallback", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      jsonResponse(200, {
        scheduled_date: "2026-11-26",
        scheduled_time: "19:00",
        rationale: "Khung giờ trống gần nhất trong cửa sổ 07:00–22:30.",
        source: "deterministic",
        model: null,
      }),
    );
    const liveFetch = createApiFetch({
      baseUrl: "https://api.dsuc.website",
      mock: false,
      getAuth: () => TEST_AUTH,
      fetch: fetchMock,
    });

    const result = await suggestSocialSchedule(
      {
        channels: ["instagram"],
        preferred_date: "2026-11-26",
        title: "Spotlight",
        plan_id: null,
      },
      MEMBER,
      liveFetch,
      false,
    );

    expect(result.scheduled_date).toBe("2026-11-26");
    expect(result.scheduled_time).toBe("19:00");
    expect(result.source).toBe("deterministic");
    expect(result.model).toBeNull();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.dsuc.website/social/agents/suggest-schedule");
    expect(JSON.parse(String(init?.body))).toEqual({
      channels: ["instagram"],
      preferred_date: "2026-11-26",
      title: "Spotlight",
    });
  });

  it("maps Social Phase 1 & Phase 2 error codes to Vietnamese UI messages", () => {
    expect(apiErrorMessage(503, "llm_not_configured")).toContain("SOCIAL_LLM_API_KEY");
    expect(apiErrorMessage(409, "agent_paused")).toContain("tạm dừng");
    expect(apiErrorMessage(502, "llm_upstream_error")).toContain("LLM");
    expect(apiErrorMessage(403, "approver_only")).toContain("Trưởng ban Media");
    expect(apiErrorMessage(409, "post_locked")).toContain("chỉnh sửa");
    expect(apiErrorMessage(422, "past_time")).toContain("quá khứ");
    expect(apiErrorMessage(422, "outside_window")).toContain("khung giờ");
    expect(apiErrorMessage(422, "invalid_window")).toContain("sau giờ bắt đầu");
  });
});
