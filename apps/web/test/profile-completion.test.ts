import { describe, expect, it } from "vitest";
import {
  completionForm,
  completionPatch,
  confirmsProfileCompletion,
  isProfileComplete,
  validateCompletion,
} from "@/lib/profile/completion";

const account = { id: "member_1", privy_did: "did:privy:profile_test" };
const complete = {
  ...account,
  display_name: "Nguyễn Ánh Dương",
  handle: "anhduong",
  avatar_url: "https://images.example.test/duong.jpg",
};

describe("profile completion policy", () => {
  it("requires a name, canonical handle and image without requiring an email or membership", () => {
    expect(isProfileComplete({ ...complete, email: null, role: "community", department: null, bio: null })).toBe(true);
    for (const field of ["display_name", "handle", "avatar_url"] as const) {
      expect(isProfileComplete({ ...complete, [field]: null }), field).toBe(false);
      expect(isProfileComplete({ ...complete, [field]: "  " }), field).toBe(false);
    }
  });

  it("fails closed for absent and malformed profile data", () => {
    for (const profile of [null, undefined, [], "member", {}, { ...complete, handle: 123 }, { ...complete, avatar_url: {} }]) {
      expect(isProfileComplete(profile)).toBe(false);
    }
  });

  it("treats existing incomplete accounts exactly like new accounts", () => {
    expect(isProfileComplete({ ...complete, created_at: "2023-01-01T00:00:00Z", handle: null })).toBe(false);
    expect(isProfileComplete({ ...complete, created_at: "2026-11-27T00:00:00Z" })).toBe(true);
  });

  it("does not confuse a display fallback with stored profile data or reject legitimate names", () => {
    expect(isProfileComplete({ ...complete, display_name: null, email: "duong@example.test" })).toBe(false);
    expect(isProfileComplete({ ...complete, display_name: "Unknown" })).toBe(true);
  });

  it("counts Unicode names like the server and rejects invalid Unicode", () => {
    expect(validateCompletion({ ...complete, display_name: "😀".repeat(60) })).toEqual({});
    expect(validateCompletion({ ...complete, display_name: "😀".repeat(61) })).toEqual({ display_name: "too_long" });
    for (const display_name of ["a\u0000b", "a\ud800", "\udc00b"]) {
      expect(validateCompletion({ ...complete, display_name })).toEqual({ display_name: "invalid" });
    }
  });

  it("excludes reserved, short, noncanonical and unsupported handles", () => {
    for (const handle of ["featured", "ab", "x".repeat(21), "ánhduong", "anh-duong", "AnhDuong", " anhduong "]) {
      expect(isProfileComplete({ ...complete, handle }), handle).toBe(false);
    }
    expect(validateCompletion({ ...complete, handle: " AnhDuong " })).toEqual({});
  });

  it("requires an absolute HTTP(S) image URL without credentials", () => {
    for (const avatar_url of ["/avatar.png", "avatar.png", "javascript:alert(1)", "data:image/png;base64,AAAA", "blob:https://example.test/id", "https://user:pass@example.test/a.jpg", "https://"]) {
      expect(isProfileComplete({ ...complete, avatar_url }), avatar_url).toBe(false);
    }
    expect(isProfileComplete({ ...complete, avatar_url: "http://localhost:3452/avatar.jpg" })).toBe(true);
  });
});

describe("completion write confirmation", () => {
  it("writes only required fields and normalizes form values", () => {
    const form = { ...complete, display_name: "  Nguyễn Ánh Dương  ", handle: " AnhDuong ", avatar_url: " https://images.example.test:443/duong.jpg " };
    expect(completionPatch(form)).toEqual({
      display_name: complete.display_name,
      handle: complete.handle,
      avatar_url: complete.avatar_url,
    });
    expect(completionForm({ ...complete, role: "member" })).toEqual({
      display_name: complete.display_name,
      handle: complete.handle,
      avatar_url: complete.avatar_url,
    });
  });

  it("accepts only the same persisted account and submitted values", () => {
    const patch = completionPatch(complete);
    expect(confirmsProfileCompletion(complete, account, patch)).toBe(true);
    for (const response of [null, {}, { ...complete, id: "member_2" }, { ...complete, privy_did: "did:privy:other" }, { ...complete, display_name: null }, { ...complete, handle: "different" }, { ...complete, avatar_url: "https://images.example.test/old.jpg" }]) {
      expect(confirmsProfileCompletion(response, account, patch)).toBe(false);
    }
    expect(confirmsProfileCompletion(complete, { ...account, privy_did: "" }, patch)).toBe(false);
  });
});
