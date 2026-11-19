import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AWARD_PATHS,
  actorLabel,
  awardsToCsv,
  badgeAwardsApi,
  csvCell,
  collectAwardPages,
  parseAwardEvent,
  parseAwardPage,
  recipientsLabel,
  sinceFor,
  validateNote,
  validateRecipients,
  type AwardEvent,
} from "@/lib/admin/badge-awards";
import { badgesApi } from "@/lib/admin/badges";
import type { ApiFetch } from "@/lib/api/client";
import { MOCK_ME_STORAGE_KEY, mockFetch, type MockIdentity } from "@/lib/api/mock";
import { readMockAudit } from "@/lib/api/mock-admin";
import { parseBadges } from "@/lib/profile/badges";
import { parseMemberDetail } from "@/lib/members/directory";

const p = (id: string, display_name: string) => ({ id, display_name, handle: null, email: null, avatar_url: null });

const event = (over: Partial<AwardEvent> = {}): AwardEvent => ({
  id: "e1",
  type: "award",
  at: "2026-11-12T07:02:00.000Z",
  badge: { id: "b1", name: "Hackathon Finalist", icon: "sparkle", icon_url: null, tone: "gold" },
  recipients: [p("u1", "Trần Khoa"), p("u2", "Hà Vy")],
  note: "Vào chung kết",
  actor: { ...p("u-q", "Phạm Quang"), position: "president" },
  ...over,
});

describe("CSV export", () => {
  it("quotes cells with commas, quotes and line breaks", () => {
    expect(csvCell("plain")).toBe("plain");
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell("line1\nline2")).toBe('"line1\nline2"');
    expect(csvCell(null)).toBe("");
  });

  it("neutralises formula injection", () => {
    expect(csvCell("=HYPERLINK(\"http://x\")")).toBe("\"'=HYPERLINK(\"\"http://x\"\")\"");
    expect(csvCell("+1")).toBe("'+1");
    expect(csvCell("-2+3")).toBe("'-2+3");
    expect(csvCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(csvCell("\tcmd")).toBe("'\tcmd");
    expect(csvCell("a=b")).toBe("a=b");
  });

  it("writes a BOM, a header, one row per event, CRLF", () => {
    const csv = awardsToCsv([event(), event({ id: "e2", type: "auto", actor: null, note: "=1+1", recipients: [p("u3", "Lê, Linh")] })], { president: "Chủ nhiệm" });
    expect(csv.startsWith("﻿Thời gian,Loại,Huy hiệu,Người nhận,Ghi chú,Thực hiện bởi\r\n")).toBe(true);
    const lines = csv.slice(1).trimEnd().split("\r\n");
    expect(lines).toHaveLength(3);
    expect(lines[1]).toMatch(/,Trao,Hackathon Finalist,Trần Khoa; Hà Vy,Vào chung kết,Phạm Quang \(Chủ nhiệm\)$/);
    expect(lines[2]).toMatch(/,Tự động,Hackathon Finalist,"Lê, Linh",'=1\+1,Hệ thống$/);
  });
});

describe("award contract", () => {
  it("bounds exports and rejects a repeated cursor", async () => {
    const load = vi.fn().mockResolvedValue({ items: [event()], next_cursor: "same" });
    await expect(collectAwardPages(load, 5000)).rejects.toThrow(/lặp lại trang/);
    expect(load).toHaveBeenCalledTimes(2);
    await expect(collectAwardPages(async () => ({ items: [event(), event()], next_cursor: "more" }), 1)).resolves.toHaveLength(1);
  });

  it("builds paths", () => {
    expect(AWARD_PATHS.history({})).toBe("/admin/badge-awards");
    expect(AWARD_PATHS.history({ type: "revoke", badge: "b/1", cursor: "20" })).toBe("/admin/badge-awards?cursor=20&type=revoke&badge=b%2F1");
    expect(AWARD_PATHS.revoke("a/b")).toBe("/admin/badge-awards/a%2Fb/revoke");
  });

  it("parses events and drops broken rows", () => {
    expect(parseAwardEvent({ ...event(), type: "gift" })).toBeNull();
    expect(parseAwardEvent({ ...event(), actor: null })?.actor).toBeNull();
    expect(parseAwardEvent({ ...event(), badge: { ...event().badge, icon_url: "javascript:x" } })?.badge.icon_url).toBeNull();
    expect(parseAwardPage({ items: [event(), {}], next_cursor: "20" })).toMatchObject({ next_cursor: "20" });
    expect(parseAwardPage({ items: [event(), {}] }).items).toHaveLength(1);
  });

  it("labels people and actors", () => {
    expect(recipientsLabel([p("1", "A"), p("2", "B")])).toBe("A, B");
    expect(recipientsLabel(Array.from({ length: 12 }, (_, i) => p(String(i), `P${i}`)))).toBe("12 người");
    expect(actorLabel(null)).toBe("Hệ thống");
    expect(actorLabel({ ...p("x", "Trần Minh Khoa"), position: "corelead" }, { corelead: "Core lead" })).toBe("Trần Minh Khoa (Core lead)");
  });

  it("requires a note and at least one person", () => {
    expect(validateNote("  ", "award")).toBeTruthy();
    expect(validateNote("", "revoke")).toMatch(/lý do/);
    expect(validateNote("x".repeat(301), "award")).toMatch(/300/);
    expect(validateNote("ok", "award")).toBeUndefined();
    expect(validateRecipients(0)).toBeTruthy();
    expect(validateRecipients(51)).toMatch(/50/);
    expect(validateRecipients(2)).toBeUndefined();
  });

  it("computes the range start", () => {
    const now = new Date("2026-11-18T00:00:00Z");
    expect(sinceFor("30", now)).toBe("2026-10-19T00:00:00.000Z");
    expect(sinceFor("all", now)).toBeNull();
  });
});

describe("award mock", () => {
  const admin: MockIdentity = { did: "did:privy:admin" };
  let store: Map<string, string>;
  const fetcher = ((path, init) => mockFetch(path, init, admin)) as ApiFetch;
  const awards = () => badgeAwardsApi(fetcher);
  const badges = () => badgesApi(fetcher);

  beforeEach(() => {
    store = new Map([[MOCK_ME_STORAGE_KEY, JSON.stringify({ role: "member", position: "president", display_name: "Admin Test" })]]);
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("seeds a history from the awards, newest first", async () => {
    const page = await awards().history({});
    expect(page.items.length).toBeGreaterThan(5);
    expect(page.items.some((e) => e.type === "auto" && e.actor === null)).toBe(true);
    const ats = page.items.map((e) => e.at);
    expect([...ats].sort().reverse()).toEqual(ats);
  });

  it("awards to several people, skips those who hold it, writes history and audit", async () => {
    const result = await awards().award("b-speaker", ["u-linh", "u-son", "mock-user"], "Trình bày Solana 101");
    expect(result.awarded).toEqual(["u-linh", "u-son", "mock-user"]);
    expect(result.event).toMatchObject({ type: "award", note: "Trình bày Solana 101", actor: { position: "president" } });
    expect(result.event?.recipients.map((r) => r.id)).toEqual(["u-linh", "u-son", "mock-user"]);
    expect((await badges().get("b-speaker")).holders_count).toBe(3);
    expect(readMockAudit().filter((a) => a.action === "award" && a.table_name === "user_badges")).toHaveLength(3);

    const again = await awards().award("b-speaker", ["u-linh", "u-ha"], "Lần 2");
    expect(again).toMatchObject({ awarded: ["u-ha"], skipped: ["u-linh"] });

    const history = await awards().history({ badge: "b-speaker" });
    expect(history.items.map((e) => e.note)).toEqual(["Lần 2", "Trình bày Solana 101"]);

    // The signed-in user sees it on their Profile; u-linh (khanhlinh) on the public page.
    const mine = parseBadges(await mockFetch("/me/badges", undefined, admin));
    expect(mine.find((b) => b.id === "b-speaker")?.earned_at).toBeTruthy();
    const linh = parseMemberDetail(await mockFetch("/members/khanhlinh", undefined, admin));
    expect(linh?.badges.map((b) => b.id)).toContain("b-speaker");
  });

  it("refuses hidden badges, missing notes and empty lists", async () => {
    await badges().update("b-speaker", { hidden: true });
    await expect(awards().award("b-speaker", ["u-linh"], "x")).rejects.toMatchObject({ status: 409, code: "badge_hidden" });
    await expect(awards().award("b-mentor", ["u-linh"], "  ")).rejects.toMatchObject({ code: "note_required" });
    await expect(awards().award("b-mentor", [], "x")).rejects.toMatchObject({ code: "no_recipients" });
    await expect(awards().award("b-mentor", ["nobody"], "x")).rejects.toMatchObject({ status: 404 });
  });

  it("revokes one award: a new history row, the profile loses it, a second revoke is refused", async () => {
    const holders = await awards().holders("b-mentor");
    expect(holders.map((h) => h.user.id)).toEqual(["u-son"]);
    const ev = await awards().revoke(holders[0].award_id, "Trao nhầm người");
    expect(ev).toMatchObject({ type: "revoke", note: "Trao nhầm người", recipients: [{ id: "u-son" }] });
    expect(await awards().holders("b-mentor")).toEqual([]);
    expect(readMockAudit()[0]).toMatchObject({ action: "revoke", table_name: "user_badges", record_id: holders[0].award_id, before: { user_id: "u-son" }, after: { revoked: { reason: "Trao nhầm người" } } });
    await expect(awards().revoke(holders[0].award_id, "again")).rejects.toMatchObject({ status: 409, code: "already_revoked" });
    await expect(awards().revoke("aw-b-builder-u-khoa", " ")).rejects.toMatchObject({ code: "reason_required" });

    const revokes = await awards().history({ type: "revoke" });
    expect(revokes.items).toHaveLength(1);
    // The original award row is still there: history is append-only.
    const all = await awards().history({ badge: "b-mentor" });
    expect(all.items.map((e) => e.type)).toEqual(["revoke", "award"]);

    // Once nobody holds it, the badge can be deleted.
    await badges().remove("b-mentor");
  });

  it("pages with a cursor and filters by time", async () => {
    for (let i = 0; i < 3; i++) await awards().award("b-finalist", [["u-khoa", "u-ha", "u-linh"][i]], `Đợt ${i}`);
    const first = await awards().history({});
    const total = first.items.length + (first.next_cursor ? (await awards().history({ cursor: first.next_cursor })).items.length : 0);
    expect(total).toBeGreaterThanOrEqual(17);
    const recent = await awards().history({ since: new Date(Date.now() - 3_600_000).toISOString() });
    expect(recent.items.every((e) => Date.parse(e.at) >= Date.now() - 3_600_000 - 1000)).toBe(true);
    expect(recent.items.filter((e) => e.badge.id === "b-finalist")).toHaveLength(3);
  });
});
