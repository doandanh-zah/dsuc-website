import { describe, expect, it } from "vitest";
import { hasPrivyOAuthCallback, privyLoadPlan } from "@/lib/auth/privy-loading";

describe("hasPrivyOAuthCallback", () => {
  it("returns false for empty or unrelated query strings", () => {
    expect(hasPrivyOAuthCallback("")).toBe(false);
    expect(hasPrivyOAuthCallback("?ref=twitter&utm_source=x")).toBe(false);
  });

  it("detects Privy OAuth callback parameters", () => {
    expect(hasPrivyOAuthCallback("?privy_oauth_code=abc&privy_oauth_state=xyz")).toBe(true);
    expect(hasPrivyOAuthCallback("?privy_oauth_state=xyz")).toBe(true);
    expect(hasPrivyOAuthCallback("?foo=bar&privy_oauth_provider=google")).toBe(true);
  });
});

describe("privyLoadPlan", () => {
  it("waits while hydrating (stored session unknown)", () => {
    expect(privyLoadPlan("/", null)).toEqual({ guestOnLanding: false, eager: false });
    expect(privyLoadPlan("/", null, "?privy_oauth_code=abc&privy_oauth_state=xyz")).toEqual({
      guestOnLanding: false,
      eager: false,
    });
    expect(privyLoadPlan("/academy", null)).toEqual({ guestOnLanding: false, eager: false });
  });

  it("defers the SDK for a guest on the landing", () => {
    expect(privyLoadPlan("/", false)).toEqual({ guestOnLanding: true, eager: false });
    expect(privyLoadPlan("/", false, "?utm_source=social")).toEqual({ guestOnLanding: true, eager: false });
  });

  it("loads right away on the landing when returning from an OAuth redirect", () => {
    expect(privyLoadPlan("/", false, "?privy_oauth_code=abc&privy_oauth_state=xyz")).toEqual({
      guestOnLanding: false,
      eager: true,
    });
    expect(privyLoadPlan("/", false, "?privy_oauth_state=xyz")).toEqual({
      guestOnLanding: false,
      eager: true,
    });
    expect(privyLoadPlan("/", false, "?privy_oauth_provider=github")).toEqual({
      guestOnLanding: false,
      eager: true,
    });
  });

  it("loads right away for a stored session or any other page", () => {
    expect(privyLoadPlan("/", true)).toEqual({ guestOnLanding: false, eager: true });
    expect(privyLoadPlan("/academy", false)).toEqual({ guestOnLanding: false, eager: true });
    expect(privyLoadPlan("/profile", true)).toEqual({ guestOnLanding: false, eager: true });
  });
});
