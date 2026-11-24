import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { proxy } from "@/proxy";
import {
  SOCIAL_ORIGIN,
  canonicalSocialUrl,
  isInternalSocialPath,
  isSocialHost,
  socialEntryHref,
  socialInternalPath,
  socialPath,
  socialToPublicHref,
  socialUiHref,
} from "@/lib/social-url";
import { canAccessSocial, isSocialApprover, socialAccessLevel } from "@/lib/social/permissions";

const response = (url: string, headers?: HeadersInit) => proxy(new NextRequest(url, { headers }));

describe("canonical Social host routing", () => {
  it.each([
    ["/social", "/"],
    ["/social/", "/"],
    ["/social/plans", "/plans"],
    ["/%73ocial/plans", "/plans"],
    ["/social/plans/p-1?tab=posts", "/plans/p-1?tab=posts"],
    ["/social/calendar?view=week", "/calendar?view=week"],
    ["/social/posts/post-1", "/posts/post-1"],
  ])("redirects public %s to the fixed social origin", (path, expected) => {
    const r = response(`https://dsuc.website${path}`);
    expect(r.status).toBe(308);
    expect(r.headers.get("location")).toBe(`${SOCIAL_ORIGIN}${expected}`);
  });

  it.each([
    ["/", "/social"],
    ["/plans", "/social/plans"],
    ["/plans/p-1", "/social/plan-view"],
    ["/calendar", "/social/calendar"],
    ["/posts", "/social/posts"],
    ["/posts/post-1", "/social/post-view"],
    ["/submit", "/social/submit"],
    ["/approvals", "/social/approvals"],
    ["/agents", "/social/agents"],
    ["/channels", "/social/channels"],
  ])("rewrites social %s to the protected internal route", (path, expected) => {
    const r = response(`https://social.dsuc.website${path}`);
    expect(r.headers.get("x-middleware-rewrite")).toBe(`https://social.dsuc.website${expected}`);
    expect(r.headers.get("location")).toBeNull();
  });

  it("canonicalizes /social/* prefix on the social host in one redirect", () => {
    const r = response("https://social.dsuc.website/social/calendar?view=month");
    expect(r.status).toBe(308);
    expect(r.headers.get("location")).toBe("https://social.dsuc.website/calendar?view=month");
    expect(response(r.headers.get("location")!).headers.get("location")).toBeNull();
  });

  it.each(["/api/upload", "/_next/static/chunk.js", "/dsuc-mark.png", "/robots.txt"])(
    "leaves asset/API request %s alone on social host",
    (path) => {
      const r = response(`https://social.dsuc.website${path}`);
      expect(r.headers.get("x-middleware-next")).toBe("1");
    },
  );

  it("keeps localhost and preview /social/* working without redirect", () => {
    expect(response("http://localhost:3011/social/plans").headers.get("x-middleware-next")).toBe("1");
    expect(response("https://preview.vercel.app/social/agents").headers.get("x-middleware-next")).toBe("1");
    expect(response("https://dsuc.website/socialize").headers.get("x-middleware-next")).toBe("1");
  });

  it("hides internal static view placeholders on social host", () => {
    expect(response("https://social.dsuc.website/plan-view").headers.get("x-middleware-rewrite")).toBe(
      "https://social.dsuc.website/social/__missing-route",
    );
    expect(response("https://social.dsuc.website/post-view").headers.get("x-middleware-rewrite")).toBe(
      "https://social.dsuc.website/social/__missing-route",
    );
  });

  it("supports social.localhost without redirecting to production", () => {
    expect(response("http://social.localhost:3011/plans").headers.get("x-middleware-rewrite")).toBe(
      "http://social.localhost:3011/social/plans",
    );
    expect(response("http://social.localhost:3011/social/plans").headers.get("location")).toBe(
      "http://social.localhost:3011/plans",
    );
  });

  it("ignores forged forwarded hosts and encoded slashes", () => {
    const r = response("https://dsuc.website/social/%2F%2Fevil.test", { "x-forwarded-host": "evil.test" });
    expect(new URL(r.headers.get("location")!).origin).toBe(SOCIAL_ORIGIN);
    expect(canonicalSocialUrl("/social//evil.test").origin).toBe(SOCIAL_ORIGIN);
    expect(response("https://dsuc.website/plans", { "x-forwarded-host": "social.dsuc.website" }).headers.get("x-middleware-next")).toBe("1");
  });
});

describe("social URL helpers", () => {
  it("normalizes clean and prefixed paths accurately", () => {
    expect(socialPath("/social/calendar?view=week#top")).toBe("/calendar?view=week#top");
    expect(socialPath("/social")).toBe("/");
    expect(socialPath("/socialize")).toBe("/socialize");
    expect(isInternalSocialPath("/social/agents")).toBe(true);
    expect(isInternalSocialPath("/socialize")).toBe(false);
    expect(socialUiHref("/social/plans", "/calendar")).toBe("/plans");
    expect(socialUiHref("/social/plans", "/social/calendar")).toBe("/social/plans");
    expect(socialInternalPath("/")).toBe("/social");
    expect(socialInternalPath("/plans")).toBe("/social/plans");
    expect(socialInternalPath("/social/plans")).toBe("/social/plans");
    expect(isSocialHost("social.dsuc.website")).toBe(true);
    expect(isSocialHost("social.localhost")).toBe(true);
    expect(isSocialHost("social.dsuc.website.evil.test")).toBe(false);
    expect(socialEntryHref("dsuc.website")).toBe(SOCIAL_ORIGIN);
    expect(socialEntryHref("social.dsuc.website")).toBe("/");
    expect(socialEntryHref("localhost")).toBe("/social");
    expect(socialToPublicHref("/", "social.dsuc.website")).toBe("https://dsuc.website/");
    expect(socialToPublicHref("/", "social.localhost", "3011")).toBe("http://localhost:3011/");
    expect(socialToPublicHref("/", "localhost", "3011")).toBe("/");
  });
});

describe("Social permissions (Figma 98:2254)", () => {
  it("grants approver rights to president, vice_president, and media_lead members", () => {
    for (const position of ["president", "vice_president", "media_lead"]) {
      const user = { role: "member" as const, position, department: "media" };
      expect(isSocialApprover(user)).toBe(true);
      expect(canAccessSocial(user)).toBe(true);
      expect(socialAccessLevel(user)).toBe("approver");
    }
  });

  it("grants contributor access (non-approver) to Media members and coreleads", () => {
    const mediaMember = { role: "member" as const, position: null, department: "media" };
    const mediaMemberUpper = { role: "member" as const, position: null, department: "Media" };
    const corelead = { role: "member" as const, position: "corelead", department: "technical" };

    for (const user of [mediaMember, mediaMemberUpper, corelead]) {
      expect(isSocialApprover(user)).toBe(false);
      expect(canAccessSocial(user)).toBe(true);
      expect(socialAccessLevel(user)).toBe("contributor");
    }
  });

  it("denies access to community, mentor, and non-media regular members", () => {
    const denied = [
      null,
      undefined,
      { role: "community" as const, position: null, department: "media" },
      { role: "mentor" as const, position: null, department: "media" },
      { role: "member" as const, position: null, department: "technical" },
      { role: "member" as const, position: null, department: null },
    ];
    for (const user of denied) {
      expect(isSocialApprover(user)).toBe(false);
      expect(canAccessSocial(user)).toBe(false);
      expect(socialAccessLevel(user)).toBe("none");
    }
  });
});
