import { afterEach, describe, expect, it, vi } from "vitest";
import { mockFetch } from "@/lib/api/mock";
import {
  filtersFromParams,
  filtersToSearch,
  fold,
  membersPath,
  parseMemberDetail,
  parseMembersPage,
  parseProjects,
} from "@/lib/members/directory";

afterEach(() => vi.unstubAllGlobals());
const me = { did: "did:privy:x" };
const noStorage = () => vi.stubGlobal("localStorage", { getItem: () => null });

describe("directory filters", () => {
  it("round-trips the URL and ignores unknown roles", () => {
    const f = filtersFromParams(new URLSearchParams("q=%20rust%20&role=mentor&dept=Media"));
    expect(f).toEqual({ q: "rust", role: "mentor", dept: "Media" });
    expect(filtersToSearch(f)).toBe("?q=rust&role=mentor&dept=Media");
    expect(filtersFromParams(new URLSearchParams("role=community&dept=Hacker"))).toEqual({ q: "", role: null, dept: "Hacker" });
    expect(filtersToSearch({ q: " ", role: null, dept: null })).toBe("");
  });

  it("builds the API path with cursor and limit", () => {
    expect(membersPath({ q: "", role: "member", dept: null }, "8", 8)).toBe("/members?role=member&cursor=8&limit=8");
  });

  it("preserves opaque cursor bytes, including whitespace and empty tokens", () => {
    for (const cursor of [" token +/== ", ""]) {
      const page = parseMembersPage({ items: [], next_cursor: cursor, total: null });
      expect(page.next_cursor).toBe(cursor);
      expect(new URL(membersPath({ q: "", role: null, dept: null }, page.next_cursor), "https://api.example.test").searchParams.get("cursor")).toBe(cursor);
    }
  });

  it("folds Vietnamese for search", () => {
    expect(fold("Đặng Quỳnh Anh")).toBe("dang quynh anh");
  });
});

describe("parsers", () => {
  it("never lets a community user into the directory", () => {
    const page = parseMembersPage({
      items: [
        { id: 1, handle: "a", role: "member", skills: ["Rust", 3] },
        { id: 2, handle: "b", role: "community" },
      ],
      next_cursor: "x",
      total: 2,
    });
    expect(page.items.map((m) => m.handle)).toEqual(["a"]);
    expect(page.items[0].skills).toEqual(["Rust"]);
    expect(parseMemberDetail({ id: 2, handle: "b", role: "community" })).toBeNull();
  });

  it("hides the wallet unless shown, keeps earned badges, sanitises project links", () => {
    const d = parseMemberDetail({
      id: 1,
      handle: "a",
      role: "mentor",
      show_wallet: false,
      solana_address: "addr",
      badges: [
        { id: "b1", name: "A", earned_at: "2026-01-01T00:00:00Z" },
        { id: "b2", name: "B", earned_at: null },
      ],
      projects: [{ id: "p", title: "P", repo_url: "javascript:alert(1)", demo_url: "https://x.dev" }],
    });
    expect(d?.solana_address).toBeNull();
    expect(d?.badges.map((b) => b.id)).toEqual(["b1"]);
    expect(d?.projects[0]).toMatchObject({ repo_url: null, demo_url: "https://x.dev/" });
  });

  it("orders projects by sort_order", () => {
    expect(parseProjects([{ id: "b", title: "B", sort_order: 2 }, { id: "a", title: "A", sort_order: 1 }]).map((p) => p.id)).toEqual(["a", "b"]);
  });
});

describe("mock /members", () => {
  it("keeps a hidden wallet out of the own-projects mock response", async () => {
    const data = new Map([["dsuc.mockMe", JSON.stringify({ handle: "minhkhoa", role: "member" })], ["dsuc.mockProjects", "[]"]]);
    vi.stubGlobal("localStorage", { getItem: (key: string) => data.get(key) ?? null });
    await expect(mockFetch("/members/minhkhoa", undefined, me)).resolves.toMatchObject({ show_wallet: false, solana_address: null, projects: [] });
  });

  it("filters, searches without diacritics and pages with a cursor", async () => {
    noStorage();
    const first = parseMembersPage(await mockFetch("/members?limit=5", undefined, me));
    expect(first.items).toHaveLength(5);
    expect(first.next_cursor).toBe("5");
    expect(first.items.some((m) => !["member", "mentor"].includes(m.role))).toBe(false);
    const mentors = parseMembersPage(await mockFetch("/members?role=mentor", undefined, me));
    expect(mentors.items.every((m) => m.role === "mentor")).toBe(true);
    const search = parseMembersPage(await mockFetch("/members?q=quynh", undefined, me));
    expect(search.items.map((m) => m.handle)).toEqual(["quynhanh"]);
  });

  it("404s for unknown and community handles", async () => {
    noStorage();
    await expect(mockFetch("/members/khachmoi", undefined, me)).rejects.toMatchObject({ status: 404 });
    await expect(mockFetch("/members/nobody", undefined, me)).rejects.toMatchObject({ status: 404 });
    expect(parseMemberDetail(await mockFetch("/members/thuha", undefined, me))?.role).toBe("mentor");
  });

  it("keeps /members/featured working", async () => {
    noStorage();
    await expect(mockFetch("/members/featured", undefined, me)).resolves.toHaveLength(12);
  });
});

describe("handleFromPath", () => {
  it("reads the handle from /members/<handle> only", async () => {
    const { handleFromPath } = await import("@/components/members/member-public");
    expect(handleFromPath("/members/thuha")).toBe("thuha");
    expect(handleFromPath("/members/anh%5Fduong/")).toBe("anh_duong");
    expect(handleFromPath("/member-view")).toBe("");
    expect(handleFromPath("/members/a/b")).toBe("");
    expect(handleFromPath("/members/%E0%A4")).toBe("");
  });
});
