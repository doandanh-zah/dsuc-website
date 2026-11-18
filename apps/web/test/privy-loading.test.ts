import { describe, expect, it } from "vitest";
import { privyLoadPlan } from "@/lib/auth/privy-loading";

describe("privyLoadPlan", () => {
  it("waits while hydrating (stored session unknown)", () => {
    expect(privyLoadPlan("/", null)).toEqual({ guestOnLanding: false, eager: false });
    expect(privyLoadPlan("/academy", null)).toEqual({ guestOnLanding: false, eager: false });
  });

  it("defers the SDK for a guest on the landing", () => {
    expect(privyLoadPlan("/", false)).toEqual({ guestOnLanding: true, eager: false });
  });

  it("loads right away for a stored session or any other page", () => {
    expect(privyLoadPlan("/", true)).toEqual({ guestOnLanding: false, eager: true });
    expect(privyLoadPlan("/academy", false)).toEqual({ guestOnLanding: false, eager: true });
    expect(privyLoadPlan("/profile", true)).toEqual({ guestOnLanding: false, eager: true });
  });
});
