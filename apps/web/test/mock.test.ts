import { afterEach, describe, expect, it, vi } from "vitest";
import { MOCK_ME_STORAGE_KEY, mockFetch, mockMe } from "@/lib/api/mock";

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
