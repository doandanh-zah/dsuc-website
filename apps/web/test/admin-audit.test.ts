import { describe, expect, it, vi } from "vitest";
import { parseAudit } from "@/lib/admin/audit";

const row = { id: "audit-1", actor_user_id: "user-1", action: "award", table_name: "user_badges", record_id: "badge-1", before: null, after: { source: "badge_automation" }, created_at: "2026-11-20T00:00:00Z" };

describe("audit actor contract", () => {
  it("keeps system actions with an explicit null actor and preserves user attribution", () => {
    // Rows from an API without `via_agent` yet parse it as null.
    expect(parseAudit({ ...row, actor_user_id: null })).toEqual({ ...row, actor_user_id: null, via_agent: null });
    expect(parseAudit(row)).toEqual({ ...row, via_agent: null });
  });

  it("reads via_agent (#169 AdminAuditAgent) and drops a malformed one", () => {
    const via_agent = { client_id: "client-1", client_name: "Agent soạn bài" };
    expect(parseAudit({ ...row, via_agent })).toEqual({ ...row, via_agent });
    expect(parseAudit({ ...row, via_agent: { client_id: 7, client_name: " Trợ lý A " } })?.via_agent).toEqual({ client_id: "7", client_name: "Trợ lý A" });
    for (const bad of [null, "x", {}, { client_id: "c-1" }, { client_name: "A" }, { client_id: "", client_name: "A" }]) {
      expect(parseAudit({ ...row, via_agent: bad })).toEqual({ ...row, via_agent: null });
    }
    // The tentative field name from before #169 is not read.
    expect(parseAudit({ ...row, agent: via_agent })?.via_agent).toBeNull();
  });

  it.each([undefined, "", "  ", 123, false, {}])("rejects a missing or malformed actor: %j", (actor) => {
    expect(parseAudit({ ...row, actor_user_id: actor })).toBeNull();
  });
});

import {
  DEFAULT_AUDIT_FILTERS,
  DIFF_VALUE_MAX,
  SYSTEM_ACTOR,
  actionLabel,
  actorName,
  actorOptions,
  auditDiffLines,
  auditFilterQuery,
  auditPath,
  auditSince,
  auditSummary,
  auditTime,
  auditToCsv,
  collectAuditPages,
  filterAudit,
  hasClientOnlyAuditFilter,
  parseAuditPage,
  readAuditFilters,
  recordLabel,
  tableOptions,
  toAuditIsoBound,
  toAuditServerQuery,
} from "@/lib/admin/audit-view";
import type { AdminAudit } from "@/lib/admin/audit";
import { mockAdminFetch } from "@/lib/api/mock-admin";
import type { Me } from "@/lib/api/types";

const base: AdminAudit = { id: "a", actor_user_id: "u-1", action: "update", table_name: "courses", record_id: "c-1", before: null, after: null, created_at: "2026-11-17T03:05:00Z", via_agent: null };
const at = (id: string, patch: Partial<AdminAudit>): AdminAudit => ({ ...base, id, ...patch });
const people = new Map([["u-1", { id: "u-1", display_name: "Nguyễn Ánh Dương", handle: null, email: null, avatar_url: null }]]);

describe("audit page parsing", () => {
  it("keeps valid rows, drops malformed ones and reads the cursor", () => {
    const page = parseAuditPage({ items: [row, { ...row, id: "" }, { ...row, id: "audit-2", actor_user_id: null }], next_cursor: "50" });
    expect(page.items.map((r) => r.id)).toEqual(["audit-1", "audit-2"]);
    expect(page.next_cursor).toBe("50");
    expect(parseAuditPage(null)).toEqual({ items: [], next_cursor: null });
  });

  it("stops on a repeated cursor instead of looping", async () => {
    await expect(collectAuditPages(async () => ({ items: [base], next_cursor: "same" }), 100)).rejects.toThrow();
    const pages: Record<string, { items: AdminAudit[]; next_cursor: string | null }> = { "": { items: [base], next_cursor: "1" }, "1": { items: [at("b", {})], next_cursor: null } };
    expect((await collectAuditPages(async (c) => pages[c ?? ""], 100)).map((r) => r.id)).toEqual(["a", "b"]);
  });
});

describe("audit filters and server query serialization", () => {
  const rows = [
    at("1", { action: "create", table_name: "homepage_stats", created_at: "2026-11-21T00:00:00Z" }),
    at("2", { action: "approve", table_name: "role_requests", created_at: "2026-11-20T00:00:00Z" }),
    at("3", { action: "delete", actor_user_id: null, table_name: "partners", created_at: "2026-10-01T00:00:00Z" }),
  ];
  const now = Date.parse("2026-11-22T00:00:00Z");

  it("reads and writes the URL, leaving defaults out and supporting legacy kind params", () => {
    const f = readAuditFilters(new URLSearchParams("kind=role&range=all&actor=system&bogus=1"));
    expect(f).toEqual({ actor: "system", table: "role_requests", action: null, viaAgent: null, range: "all", since: null, until: null });
    expect(readAuditFilters(new URLSearchParams("kind=nope&range=nope")).range).toBe("7");
    expect(auditFilterQuery(DEFAULT_AUDIT_FILTERS)).toBe("");
    expect(auditFilterQuery({ ...DEFAULT_AUDIT_FILTERS, table: "users", action: "create", viaAgent: "0", range: "30" })).toBe(
      "table=users&action=create&via_agent=0&range=30",
    );
    expect(readAuditFilters(new URLSearchParams("via_agent=1&action=update&since=2026-11-01T09:00&until=2026-11-20T18:30"))).toEqual({
      actor: null,
      table: null,
      action: "update",
      viaAgent: "1",
      range: "custom",
      since: "2026-11-01T09:00",
      until: "2026-11-20T18:30",
    });
  });

  it("serializes all supported server query params and omits system actor", () => {
    const uuid = "550e8400-e29b-41d4-a716-446655440000";
    const query = toAuditServerQuery(
      {
        actor: uuid,
        table: "courses",
        action: "update",
        viaAgent: "1",
        range: "custom",
        since: "2026-11-01T00:00:00Z",
        until: "2026-11-20T23:59:59Z",
      },
      now,
    );
    expect(query).toEqual({
      via_agent: "1",
      actor_user_id: uuid,
      table_name: "courses",
      action: "update",
      since: "2026-11-01T00:00:00.000Z",
      until: "2026-11-20T23:59:59.000Z",
    });

    const path = auditPath("cur-2", query, 25);
    const parsed = new URL(`https://api.dsuc.website${path}`).searchParams;
    expect(parsed.get("cursor")).toBe("cur-2");
    expect(parsed.get("limit")).toBe("25");
    expect(parsed.get("via_agent")).toBe("1");
    expect(parsed.get("actor_user_id")).toBe(uuid);
    expect(parsed.get("table_name")).toBe("courses");
    expect(parsed.get("action")).toBe("update");
    expect(parsed.get("since")).toBe("2026-11-01T00:00:00.000Z");
    expect(parsed.get("until")).toBe("2026-11-20T23:59:59.000Z");

    const directQuery = toAuditServerQuery({ ...DEFAULT_AUDIT_FILTERS, actor: SYSTEM_ACTOR, viaAgent: "0", range: "all" }, now);
    expect(directQuery).toEqual({ via_agent: "0" });
    expect(hasClientOnlyAuditFilter({ ...DEFAULT_AUDIT_FILTERS, actor: SYSTEM_ACTOR })).toBe(true);
    expect(hasClientOnlyAuditFilter({ ...DEFAULT_AUDIT_FILTERS, actor: uuid })).toBe(false);
  });

  it("converts local date/datetime inputs to inclusive ISO 8601 bounds and rejects invalid dates", () => {
    const sinceDate = toAuditIsoBound("2026-11-01", "since");
    const untilDate = toAuditIsoBound("2026-11-01", "until");
    expect(sinceDate).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
    expect(untilDate).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
    expect(Date.parse(untilDate!) - Date.parse(sinceDate!)).toBe(86_399_999);

    const sinceMin = toAuditIsoBound("2026-11-01T10:30", "since");
    const untilMin = toAuditIsoBound("2026-11-01T10:30", "until");
    expect(Date.parse(untilMin!) - Date.parse(sinceMin!)).toBe(59_999);

    expect(toAuditIsoBound("2026-02-31", "since")).toBeNull();
    expect(toAuditIsoBound("not-a-date", "until")).toBeNull();
  });

  it("filters by action, viaAgent, table, actor (system = null actor) and time range", () => {
    const all = { ...DEFAULT_AUDIT_FILTERS, range: "all" } as const;
    expect(filterAudit(rows, { ...all, table: "role_requests" }, null).map((r) => r.id)).toEqual(["2"]);
    expect(filterAudit(rows, { ...all, action: "create" }, null).map((r) => r.id)).toEqual(["1"]);
    expect(filterAudit(rows, { ...all, table: "partners" }, null).map((r) => r.id)).toEqual(["3"]);
    expect(filterAudit(rows, { ...all, actor: SYSTEM_ACTOR }, null).map((r) => r.id)).toEqual(["3"]);
    expect(filterAudit(rows, { ...all, actor: "u-1" }, null).map((r) => r.id)).toEqual(["1", "2"]);
    expect(filterAudit(rows, { ...all, range: "7" }, auditSince("7", now)).map((r) => r.id)).toEqual(["1", "2"]);
    expect(auditSince("all", now)).toBeNull();
  });

  it("supports via_agent=1 and via_agent=0 and legacy kind=agent/direct", () => {
    const all = { ...DEFAULT_AUDIT_FILTERS, range: "all" } as const;
    const withAgent = [at("x", {}), at("y", { via_agent: { client_id: "client-1", client_name: "Trợ lý A" } })];
    expect(filterAudit(withAgent, { ...all, viaAgent: "1" }, null).map((r) => r.id)).toEqual(["y"]);
    expect(filterAudit(withAgent, { ...all, viaAgent: "0" }, null).map((r) => r.id)).toEqual(["x"]);
    expect(readAuditFilters(new URLSearchParams("kind=agent")).viaAgent).toBe("1");
    expect(readAuditFilters(new URLSearchParams("kind=direct")).viaAgent).toBe("0");
    expect(auditToCsv(withAgent, new Map())).toContain(",Trợ lý A,");
    expect(actionLabel({ action: "create", table_name: "oauth_grants" })).toBe("Cấp quyền agent");
    expect(actionLabel({ action: "revoke", table_name: "oauth_grants" })).toBe("Thu hồi agent");
  });

  it("keeps known tables and known users in dropdown options even when filtered", () => {
    expect(tableOptions([], "custom_table")).toContain("courses");
    expect(tableOptions([], "custom_table")).toContain("custom_table");
    expect(actorOptions([], null, people)).toEqual(["u-1"]);
  });
});

describe("mock GET /admin/audit-log server-side filter parity", () => {
  const adminMe: Me = {
    id: "u-khoa",
    privy_did: "did:privy:mock-u-khoa",
    email: "khoa.tran@dut.udn.vn",
    display_name: "Trần Minh Khoa",
    handle: "minhkhoa",
    avatar_url: null,
    socials: null,
    solana_address: null,
    role: "member",
    position: "president",
    department: "Technical",
    title: null,
    bio: null,
    skills: [],
    show_wallet: false,
    member_number: 1,
    created_at: "2025-01-01T00:00:00Z",
  };

  const callMock = (query: string) =>
    mockAdminFetch("GET", "/admin/audit-log", new URLSearchParams(query), undefined, adminMe) as {
      items: AdminAudit[];
      next_cursor: string | null;
    };

  it("filters by via_agent=1 and via_agent=0", () => {
    const agentOnly = callMock("via_agent=1&limit=50");
    expect(agentOnly.items.length).toBeGreaterThan(0);
    expect(agentOnly.items.every((r) => r.via_agent !== null)).toBe(true);

    const directOnly = callMock("via_agent=0&limit=50");
    expect(directOnly.items.length).toBeGreaterThan(0);
    expect(directOnly.items.every((r) => r.via_agent === null)).toBe(true);
  });

  it("filters by actor_user_id, table_name, action, since, until, and paginates with cursor", () => {
    const byActor = callMock("actor_user_id=u-duong&limit=50");
    expect(byActor.items.length).toBeGreaterThan(0);
    expect(byActor.items.every((r) => r.actor_user_id === "u-duong")).toBe(true);

    const byTableAction = callMock("table_name=users&action=lock&limit=50");
    expect(byTableAction.items.length).toBe(1);
    expect(byTableAction.items[0].table_name).toBe("users");
    expect(byTableAction.items[0].action).toBe("lock");

    const fixedNow = Date.parse("2026-11-22T12:00:00.000Z");
    const spy = vi.spyOn(Date, "now").mockReturnValue(fixedNow);
    try {
      const all = callMock("limit=50").items;
      const target = all[2];
      const bounded = callMock(`since=${encodeURIComponent(target.created_at)}&until=${encodeURIComponent(target.created_at)}&limit=50`);
      expect(bounded.items.some((r) => r.id === target.id)).toBe(true);
      expect(bounded.items.every((r) => r.created_at === target.created_at)).toBe(true);
    } finally {
      spy.mockRestore();
    }

    const page1 = callMock("via_agent=0&limit=2");
    expect(page1.items).toHaveLength(2);
    expect(page1.next_cursor).toBe("2");
    const page2 = callMock("via_agent=0&limit=2&cursor=2");
    expect(page2.items.length).toBeGreaterThan(0);
    expect(page2.items.every((r) => !page1.items.some((p) => p.id === r.id))).toBe(true);
  });

  it("rejects invalid via_agent or timestamp query values with 400", () => {
    expect(() => callMock("via_agent=maybe")).toThrow();
    expect(() => callMock("since=2026-11-01")).toThrow();
    expect(() => callMock("until=not-a-timestamp")).toThrow();
  });
});

describe("audit labels", () => {
  it("names system actions 'Hệ thống' and never invents a person", () => {
    expect(actorName(null, people)).toBe("Hệ thống");
    expect(actorName("u-1", people)).toBe("Nguyễn Ánh Dương");
    expect(actorName("0123456789abcdef", people)).toBe("Người dùng 01234567…");
  });

  it("uses the Figma tag labels", () => {
    expect(actionLabel({ action: "approve", table_name: "role_requests" })).toBe("Duyệt role");
    expect(actionLabel({ action: "create", table_name: "x" })).toBe("Tạo");
    expect(actionLabel({ action: "lock", table_name: "users" })).toBe("Khoá");
    expect(actionLabel({ action: "custom", table_name: "x" })).toBe("custom");
  });

  it("summarises each kind of change on one line", () => {
    expect(auditSummary(at("u", { before: { published: false, updated_at: "1" }, after: { published: true, updated_at: "2" } }))).toBe("published: false → true");
    expect(auditSummary(at("c", { action: "create", before: null, after: { id: 4, value: "8", label: "Giải hackathon" } }))).toBe('value "8" · label "Giải hackathon"');
    expect(auditSummary(at("d", { action: "delete", before: { name: "x" }, after: null }))).toBe("đã xoá 1 dòng");
    expect(
      auditSummary(at("r", { action: "approve", table_name: "role_requests", before: { role: "community" }, after: { role: "member", department: "Technical" } })),
    ).toBe("community → member · ban Technical");
    expect(auditSummary(at("long", { before: { bio: "" }, after: { bio: "x".repeat(500) } })).length).toBeLessThanOrEqual(120);
  });

  it("labels the record from its snapshot, the user list or the id", () => {
    expect(recordLabel(at("1", { after: { slug: "rust-anchor", title: "Rust" } }), people)).toBe("rust-anchor");
    expect(recordLabel(at("2", { table_name: "users", record_id: "u-1", after: { role: "member" } }), people)).toBe("Nguyễn Ánh Dương");
    expect(recordLabel(at("3", { record_id: "4", after: { value: "8" } }), people)).toBe("#4");
  });

  it("formats the time as dd.mm HH:mm in Vietnam time", () => {
    expect(auditTime("2026-11-17T03:42:00Z")).toBe("17.11 10:42");
  });
});

describe("audit diff", () => {
  it("shows unchanged keys as context, changed keys as - / + lines", () => {
    expect(auditDiffLines({ title: "A", published: false }, { title: "A", published: true })).toEqual([
      { sign: " ", key: "title", value: '"A"' },
      { sign: "-", key: "published", value: "false" },
      { sign: "+", key: "published", value: "true" },
    ]);
  });

  it("marks every key added on create and removed on delete", () => {
    expect(auditDiffLines(null, { a: 1 })).toEqual([{ sign: "+", key: "a", value: "1" }]);
    expect(auditDiffLines({ a: 1 }, null)).toEqual([{ sign: "-", key: "a", value: "1" }]);
    expect(auditDiffLines({ a: 1 }, { b: 2 }).map((l) => l.sign)).toEqual(["-", "+"]);
  });

  it("keeps markup as plain text and caps long values", () => {
    const [line] = auditDiffLines(null, { note: "<img src=x onerror=alert(1)>" });
    expect(line.value).toBe('"<img src=x onerror=alert(1)>"');
    const [long] = auditDiffLines(null, { blob: "y".repeat(5000) });
    expect([...long.value]).toHaveLength(DIFF_VALUE_MAX);
    expect(long.value.endsWith("…")).toBe(true);
  });

  it("compares nested values by content", () => {
    expect(auditDiffLines({ s: { a: [1] } }, { s: { a: [1] } })).toEqual([{ sign: " ", key: "s", value: '{"a":[1]}' }]);
  });
});

describe("audit CSV", () => {
  it("writes BOM, CRLF, the system actor and guards formula cells", () => {
    const csv = auditToCsv([at("1", { actor_user_id: null, action: "update", record_id: "=HYPERLINK()", before: { v: "a" }, after: { v: "b" } })], people);
    expect(csv.startsWith("﻿Thời gian,")).toBe(true);
    expect(csv).toContain("\r\n");
    expect(csv).toContain("Hệ thống");
    expect(csv).toContain(",'=HYPERLINK(),");
    expect(csv).toContain("v: a → b");
  });
});
