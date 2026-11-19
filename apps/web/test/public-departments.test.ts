import { afterEach, describe, expect, it, vi } from "vitest";
import { createApiFetch } from "@/lib/api/client";
import { mockFetch } from "@/lib/api/mock";
import { filtersFromParams, filtersToSearch, membersPath } from "@/lib/members/directory";
import { parsePublicDepartments, publicDepartmentOptions } from "@/lib/profile/public-departments";
import { formFromMe, patchBody, profileErrorField, validateProfile } from "@/lib/profile/profile";

const row = { key: " R&D/ViEt+01 ", name: "Nghiên cứu", lead_user_id: null, lead: null, member_count: 4 };
afterEach(() => vi.unstubAllGlobals());

describe("public department contract", () => {
  it("keeps keys opaque and strips private lead fields", () => {
    const list = parsePublicDepartments([{ ...row, lead_user_id: "u1", lead: { id: "u1", display_name: "Lead", handle: "lead", avatar_url: null, email: "private@example.test", privy_did: "private" } }]);
    expect(list[0].key).toBe(row.key);
    expect(list[0].lead).toEqual({ id: "u1", display_name: "Lead", handle: "lead", avatar_url: null });
  });
  it("distinguishes an empty list from malformed or incomplete data", () => {
    expect(parsePublicDepartments([])).toEqual([]);
    for (const raw of [{ items: [] }, null, [null], [{ ...row, lead: {} }], [{ ...row, member_count: -1 }], [{ ...row, member_count: 0.5 }], [{ key: "new", name: "New" }], [row, row]]) {
      expect(() => parsePublicDepartments(raw)).toThrow();
    }
  });
  it("keeps a current or removed selection without substituting another department", () => {
    expect(publicDepartmentOptions(null, row.key)).toEqual([{ value: row.key, label: row.key }]);
    expect(publicDepartmentOptions([], row.key)).toEqual([{ value: row.key, label: row.key }]);
    expect(publicDepartmentOptions([row], row.key)).toEqual([{ value: row.key, label: row.name }]);
    const form = { ...formFromMe(null), display_name: "Member", handle: "member", department: row.key };
    expect(validateProfile(form, null, "old")).toEqual({});
    expect(validateProfile(form, [], row.key)).toEqual({});
    expect(validateProfile(form, [], "old").department).toBeDefined();
    expect(validateProfile(form, [row], "old")).toEqual({});
    expect(patchBody(form).department).toBe(row.key);
  });
  it("round-trips unknown department keys and opaque cursors via the correct query names", () => {
    const filters = filtersFromParams(new URLSearchParams({ dept: row.key, role: "mentor" }));
    expect(filters.dept).toBe(row.key);
    expect(new URLSearchParams(filtersToSearch(filters)).get("dept")).toBe(row.key);
    const params = new URL(membersPath(filters, " cursor +/= "), "https://api.example.test").searchParams;
    expect(params.get("dept")).toBe(row.key);
    expect(params.get("cursor")).toBe(" cursor +/= ");
    expect(params.has("department")).toBe(false);
  });
  it("fetches only the public endpoint and preserves permission errors", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json([row]));
    const api = createApiFetch({ baseUrl: "https://api.example.test", getAuth: () => null, fetch });
    expect(parsePublicDepartments(await api("/departments"))).toEqual([row]);
    expect(fetch.mock.calls[0][0]).toBe("https://api.example.test/departments");
    const denied = createApiFetch({ baseUrl: "https://api.example.test", getAuth: () => null, fetch: async () => Response.json({ error: { code: "account_locked", message: "locked" } }, { status: 403 }) });
    await expect(denied("/members")).rejects.toMatchObject({ status: 403, code: "account_locked" });
  });
  it("serves public mock seeds and empty/custom data without exposing private lead data", async () => {
    vi.stubGlobal("localStorage", { getItem: () => null });
    const seeds = await mockFetch("/departments", undefined, null);
    expect(parsePublicDepartments(seeds)).toHaveLength(4);
    vi.stubGlobal("localStorage", { getItem: () => "[]" });
    expect(await mockFetch("/departments", undefined, null)).toEqual([]);
    vi.stubGlobal("localStorage", { getItem: () => JSON.stringify([{ ...row, lead_user_id: "u1", lead: { id: "u1", display_name: "Lead", handle: "lead", avatar_url: null, email: "private@example.test", privy_did: "private" } }]) });
    const custom = await mockFetch("/departments", undefined, null);
    expect(JSON.stringify(custom)).not.toContain("private");
    expect(custom).toMatchObject([{ key: row.key, lead: { email: null } }]);
    expect(parsePublicDepartments(custom)).toHaveLength(1);
  });
});

describe("profile server error field whitelist", () => {
  it("prioritizes a valid field over the legacy code", () => {
    expect(profileErrorField("handle_taken", "department")).toBe("department");
    expect(profileErrorField("invalid", "socials.github")).toBe("github");
    for (const field of ["display_name", "bio", "skills", "avatar_url", "show_wallet", "socials"]) expect(profileErrorField("invalid", field)).toBe(field);
  });
  it("falls back safely for unknown, privileged, inherited and malformed fields", () => {
    for (const field of [null, undefined, 3, {}, "role", "position", "privy_did", "__proto__", "constructor", "socials.unknown"]) {
      expect(profileErrorField("handle_taken", field)).toBe("handle");
      expect(profileErrorField("invalid", field)).toBeNull();
    }
    expect(profileErrorField("toString")).toBeNull();
  });
});
