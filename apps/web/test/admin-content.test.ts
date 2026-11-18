import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  adminContentApi,
  canShowStat,
  isHttpUrl,
  isSvgUrl,
  MAX_VISIBLE_STATS,
  moveRow,
  nextSortOrder,
  reorderPatches,
  sortRows,
  statusLine,
  validatePartner,
  validateStat,
  type PartnerInput,
  type SiteStatInput,
} from "@/lib/api/admin-content";
import type { ApiFetch } from "@/lib/api/client";
import { MOCK_ME_STORAGE_KEY, mockFetch, type MockIdentity } from "@/lib/api/mock";
import { loadHomeContent } from "@/lib/landing/home-content";

const stat = (over: Partial<SiteStatInput> = {}): SiteStatInput => ({
  value: "120+",
  label_vi: "Thành viên",
  label_en: "Members",
  sort_order: 1,
  visible: true,
  ...over,
});

const partner = (over: Partial<PartnerInput> = {}): PartnerInput => ({
  name: "Superteam Vietnam",
  logo_url: "https://cdn.example.com/st.png",
  url: "https://vn.superteam.fun",
  sort_order: 1,
  visible: true,
  ...over,
});

describe("validateStat", () => {
  it("accepts a short value with a Vietnamese label; the English label is optional", () => {
    expect(validateStat(stat({ label_en: "" }))).toEqual({});
    expect(validateStat(stat({ value: "1.2K" }))).toEqual({});
  });

  it("requires a value of at most 12 characters", () => {
    expect(validateStat(stat({ value: "  " })).value).toBeTruthy();
    expect(validateStat(stat({ value: "123456789012" })).value).toBeUndefined();
    expect(validateStat(stat({ value: "1234567890123" })).value).toBeTruthy();
  });

  it("requires the Vietnamese label and a whole sort order from 1", () => {
    expect(validateStat(stat({ label_vi: "" })).label_vi).toBeTruthy();
    expect(validateStat(stat({ sort_order: 0 })).sort_order).toBeTruthy();
    expect(validateStat(stat({ sort_order: 1.5 })).sort_order).toBeTruthy();
    expect(validateStat(stat({ sort_order: Number.NaN })).sort_order).toBeTruthy();
  });
});

describe("validatePartner", () => {
  it("accepts http(s) URLs", () => {
    expect(validatePartner(partner())).toEqual({});
    expect(validatePartner(partner({ url: "http://example.com" }))).toEqual({});
  });

  it("rejects missing fields and non-http URLs", () => {
    expect(validatePartner(partner({ name: " " })).name).toBeTruthy();
    expect(validatePartner(partner({ logo_url: "" })).logo_url).toBeTruthy();
    expect(validatePartner(partner({ logo_url: "/logo.svg" })).logo_url).toBeTruthy();
    expect(validatePartner(partner({ logo_url: "data:image/png;base64,AAAA" })).logo_url).toBeTruthy();
  });

  it("refuses SVG logos, whatever the case, query or hash", () => {
    for (const url of ["https://cdn.example.com/logo.svg", "https://x.io/a/LOGO.SVG?v=2", "https://x.io/l.svg#top"]) {
      expect(isSvgUrl(url)).toBe(true);
      expect(validatePartner(partner({ logo_url: url })).logo_url).toBe("Không nhận logo SVG. Dùng PNG, JPG hoặc WebP.");
    }
    expect(isSvgUrl("https://x.io/svg/logo.png")).toBe(false);
    expect(isSvgUrl("https://i.ibb.co/abc/logo.webp")).toBe(false);
    expect(validatePartner(partner({ logo_url: "https://x.io/svg/logo.png" })).logo_url).toBeUndefined();
    expect(validatePartner(partner({ url: "javascript:alert(1)" })).url).toBeTruthy();
    expect(validatePartner(partner({ url: "superteam.fun" })).url).toBeTruthy();
  });

  it("isHttpUrl needs a scheme and a host", () => {
    expect(isHttpUrl("https://a.b")).toBe(true);
    expect(isHttpUrl("https://")).toBe(false);
    expect(isHttpUrl("ftp://a.b")).toBe(false);
  });
});

describe("ordering", () => {
  const rows = [
    { id: "a", sort_order: 1 },
    { id: "b", sort_order: 2 },
    { id: "c", sort_order: 3 },
    { id: "d", sort_order: 4 },
  ];
  const ids = (list: { id: string }[]) => list.map((r) => r.id).join("");

  it("sorts by sort_order and keeps incoming order on ties", () => {
    expect(ids(sortRows([{ id: "x", sort_order: 2 }, { id: "y", sort_order: 1 }, { id: "z", sort_order: 2 }]))).toBe("yxz");
  });

  it("moves a row down or up and renumbers from 1", () => {
    const down = moveRow(rows, 0, 2);
    expect(ids(down)).toBe("bcad");
    expect(down.map((r) => r.sort_order)).toEqual([1, 2, 3, 4]);
    expect(ids(moveRow(rows, 3, 0))).toBe("dabc");
  });

  it("clamps the target and ignores a bad source", () => {
    expect(ids(moveRow(rows, 1, 99))).toBe("acdb");
    expect(ids(moveRow(rows, 1, -5))).toBe("bacd");
    expect(ids(moveRow(rows, 9, 0))).toBe("abcd");
  });

  it("does not mutate its input and closes gaps in the numbering", () => {
    const gappy = [{ id: "a", sort_order: 10 }, { id: "b", sort_order: 20 }];
    expect(moveRow(gappy, 0, 0).map((r) => r.sort_order)).toEqual([1, 2]);
    expect(gappy.map((r) => r.sort_order)).toEqual([10, 20]);
  });

  it("patches only the rows whose number changed", () => {
    expect(reorderPatches(rows, moveRow(rows, 0, 1))).toEqual([
      { id: "b", sort_order: 1 },
      { id: "a", sort_order: 2 },
    ]);
    expect(reorderPatches(rows, moveRow(rows, 2, 2))).toEqual([]);
  });

  it("puts a new row after the last one", () => {
    expect(nextSortOrder([])).toBe(1);
    expect(nextSortOrder(rows)).toBe(5);
  });
});

describe("visibility limit and status line", () => {
  const six = Array.from({ length: MAX_VISIBLE_STATS }, (_, i) => ({ id: String(i), sort_order: i + 1, visible: true }));

  it("allows a sixth visible stat but not a seventh", () => {
    expect(canShowStat(six.slice(0, 5), null)).toBe(true);
    expect(canShowStat(six, null)).toBe(false);
    expect(canShowStat([...six, { id: "h", sort_order: 7, visible: false }], "h")).toBe(false);
  });

  it("lets a row that is already visible stay visible", () => {
    expect(canShowStat(six, "3")).toBe(true);
  });

  it("describes what the landing shows", () => {
    const rows = [{ visible: true }, { visible: true }, { visible: true }, { visible: false }];
    expect(statusLine(rows, MAX_VISIBLE_STATS)).toEqual({ live: true, text: "Đang hiện trên trang chủ · 3/4 dòng bật · tối đa 6" });
    expect(statusLine(rows.slice(1))).toEqual({ live: true, text: "Đang hiện trên trang chủ · 2/3 dòng bật" });
    expect(statusLine([{ visible: false }])).toEqual({ live: false, text: "Mục đang ẩn trên trang chủ" });
    expect(statusLine([]).live).toBe(false);
  });
});

describe("mock admin CRUD", () => {
  const admin: MockIdentity = { did: "did:privy:admin" };
  let store: Map<string, string>;
  const asAdmin: ApiFetch = (path, init) => mockFetch(path, init, admin) as never;
  const asGuest: ApiFetch = (path, init) => mockFetch(path, init, null) as never;

  beforeEach(() => {
    store = new Map([[MOCK_ME_STORAGE_KEY, JSON.stringify({ role: "member", position: "president" })]]);
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("round-trips stats: add, edit, reorder, delete, and the landing reads the result", async () => {
    const api = adminContentApi(asAdmin).stats;
    expect(await api.list()).toEqual([]);

    const members = await api.create(stat({ sort_order: 1 }));
    const events = await api.create(stat({ value: "34", label_vi: "Sự kiện", label_en: "Events", sort_order: 2 }));
    const hidden = await api.create(stat({ value: "9", label_vi: "Ẩn", sort_order: 3, visible: false }));
    expect(members.id).toBeTruthy();
    expect(new Set([members.id, events.id, hidden.id]).size).toBe(3);
    expect((await api.list()).map((s) => s.value)).toEqual(["120+", "34", "9"]);

    const edited = await api.update(events.id, { value: "40+" });
    expect(edited).toMatchObject({ id: events.id, value: "40+", label_vi: "Sự kiện" });

    // Drag the second row to the top.
    const before = await api.list();
    for (const patch of reorderPatches(before, moveRow(before, 1, 0))) await api.update(patch.id, { sort_order: patch.sort_order });
    expect((await api.list()).map((s) => s.value)).toEqual(["40+", "120+", "9"]);

    // The landing (public endpoint, no login) sees the visible rows in the new order.
    expect((await loadHomeContent(asGuest)).stats.map((s) => s.value)).toEqual(["40+", "120+"]);

    await api.remove(members.id);
    expect((await api.list()).map((s) => s.value)).toEqual(["40+", "9"]);
    expect((await loadHomeContent(asGuest)).stats.map((s) => s.value)).toEqual(["40+"]);
  });

  it("round-trips partners", async () => {
    const api = adminContentApi(asAdmin).partners;
    const created = await api.create(partner());
    await api.update(created.id, { visible: false });
    expect(await api.list()).toEqual([{ ...partner({ visible: false }), id: created.id }]);
    expect((await loadHomeContent(asGuest)).partners).toEqual([]);
    await api.update(created.id, { visible: true });
    expect((await loadHomeContent(asGuest)).partners.map((p) => p.name)).toEqual(["Superteam Vietnam"]);
    await api.remove(created.id);
    expect(await api.list()).toEqual([]);
  });

  it("answers 404 for an unknown row", async () => {
    const api = adminContentApi(asAdmin).stats;
    await expect(api.update("nope", { value: "1" })).rejects.toMatchObject({ status: 404 });
    await expect(api.remove("nope")).rejects.toMatchObject({ status: 404 });
  });

  it("refuses guests and non-admins", async () => {
    await expect(adminContentApi(asGuest).stats.list()).rejects.toMatchObject({ status: 401 });
    store.set(MOCK_ME_STORAGE_KEY, JSON.stringify({ role: "member", position: "lead" }));
    await expect(adminContentApi(asAdmin).stats.list()).rejects.toMatchObject({ status: 403 });
    await expect(adminContentApi(asAdmin).partners.create(partner())).rejects.toMatchObject({ status: 403 });
  });
});
