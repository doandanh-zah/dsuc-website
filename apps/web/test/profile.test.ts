import { afterEach, describe, expect, it, vi } from "vitest";
import { MOCK_ME_STORAGE_KEY, mockFetch } from "@/lib/api/mock";
import { formatBadgeDate, parseBadges } from "@/lib/profile/badges";
import { socialUrl } from "@/lib/profile/links";
import {
  BIO_MAX,
  SKILLS_MAX,
  addSkill,
  formFromMe,
  isDirty,
  patchBody,
  validateProfile,
  type ProfileForm,
} from "@/lib/profile/profile";

afterEach(() => vi.unstubAllGlobals());

const valid = (): ProfileForm => ({
  ...formFromMe(null),
  display_name: "Nguyễn Ánh Dương",
  handle: "anhduong",
  department: "Technical",
});

describe("validateProfile", () => {
  it("accepts a complete form", () => {
    expect(validateProfile(valid())).toEqual({});
  });

  it("checks the handle pattern", () => {
    for (const handle of ["ab", "Anh-Duong", "a".repeat(21), "anh dương"]) {
      expect(validateProfile({ ...valid(), handle: handle.replace("A", "A") }).handle, handle).toBeDefined();
    }
    expect(validateProfile({ ...valid(), handle: "anh_duong_22" }).handle).toBeUndefined();
  });

  it("limits the bio to 160 characters, counting Vietnamese letters once", () => {
    expect(validateProfile({ ...valid(), bio: "ữ".repeat(BIO_MAX) }).bio).toBeUndefined();
    expect(validateProfile({ ...valid(), bio: "a".repeat(BIO_MAX + 1) }).bio).toBeDefined();
  });

  it("validates links as URL or handle", () => {
    const socials = { x: "@anhduong", github: "github.com/anhduong", telegram: "javascript:alert(1)", website: "nope" };
    const errors = validateProfile({ ...valid(), socials });
    expect(errors.x).toBeUndefined();
    expect(errors.github).toBeUndefined();
    expect(errors.telegram).toBeDefined();
    expect(errors.website).toBeDefined();
  });

  it("leaves department validation to the server until public options load", () => {
    expect(validateProfile({ ...valid(), department: "Hacker" }).department).toBeUndefined();
    expect(validateProfile({ ...valid(), department: "Hacker" }, [], "Technical").department).toBeDefined();
  });
});

describe("socialUrl", () => {
  it("builds links from handles and bare domains, only http(s)", () => {
    expect(socialUrl("x", "@anhduong")).toBe("https://x.com/anhduong");
    expect(socialUrl("telegram", "anhduong")).toBe("https://t.me/anhduong");
    expect(socialUrl("website", "anhduong.dev")).toBe("https://anhduong.dev/");
    expect(socialUrl("github", "javascript:alert(1)")).toBeNull();
    expect(socialUrl("website", "")).toBeNull();
  });
});

describe("skills", () => {
  it("adds trimmed, unique skills up to the limit", () => {
    expect(addSkill(["Rust"], "  rust ")).toEqual(["Rust"]);
    expect(addSkill(["Rust"], " Anchor ")).toEqual(["Rust", "Anchor"]);
    const full = Array.from({ length: SKILLS_MAX }, (_, i) => `s${i}`);
    expect(addSkill(full, "more")).toBe(full);
  });
});

describe("patchBody / isDirty", () => {
  it("trims, lowercases the handle and sends empty values as null", () => {
    const body = patchBody({ ...valid(), handle: " AnhDuong ", bio: "  ", socials: { x: "", github: " gh ", telegram: "", website: "" } });
    expect(body).toMatchObject({ handle: "anhduong", bio: null, socials: { x: null, github: "gh" } });
  });

  it("ignores whitespace-only changes", () => {
    const a = valid();
    expect(isDirty({ ...a, display_name: `${a.display_name} ` }, a)).toBe(false);
    expect(isDirty({ ...a, show_wallet: true }, a)).toBe(true);
  });
});

describe("mock PATCH /me", () => {
  const me = { did: "did:privy:x" };
  function stubStorage() {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
    });
    return store;
  }

  it("persists editable fields and rejects role changes", async () => {
    const store = stubStorage();
    const body = JSON.stringify({ display_name: "Dương", bio: "Hi", role: "mentor" });
    await expect(mockFetch("/me", { method: "PATCH", body }, me)).rejects.toMatchObject({ status: 422 });
    await mockFetch("/me", { method: "PATCH", body: JSON.stringify({ display_name: "Dương", bio: "Hi" }) }, me);
    expect(JSON.parse(store.get(MOCK_ME_STORAGE_KEY)!)).toEqual({ display_name: "Dương", bio: "Hi" });
    await expect(mockFetch("/me", undefined, me)).resolves.toMatchObject({ display_name: "Dương", role: "community" });
  });

  it("answers 409 for a handle that belongs to someone else", async () => {
    stubStorage();
    await expect(mockFetch("/me", { method: "PATCH", body: JSON.stringify({ handle: "admin" }) }, me)).rejects.toMatchObject({
      status: 409,
      code: "handle_taken",
    });
  });
});

describe("badges", () => {
  it("puts earned badges first, newest first, and drops malformed rows", () => {
    const rows = parseBadges([
      { id: "a", name: "A", earned_at: null },
      { id: "b", name: "B", earned_at: "2026-01-01T00:00:00Z" },
      { id: "c", name: "C", earned_at: "2026-02-01T00:00:00Z", icon: "rocket" },
      { name: "no id" },
      { id: "d", name: "D", earned_at: "not a date" },
    ]);
    expect(rows.map((r) => r.id)).toEqual(["c", "b", "a", "d"]);
    expect(rows[0].icon).toBe("award");
    expect(rows[3].earned_at).toBeNull();
  });

  it("formats the date as dd.mm.yyyy in Vietnam time", () => {
    expect(formatBadgeDate("2026-10-11T20:00:00Z")).toBe("12.10.2026");
  });
});
