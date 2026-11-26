import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { isSafeOAuthAuthorizeUrl } from "@/components/social/channels-screen";
import { createApiFetch } from "@/lib/api/client";
import { ApiError, apiErrorMessage } from "@/lib/api/errors";
import {
  completeSocialChannelOAuth,
  runSocialPublisher,
  startSocialChannelOAuth,
} from "@/lib/social/client";
import {
  loadMockSocialWorkspace,
  mockEmergencyPauseAll,
  mockUpdateAgent,
  resetMockSocialStore,
} from "@/lib/social/mock";
import { proxy } from "@/proxy";

const APPROVER = { name: "Võ Minh Thư", initials: "MT", role_label: "Trưởng ban Media" };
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

describe("DSUC Social Phase 3 OAuth & Publisher (live fetch + mock parity)", () => {
  beforeEach(() => {
    resetMockSocialStore();
  });

  it("sends exact POST /social/channels/:key/oauth/start payload in live mode", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      jsonResponse(200, {
        channel: "x",
        authorize_url: "https://x.com/i/oauth2/authorize?client_id=abc&state=sig-1",
        state: "sig-1",
        expires_at: "2026-11-26T06:40:00.000Z",
      }),
    );
    const liveFetch = createApiFetch({
      baseUrl: "https://api.dsuc.website",
      mock: false,
      getAuth: () => TEST_AUTH,
      fetch: fetchMock,
    });

    const res = await startSocialChannelOAuth(
      "x",
      "https://social.dsuc.website/channels/x/callback",
      liveFetch,
      false,
    );

    expect(res.channel).toBe("x");
    expect(res.authorize_url).toBe("https://x.com/i/oauth2/authorize?client_id=abc&state=sig-1");
    expect(res.state).toBe("sig-1");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.dsuc.website/social/channels/x/oauth/start");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({
      redirect_uri: "https://social.dsuc.website/channels/x/callback",
    });
  });

  it("handles 503 oauth_not_configured cleanly in live mode", async () => {
    const fetch503 = vi.fn<typeof fetch>().mockResolvedValueOnce(
      jsonResponse(503, { error: { code: "oauth_not_configured", message: "Missing OAuth env" } }),
    );
    const liveFetch = createApiFetch({
      baseUrl: "https://api.dsuc.website",
      mock: false,
      getAuth: () => TEST_AUTH,
      fetch: fetch503,
    });

    await expect(
      startSocialChannelOAuth("linkedin", "https://social.dsuc.website/channels/linkedin/callback", liveFetch, false),
    ).rejects.toSatisfy((err: unknown) => {
      expect(err).toBeInstanceOf(ApiError);
      const apiErr = err as ApiError;
      expect(apiErr.status).toBe(503);
      expect(apiErr.code).toBe("oauth_not_configured");
      expect(apiErr.message).toContain("OAuth");
      expect(apiErr.message).toContain("kết nối nhanh");
      return true;
    });
  });

  it("sends exact POST /social/channels/:key/oauth/callback payload in live mode", async () => {
    const mockWs = loadMockSocialWorkspace();
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(jsonResponse(200, mockWs));
    const liveFetch = createApiFetch({
      baseUrl: "https://api.dsuc.website",
      mock: false,
      getAuth: () => TEST_AUTH,
      fetch: fetchMock,
    });

    const updated = await completeSocialChannelOAuth(
      "facebook",
      { code: "auth-code-123", state: "signed-state-xyz", account_name: "  DSUC Fanpage  " },
      APPROVER,
      liveFetch,
      false,
    );

    expect(updated.channels.length).toBe(mockWs.channels.length);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.dsuc.website/social/channels/facebook/oauth/callback");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({
      code: "auth-code-123",
      state: "signed-state-xyz",
      account_name: "DSUC Fanpage",
    });
  });

  it("sends exact POST /social/publisher/run payload with defaults and custom options in live mode", async () => {
    const reportBody = {
      skipped_reason: null,
      checked_at: "2026-11-26T06:30:00.000Z",
      processed: 1,
      published: 1,
      failed: 0,
      results: [
        {
          post_id: "post-1",
          title: "Workshop Recap",
          status: "published" as const,
          channels: ["x" as const],
          external_ids: { x: "18999999999" },
          error_message: null,
        },
      ],
    };

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse(200, reportBody))
      .mockResolvedValueOnce(jsonResponse(200, { ...reportBody, skipped_reason: "outside_window", processed: 0, published: 0, results: [] }));
    const liveFetch = createApiFetch({
      baseUrl: "https://api.dsuc.website",
      mock: false,
      getAuth: () => TEST_AUTH,
      fetch: fetchMock,
    });

    const defaultRun = await runSocialPublisher(undefined, APPROVER, liveFetch, false);
    expect(defaultRun.published).toBe(1);
    expect(defaultRun.results[0]?.external_ids.x).toBe("18999999999");
    expect(fetchMock.mock.calls[0][0]).toBe("https://api.dsuc.website/social/publisher/run");
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({
      force_outside_window: true,
      limit: 10,
    });

    const customRun = await runSocialPublisher({ force_outside_window: false, limit: 5 }, APPROVER, liveFetch, false);
    expect(customRun.skipped_reason).toBe("outside_window");
    expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toEqual({
      force_outside_window: false,
      limit: 5,
    });
  });

  it("completes OAuth flow in mock mode, connects channel, and recovers failed posts to scheduled", async () => {
    const startRes = await startSocialChannelOAuth(
      "linkedin",
      "http://localhost:3000/social/channels/linkedin/callback",
      undefined,
      true,
    );
    expect(startRes.channel).toBe("linkedin");
    const parsedUrl = new URL(startRes.authorize_url);
    expect(parsedUrl.origin).toBe("http://localhost:3000");
    expect(parsedUrl.pathname).toBe("/social/channels/linkedin/callback");
    const code = parsedUrl.searchParams.get("code");
    const state = parsedUrl.searchParams.get("state");
    expect(code).toBeTruthy();
    expect(state).toBe(startRes.state);

    const beforeFailed = loadMockSocialWorkspace().posts.filter((p) => p.status === "failed" && p.channels.includes("linkedin"));
    expect(beforeFailed.length).toBeGreaterThan(0);

    const ws = await completeSocialChannelOAuth(
      "linkedin",
      { code: code!, state: state! },
      APPROVER,
      undefined,
      true,
    );
    const linkedin = ws.channels.find((c) => c.key === "linkedin");
    expect(linkedin?.status).toBe("connected");
    expect(linkedin?.token_label).toContain("OAuth");

    for (const prev of beforeFailed) {
      const recovered = ws.posts.find((p) => p.id === prev.id);
      expect(recovered?.status).toBe("scheduled");
      expect(recovered?.error_message).toBeNull();
    }

    await expect(
      completeSocialChannelOAuth("linkedin", { code: "c", state: "expired" }, APPROVER, undefined, true),
    ).rejects.toMatchObject({ status: 422, code: "oauth_state_expired" });

    await expect(
      completeSocialChannelOAuth("linkedin", { code: "c", state: "invalid" }, APPROVER, undefined, true),
    ).rejects.toMatchObject({ status: 422, code: "invalid_oauth_state" });
  });

  it("runs manual publisher in mock mode and respects emergency pause, agent disabled, and limit validation", async () => {
    // Emergency pause skips
    mockEmergencyPauseAll("Kiểm tra nội dung", APPROVER);
    const pausedReport = await runSocialPublisher({ force_outside_window: true, limit: 10 }, APPROVER, undefined, true);
    expect(pausedReport.skipped_reason).toBe("emergency_paused");
    expect(pausedReport.processed).toBe(0);

    // Agent disabled skips when force_outside_window is false
    resetMockSocialStore();
    mockUpdateAgent("publisher", { enabled: false }, APPROVER);
    const disabledReport = await runSocialPublisher({ force_outside_window: false, limit: 10 }, APPROVER, undefined, true);
    expect(disabledReport.skipped_reason).toBe("agent_disabled");

    // Invalid limit rejected
    await expect(
      runSocialPublisher({ force_outside_window: true, limit: 30 }, APPROVER, undefined, true),
    ).rejects.toMatchObject({ status: 422, code: "invalid_limit" });

    // Normal run processes due scheduled posts
    resetMockSocialStore();
    const runReport = await runSocialPublisher({ force_outside_window: true, limit: 10 }, APPROVER, undefined, true);
    expect(runReport.skipped_reason).toBeNull();
    expect(runReport.processed).toBeGreaterThan(0);
    expect(runReport.published + runReport.failed).toBe(runReport.processed);
    expect(runReport.results.length).toBe(runReport.processed);
  });

  it("validates OAuth authorize_url safety", () => {
    expect(isSafeOAuthAuthorizeUrl("https://x.com/i/oauth2/authorize?state=1", "https://social.dsuc.website", false)).toBe(true);
    expect(isSafeOAuthAuthorizeUrl("http://evil.test/phish", "https://social.dsuc.website", false)).toBe(false);
    expect(isSafeOAuthAuthorizeUrl("javascript:alert(1)", "https://social.dsuc.website", true)).toBe(false);
    expect(isSafeOAuthAuthorizeUrl("http://localhost:3000/social/channels/x/callback?code=1", "http://localhost:3000", false)).toBe(false);
    expect(isSafeOAuthAuthorizeUrl("http://localhost:3000/social/channels/x/callback?code=1", "http://localhost:3000", true)).toBe(true);
  });

  it("maps Phase 3 OAuth and publisher error codes to Vietnamese UI messages", () => {
    expect(apiErrorMessage(503, "oauth_not_configured")).toContain("OAuth");
    expect(apiErrorMessage(422, "invalid_oauth_state")).toContain("không hợp lệ");
    expect(apiErrorMessage(422, "oauth_state_expired")).toContain("hết hạn");
    expect(apiErrorMessage(502, "oauth_exchange_failed")).toContain("OAuth");
    expect(apiErrorMessage(503, "encryption_key_missing")).toContain("SOCIAL_TOKEN_ENCRYPTION_KEY");
    expect(apiErrorMessage(503, "encryption_key_invalid")).toContain("mã hóa");
    expect(apiErrorMessage(500, "credentials_corrupt")).toContain("giải mã");
    expect(apiErrorMessage(422, "invalid_limit")).toContain("1 đến 25");
  });
});

describe("DSUC Social Phase 3 OAuth callback routing & security headers", () => {
  const response = (url: string, headers?: HeadersInit) => proxy(new NextRequest(url, { headers }));

  it("rewrites social host /channels/:key/callback to /social/channel-callback with no-store & no-referrer headers", () => {
    const r = response("https://social.dsuc.website/channels/x/callback?code=abc&state=xyz");
    expect(r.headers.get("x-middleware-rewrite")).toBe(
      "https://social.dsuc.website/social/channel-callback?code=abc&state=xyz",
    );
    expect(r.headers.get("cache-control")).toBe("private, no-store, max-age=0");
    expect(r.headers.get("referrer-policy")).toBe("no-referrer");
    expect(r.headers.get("x-robots-tag")).toBe("noindex, nofollow");

    const localSocial = response("http://social.localhost:3000/channels/facebook/callback?code=1&state=2");
    expect(localSocial.headers.get("x-middleware-rewrite")).toBe(
      "http://social.localhost:3000/social/channel-callback?code=1&state=2",
    );
    expect(localSocial.headers.get("cache-control")).toBe("private, no-store, max-age=0");
    expect(localSocial.headers.get("referrer-policy")).toBe("no-referrer");
    expect(localSocial.headers.get("x-robots-tag")).toBe("noindex, nofollow");
  });

  it("hides internal /channel-callback placeholder on social host", () => {
    const r = response("https://social.dsuc.website/channel-callback");
    expect(r.headers.get("x-middleware-rewrite")).toBe("https://social.dsuc.website/social/__missing-route");
  });

  it("applies no-store & no-referrer headers on localhost/preview /social/channels/:key/callback", () => {
    const r = response("http://localhost:3000/social/channels/x/callback?code=1&state=2");
    expect(r.headers.get("x-middleware-next")).toBe("1");
    expect(r.headers.get("cache-control")).toBe("private, no-store, max-age=0");
    expect(r.headers.get("referrer-policy")).toBe("no-referrer");
    expect(r.headers.get("x-robots-tag")).toBe("noindex, nofollow");
  });

  it("redirects public host /social/channels/:key/callback to social origin preserving query", () => {
    const r = response("https://dsuc.website/social/channels/x/callback?code=1&state=2");
    expect(r.status).toBe(308);
    expect(r.headers.get("location")).toBe("https://social.dsuc.website/channels/x/callback?code=1&state=2");
  });
});
