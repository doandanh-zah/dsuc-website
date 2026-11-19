import { afterEach, describe, expect, it, vi } from "vitest";
import {
  MOCK_ME_STORAGE_KEY,
  MOCK_PARTNERS_STORAGE_KEY,
  MOCK_STATS_STORAGE_KEY,
  mockFetch,
  mockMe,
} from "@/lib/api/mock";

afterEach(() => vi.unstubAllGlobals());

describe("mock /me", () => {
  it("applies role/position overrides from localStorage", async () => {
    const store = new Map([[MOCK_ME_STORAGE_KEY, JSON.stringify({ role: "member", position: "president" })]]);
    vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null });
    await expect(mockFetch("/me", undefined, { did: "did:privy:x" })).resolves.toMatchObject({
      privy_did: "did:privy:x",
      role: "member",
      position: "president",
    });
  });

  it("ignores broken localStorage JSON", () => {
    vi.stubGlobal("localStorage", { getItem: () => "{not json" });
    expect(mockMe({ did: "d" }).role).toBe("community");
  });

  it("rejects unknown endpoints and anonymous /me", async () => {
    await expect(mockFetch("/nope", undefined, { did: "d" })).rejects.toMatchObject({ status: 404 });
    await expect(mockFetch("/me", undefined, null)).rejects.toMatchObject({ status: 401 });
  });
});

describe("mock public homepage content", () => {
  it("returns empty lists by default, without an identity", async () => {
    await expect(mockFetch("/public/stats", undefined, null)).resolves.toEqual([]);
    await expect(mockFetch("/public/partners", undefined, null)).resolves.toEqual([]);
  });

  it("serves rows stored in localStorage", async () => {
    const stats = [{ id: "1", value: "120+", label_vi: "Thành viên", label_en: "Members", sort_order: 1, visible: true }];
    const partners = [{ id: "p", name: "Superteam", logo_url: "/logo.png", url: "https://superteam.fun", sort_order: 1, visible: true }];
    const store = new Map([
      [MOCK_STATS_STORAGE_KEY, JSON.stringify(stats)],
      [MOCK_PARTNERS_STORAGE_KEY, JSON.stringify(partners)],
    ]);
    vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null });
    await expect(mockFetch("/public/stats", undefined, null)).resolves.toEqual(stats);
    await expect(mockFetch("/public/partners/", undefined, null)).resolves.toEqual(partners.map((p) => ({ ...p, logo_url: "https://dsuc.website/logo.png" })));
  });

  it("falls back to an empty list on broken or non-array overrides", async () => {
    const store = new Map([
      [MOCK_STATS_STORAGE_KEY, "{not json"],
      [MOCK_PARTNERS_STORAGE_KEY, JSON.stringify({ id: "x" })],
    ]);
    vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null });
    await expect(mockFetch("/public/stats", undefined, null)).resolves.toEqual([]);
    await expect(mockFetch("/public/partners", undefined, null)).resolves.toEqual([]);
  });
});
