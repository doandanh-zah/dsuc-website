import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BADGE_PATHS,
  badgeCounts,
  badgesApi,
  describeCondition,
  draftFromBadge,
  emptyCondition,
  emptyDraft,
  filterBadges,
  hasErrors,
  iconSizeError,
  parseAdminBadge,
  parseBadgeList,
  parseCondition,
  toBadgeInput,
  validateBadge,
  type AdminBadge,
} from "@/lib/admin/badges";
import type { ApiFetch } from "@/lib/api/client";
import { ApiError } from "@/lib/api/errors";
import { MOCK_ME_STORAGE_KEY, mockFetch, type MockIdentity } from "@/lib/api/mock";
import { readMockAudit } from "@/lib/api/mock-admin";
import { auditDiff } from "@/lib/admin/audit";
import { MOCK_BADGE_AWARDS_STORAGE_KEY, readMockAwards } from "@/lib/api/mock-badges";
import { parseBadges } from "@/lib/profile/badges";
import { parseMemberDetail } from "@/lib/members/directory";

const badge = (over: Partial<AdminBadge> = {}): AdminBadge => ({
  id: "b-1",
  name: "Anchor Rookie",
  description: null,
  icon_url: null,
  icon: "code",
  tone: "purple",
  mode: "auto",
  conditions: [{ type: "course_completed", course: "rust-anchor-co-ban" }],
  award_existing: true,
  default_note: null,
  public: true,
  notify: true,
  hidden: false,
  holders_count: 0,
  last_awarded_at: null,
  eligible_count: null,
  created_at: null,
  updated_at: null,
  ...over,
});

describe("badge contract", () => {
  it("encodes ids in paths", () => {
    expect(BADGE_PATHS.one("a/b")).toBe("/admin/badges/a%2Fb");
  });

  it("parses badges and drops what it cannot trust", () => {
    expect(parseAdminBadge({ id: 1, name: "  X  ", mode: "auto", conditions: [{ type: "member_days", days: 30 }, { type: "nope" }] })).toMatchObject({
      id: "1",
      name: "X",
      mode: "auto",
      conditions: [{ type: "member_days", days: 30 }],
      tone: "blue",
      icon: "award",
      public: true,
      hidden: false,
    });
    expect(parseAdminBadge({ id: "x" })).toBeNull();
    // Conditions only count for automatic badges; javascript: icon URLs are dropped.
    expect(parseAdminBadge({ id: "x", name: "Y", mode: "manual", conditions: [{ type: "member_days", days: 3 }], icon_url: "javascript:alert(1)" })).toMatchObject({
      conditions: [],
      icon_url: null,
    });
    expect(parseBadgeList({ items: [{ id: "a", name: "A" }, null, { name: "no id" }] })).toHaveLength(1);
  });

  it("checks each condition kind", () => {
    expect(parseCondition({ type: "final_test_score", course: "c", min_percent: 101 })).toBeNull();
    expect(parseCondition({ type: "final_test_score", course: "c", min_percent: 80 })).toEqual({ type: "final_test_score", course: "c", min_percent: 80 });
    expect(parseCondition({ type: "lessons_completed", count: 0 })).toBeNull();
    expect(parseCondition({ type: "lessons_completed", count: 2.5 })).toBeNull();
    expect(parseCondition({ type: "has_role", role: "community" })).toBeNull();
    expect(parseCondition({ type: "has_role", role: "mentor" })).toEqual({ type: "has_role", role: "mentor" });
    expect(parseCondition({ type: "course_completed", course: " " })).toBeNull();
  });

  it("filters: hidden badges only under “Đang ẩn”, search ignores accents", () => {
    const rows = [
      badge({ id: "1", name: "Anchor Rookie" }),
      badge({ id: "2", name: "Hackathon Finalist", mode: "manual" }),
      badge({ id: "3", name: "Ngày đầu tham gia", hidden: true }),
    ];
    expect(badgeCounts(rows)).toEqual({ all: 2, auto: 1, manual: 1, hidden: 1 });
    expect(filterBadges(rows, "all", "").map((b) => b.id)).toEqual(["1", "2"]);
    expect(filterBadges(rows, "hidden", "ngay dau").map((b) => b.id)).toEqual(["3"]);
    expect(filterBadges(rows, "all", "HACK").map((b) => b.id)).toEqual(["2"]);
  });

  it("validates the form", () => {
    const d = emptyDraft("auto");
    let e = validateBadge(d);
    expect(e.name).toBeTruthy();
    expect(e.condition?.[0]).toBe("Chọn khoá học.");
    d.name = "A".repeat(41);
    expect(validateBadge(d).name).toMatch(/40/);
    d.name = "Builder";
    d.conditions = [{ ...emptyCondition("course_completed"), course: "c1" }, { ...emptyCondition("final_test_score"), course: "c1", value: "0" }];
    e = validateBadge(d);
    expect(e.condition?.[1]).toMatch(/1 đến 100/);
    d.conditions[1].value = "80";
    expect(hasErrors(validateBadge(d))).toBe(false);
    d.conditions.push({ ...emptyCondition("course_completed"), course: "c1" });
    expect(validateBadge(d).conditions).toMatch(/trùng/);
    d.conditions = [];
    expect(validateBadge(d).conditions).toMatch(/ít nhất/);
    // Manual badges need no condition.
    expect(hasErrors(validateBadge({ ...emptyDraft("manual"), name: "Speaker" }))).toBe(false);
  });

  it("builds the request body: numbers, no conditions on a manual badge", () => {
    const d = { ...emptyDraft("auto"), name: " Builder ", description: "  ", conditions: [{ ...emptyCondition("lessons_completed"), value: "12" }] };
    expect(toBadgeInput(d)).toMatchObject({ name: "Builder", description: null, mode: "auto", conditions: [{ type: "lessons_completed", count: 12 }], award_existing: true, default_note: null });
    const m = { ...d, mode: "manual" as const, default_note: " Vào chung kết " };
    expect(toBadgeInput(m)).toMatchObject({ conditions: [], award_existing: false, default_note: "Vào chung kết" });
  });

  it("round-trips a badge through the draft", () => {
    const b = badge({ conditions: [{ type: "final_test_score", course: "c", min_percent: 75 }, { type: "has_role", role: "mentor" }] });
    expect(toBadgeInput(draftFromBadge(b)).conditions).toEqual(b.conditions);
    expect(describeCondition(b.conditions[0], () => "Rust")).toBe("Đạt test cuối khoá Rust ≥ 75%");
  });

  it("accepts square icons of 256 px and up", () => {
    expect(iconSizeError(512, 512)).toBeNull();
    expect(iconSizeError(257, 256)).toBeNull();
    expect(iconSizeError(512, 300)).toMatch(/vuông/);
    expect(iconSizeError(128, 128)).toMatch(/256/);
  });
});

describe("badge mock", () => {
  const admin: MockIdentity = { did: "did:privy:admin" };
  let store: Map<string, string>;
  const api = () => badgesApi(((path, init) => mockFetch(path, init, admin)) as ApiFetch);

  beforeEach(() => {
    store = new Map([[MOCK_ME_STORAGE_KEY, JSON.stringify({ role: "member", position: "president", display_name: "Admin Test", handle: "admintest" })]]);
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("refuses non-admins", async () => {
    store.set(MOCK_ME_STORAGE_KEY, JSON.stringify({ role: "member", position: "media_lead" }));
    await expect(api().list()).rejects.toMatchObject({ status: 403 });
  });

  it("lists seeded badges with holder counts from the awards", async () => {
    const rows = await api().list();
    expect(rows.length).toBeGreaterThanOrEqual(6);
    const anchor = rows.find((b) => b.id === "b-anchor");
    expect(anchor).toMatchObject({ mode: "auto", holders_count: 2 });
    expect(anchor?.conditions).toHaveLength(2);
    expect(rows.find((b) => b.id === "b-speaker")?.holders_count).toBe(0);
  });

  it("creates, edits and deletes with one audit row each", async () => {
    const created = await api().create(toBadgeInput({ ...emptyDraft("manual"), name: "Speaker 2", default_note: "Trình bày" }));
    expect(created).toMatchObject({ name: "Speaker 2", mode: "manual", holders_count: 0, default_note: "Trình bày" });
    expect(readMockAudit()[0]).toMatchObject({ action: "create", table_name: "badges", record_id: created.id, before: null, after: { name: "Speaker 2" } });

    const edited = await api().update(created.id, { public: false, name: "Diễn giả" });
    expect(edited).toMatchObject({ name: "Diễn giả", public: false });
    const row = readMockAudit()[0];
    expect(row).toMatchObject({ action: "update", table_name: "badges", record_id: created.id });
    expect(auditDiff(row.before, row.after).map((c) => c.field)).toEqual(["name", "public"]);
    // Saving without a change writes nothing.
    const before = readMockAudit().length;
    await api().update(created.id, { name: "Diễn giả" });
    expect(readMockAudit()).toHaveLength(before);

    await api().remove(created.id);
    expect(readMockAudit()[0]).toMatchObject({ action: "delete", table_name: "badges", record_id: created.id, after: null });
    await expect(api().get(created.id)).rejects.toMatchObject({ status: 404 });
  });

  it("refuses to delete a badge someone holds (hide it instead)", async () => {
    const err = await api().remove("b-anchor").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 409, code: "badge_has_holders" });
    const hidden = await api().update("b-anchor", { hidden: true });
    expect(hidden).toMatchObject({ hidden: true, holders_count: 2 });
  });

  it("refuses an automatic badge without valid conditions", async () => {
    await expect(api().create({ ...toBadgeInput({ ...emptyDraft("manual"), name: "X" }), mode: "auto", conditions: [] })).rejects.toMatchObject({ status: 400 });
    await expect(api().update("b-builder", { name: "" })).rejects.toMatchObject({ status: 400 });
  });

  it("feeds the Profile list and public profiles from the same store", async () => {
    const mine = parseBadges(await mockFetch("/me/badges", undefined, admin));
    expect(mine.filter((b) => b.earned_at).map((b) => b.id).sort()).toEqual(["b-builder", "b-finalist", "b-first-day"]);

    // Hidden badges disappear for people who do not hold them, stay for holders.
    await api().update("b-speaker", { hidden: true });
    await api().update("b-builder", { hidden: true, name: "Builder (cũ)" });
    const after = parseBadges(await mockFetch("/me/badges", undefined, admin));
    expect(after.some((b) => b.id === "b-speaker")).toBe(false);
    expect(after.find((b) => b.id === "b-builder")?.name).toBe("Builder (cũ)");

    // anhduong = admin user u-duong: badges come from the awards; non-public ones are left out.
    await api().update("b-finalist", { public: false });
    const duong = parseMemberDetail(await mockFetch("/members/anhduong", undefined, admin));
    expect(duong?.badges.map((b) => b.id).sort()).toEqual(["b-anchor", "b-builder", "b-first-day"]);

    // An award written to the store shows up on the member page.
    store.set(
      MOCK_BADGE_AWARDS_STORAGE_KEY,
      JSON.stringify([...readMockAwards(), { id: "aw-x", badge_id: "b-mentor", user_id: "u-duong", awarded_at: new Date().toISOString(), by: null, note: null, revoked: null }]),
    );
    const again = parseMemberDetail(await mockFetch("/members/anhduong", undefined, admin));
    expect(again?.badges.map((b) => b.id)).toContain("b-mentor");
  });
});
