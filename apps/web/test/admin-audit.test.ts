import { describe, expect, it } from "vitest";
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
  DIFF_VALUE_MAX,
  SYSTEM_ACTOR,
  actionLabel,
  actorName,
  auditDiffLines,
  auditFilterQuery,
  auditSince,
  auditSummary,
  auditTime,
  auditToCsv,
  collectAuditPages,
  filterAudit,
  parseAuditPage,
  readAuditFilters,
  recordLabel,
} from "@/lib/admin/audit-view";
import type { AdminAudit } from "@/lib/admin/audit";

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

describe("audit filters (client side)", () => {
  const rows = [
    at("1", { action: "create", table_name: "homepage_stats", created_at: "2026-11-21T00:00:00Z" }),
    at("2", { action: "approve", table_name: "role_requests", created_at: "2026-11-20T00:00:00Z" }),
    at("3", { action: "delete", actor_user_id: null, table_name: "partners", created_at: "2026-10-01T00:00:00Z" }),
  ];
  const now = Date.parse("2026-11-22T00:00:00Z");

  it("reads and writes the URL, leaving defaults out", () => {
    const f = readAuditFilters(new URLSearchParams("kind=role&range=all&actor=system&bogus=1"));
    expect(f).toEqual({ actor: "system", table: null, kind: "role", range: "all" });
    expect(readAuditFilters(new URLSearchParams("kind=nope&range=nope")).range).toBe("7");
    expect(auditFilterQuery({ actor: null, table: null, kind: null, range: "7" })).toBe("");
    expect(auditFilterQuery({ actor: null, table: "users", kind: "create", range: "30" })).toBe("table=users&kind=create&range=30");
  });

  it("filters by kind, table, actor (system = null actor) and time range", () => {
    const all = { actor: null, table: null, kind: null, range: "all" } as const;
    expect(filterAudit(rows, { ...all, kind: "role" }, null).map((r) => r.id)).toEqual(["2"]);
    expect(filterAudit(rows, { ...all, kind: "create" }, null).map((r) => r.id)).toEqual(["1"]);
    expect(filterAudit(rows, { ...all, table: "partners" }, null).map((r) => r.id)).toEqual(["3"]);
    expect(filterAudit(rows, { ...all, actor: SYSTEM_ACTOR }, null).map((r) => r.id)).toEqual(["3"]);
    expect(filterAudit(rows, { ...all, actor: "u-1" }, null).map((r) => r.id)).toEqual(["1", "2"]);
    expect(filterAudit(rows, { ...all, range: "7" }, auditSince("7", now)).map((r) => r.id)).toEqual(["1", "2"]);
    expect(auditSince("all", now)).toBeNull();
  });

  it("keeps only agent rows under the \"Do agent\" chip and reads it back from the URL", () => {
    const all = { actor: null, table: null, kind: null, range: "all" } as const;
    const withAgent = [at("x", {}), at("y", { via_agent: { client_id: "client-1", client_name: "Trợ lý A" } })];
    expect(filterAudit(withAgent, { ...all, kind: "agent" }, null).map((r) => r.id)).toEqual(["y"]);
    expect(readAuditFilters(new URLSearchParams("kind=agent")).kind).toBe("agent");
    expect(auditToCsv(withAgent, new Map())).toContain(",Trợ lý A,");
    expect(actionLabel({ action: "create", table_name: "oauth_grants" })).toBe("Cấp quyền agent");
    expect(actionLabel({ action: "revoke", table_name: "oauth_grants" })).toBe("Thu hồi agent");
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
