import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  dataApi,
  DATA_PATHS,
  fieldKind,
  formRecord,
  initialForm,
  listColumns,
  matchRows,
  parsePage,
  parseSchema,
  shortId,
  validateForm,
  type AdminField,
  type AdminRow,
} from "@/lib/admin/data";
import type { ApiFetch } from "@/lib/api/client";
import { MOCK_ME_STORAGE_KEY, mockFetch, type MockIdentity } from "@/lib/api/mock";
import { readMockAudit } from "@/lib/api/mock-admin";
import { auditDiff } from "@/lib/admin/audit";

const field = (name: string, type: string, over: Partial<AdminField> = {}): AdminField => ({
  name,
  type,
  kind: fieldKind(type),
  required: false,
  editable: true,
  options: null,
  unique: false,
  label: null,
  ...over,
});

describe("admin data contract (contracts/openapi.yaml)", () => {
  it("builds the list path; q and filter are optional extras", () => {
    expect(DATA_PATHS.list("courses")).toBe("/admin/tables/courses?limit=20");
    expect(DATA_PATHS.list("courses", { cursor: "20", q: " rust ", filter: { field: "published", value: "true" } })).toBe(
      "/admin/tables/courses?cursor=20&limit=20&q=rust&filter%5Bpublished%5D=true",
    );
    expect(DATA_PATHS.item("courses", "a/b")).toBe("/admin/tables/courses/a%2Fb");
  });

  it("parses the schema like the contract example, and reads the optional extras", () => {
    const tables = parseSchema({
      tables: [
        { name: "badges", fields: [{ name: "name", type: "string", required: true, editable: true }, { name: "icon", type: "enum", required: true, editable: true }] },
        { name: "x", fields: [{ name: "id", type: "uuid", required: true, editable: false }, { name: "level", type: "enum", required: true, editable: true, options: ["a", ""] }], row_count: 3 },
        { fields: [] },
      ],
    });
    expect(tables.map((t) => t.name)).toEqual(["badges", "x"]);
    expect(tables[0].fields.map((f) => [f.name, f.kind, f.options])).toEqual([
      ["name", "text", null],
      ["icon", "enum", null],
    ]);
    // The id column is shown separately, never as a form field.
    expect(tables[1].fields.map((f) => f.name)).toEqual(["level"]);
    expect(tables[1].fields[0].options).toEqual(["a"]);
    expect(tables[1].row_count).toBe(3);
    expect(parseSchema(null)).toEqual([]);
  });

  it("maps type aliases and drops rows without an id", () => {
    expect([fieldKind("boolean"), fieldKind("timestamp"), fieldKind("jsonb"), fieldKind("weird")]).toEqual(["bool", "datetime", "json", "text"]);
    expect(parsePage({ items: [{ id: 1, a: 2 }, { a: 3 }], next_cursor: "" })).toEqual({ items: [{ id: "1", a: 2 }], next_cursor: null, total: null });
    expect(shortId("3f2a7c10-8e1d-4b2a-9f0e-5d6c2b1a91c0")).toBe("3f2a…91c0");
    expect(shortId("short")).toBe("short");
  });

  it("picks the columns like the design: short fields, unique keys left out when crowded, updated_at last", () => {
    const fields = [
      field("title", "text"),
      field("slug", "text", { unique: true }),
      field("track", "enum"),
      field("level", "enum"),
      field("published", "bool"),
      field("metadata", "json"),
      field("updated_at", "datetime", { editable: false }),
    ];
    expect(listColumns(fields).map((f) => f.name)).toEqual(["title", "track", "level", "published", "updated_at"]);
  });
});

describe("generated form", () => {
  const fields = [
    field("title", "text", { required: true }),
    field("slug", "text", { unique: true }),
    field("level", "enum", { options: ["co_ban", "nang_cao"] }),
    field("minutes", "integer"),
    field("published", "bool"),
    field("metadata", "json"),
    field("updated_at", "datetime", { editable: false }),
  ];
  const row: AdminRow = { id: "r1", title: "A", slug: "a", level: "co_ban", minutes: 10, published: true, metadata: { x: 1 }, updated_at: "2026-11-18T00:00:00Z" };
  const other: AdminRow = { id: "r2", slug: "b" };

  it("round-trips a row and sends only what changed", () => {
    const form = initialForm(fields, row);
    expect(form).toMatchObject({ title: "A", minutes: "10", published: true, metadata: '{"x":1}' });
    expect(formRecord(fields, form, row)).toEqual({});
    expect(formRecord(fields, { ...form, minutes: "12", published: false }, row)).toEqual({ minutes: 12, published: false });
    expect(formRecord(fields, { ...form, slug: " " }, row)).toEqual({ slug: null });
  });

  it("keeps the original course baseline on PATCH, including when it is unchanged or edited", async () => {
    const baseline = "2026-11-18T00:00:00.123Z";
    const courseFields = [field("title", "text"), field("base_updated_at", "text")];
    const course = { id: "course-1", title: "Original", base_updated_at: baseline };
    const form = initialForm(courseFields, course);
    expect(formRecord(courseFields, form, course)).toEqual({});
    expect(formRecord(courseFields, { ...form, base_updated_at: "newer" }, course)).toEqual({});
    const patch = formRecord(courseFields, { ...form, title: "Changed", base_updated_at: "newer" }, course);
    expect(patch).toEqual({ title: "Changed", base_updated_at: baseline });
    const fetcher = vi.fn<ApiFetch>().mockRejectedValue({ status: 409, code: "conflict" });
    await expect(dataApi(fetcher as ApiFetch).update("courses", course.id, patch)).rejects.toMatchObject({ status: 409 });
    expect(JSON.parse(fetcher.mock.calls[0][1]!.body as string)).toEqual(patch);
    expect(fetcher).toHaveBeenCalledOnce();
    expect(formRecord(courseFields, { title: "New", base_updated_at: "forged" }, null)).toEqual({ title: "New" });
  });

  it("creates with every filled editable field, never read-only ones", () => {
    const form = { ...initialForm(fields, null), title: "Mới", metadata: '{"a":[1]}' };
    expect(formRecord(fields, form, null)).toEqual({ title: "Mới", published: false, metadata: { a: [1] } });
  });

  it("checks required, numbers, enum values, JSON syntax and unique (against loaded rows)", () => {
    const form = initialForm(fields, row);
    expect(validateForm(fields, form, [row, other], "r1")).toEqual({});
    const bad = validateForm(fields, { ...form, title: "", minutes: "1.5", level: "x", metadata: "{oops", slug: "b" }, [row, other], "r1");
    expect(Object.keys(bad).sort()).toEqual(["level", "metadata", "minutes", "slug", "title"]);
    expect(bad.slug).toBe("slug này đã tồn tại ở dòng r2.");
  });

  it("searches without accents and filters loaded rows", () => {
    const rows: AdminRow[] = [
      { id: "1", title: "Rust & Anchor cho người mới", published: true },
      { id: "2", title: "Thiết kế sản phẩm", published: false },
    ];
    expect(matchRows(rows, fields, "nguoi moi", null).map((r) => r.id)).toEqual(["1"]);
    expect(matchRows(rows, fields, "", { field: "published", value: "false" }).map((r) => r.id)).toEqual(["2"]);
  });
});

describe("mock /admin/schema and /admin/tables", () => {
  const admin: MockIdentity = { did: "did:privy:admin" };
  let store: Map<string, string>;
  const api = dataApi(((path, init) => mockFetch(path, init, admin)) as ApiFetch);

  beforeEach(() => {
    store = new Map([[MOCK_ME_STORAGE_KEY, JSON.stringify({ role: "member", position: "president" })]]);
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("refuses non-admins and unknown tables", async () => {
    store.set(MOCK_ME_STORAGE_KEY, JSON.stringify({ role: "member", position: "media_lead" }));
    await expect(api.schema()).rejects.toMatchObject({ status: 403 });
    store.set(MOCK_ME_STORAGE_KEY, JSON.stringify({ role: "member", position: "president" }));
    await expect(api.list("users")).rejects.toMatchObject({ status: 404, code: "unknown_table" });
  });

  it("lists with cursor paging, creates, updates, deletes and audits each write", async () => {
    const tables = await api.schema();
    expect(tables.map((t) => t.name)).toContain("courses");
    const first = await api.list("courses", { limit: 2 });
    expect(first.items).toHaveLength(2);
    expect(first.next_cursor).toBe("2");
    expect((await api.list("courses", { cursor: first.next_cursor, limit: 2 })).items[0].id).not.toBe(first.items[0].id);

    const created = await api.create("courses", { title: "Mới", slug: "moi", track: "design", level: "co_ban" });
    expect(created).toMatchObject({ title: "Mới", track: "design" });
    expect(readMockAudit()[0]).toMatchObject({ action: "create", table_name: "courses", record_id: created.id, before: null, after: { title: "Mới" } });

    const updated = await api.update("courses", created.id, { published: true });
    expect(updated.published).toBe(true);
    const row = readMockAudit()[0];
    expect(row).toMatchObject({ action: "update", table_name: "courses" });
    expect(auditDiff(row.before, row.after)).toEqual([{ field: "published", before: null, after: "true" }]);

    await api.remove("courses", created.id);
    expect(readMockAudit()[0]).toMatchObject({ action: "delete", table_name: "courses", after: null });
  });

  it("validates per table like the backend: required, enum, unique, read-only, six visible stats", async () => {
    await expect(api.create("courses", { title: "x" })).rejects.toMatchObject({ status: 422, code: "required_field" });
    await expect(api.create("courses", { title: "x", slug: "x", track: "music", level: "co_ban" })).rejects.toMatchObject({ code: "invalid_enum" });
    await expect(api.create("courses", { title: "x", slug: "rust-anchor-co-ban", track: "developer", level: "co_ban" })).rejects.toMatchObject({
      status: 409,
      code: "unique_violation",
    });
    const [course] = (await api.list("courses")).items;
    await expect(api.update("courses", course.id, { updated_at: "2020-01-01" })).rejects.toMatchObject({ code: "read_only_field" });
    for (let i = 1; i <= 6; i++) await api.create("site_stats", { value: String(i), label_vi: `S${i}`, sort_order: i, visible: true });
    await expect(api.create("site_stats", { value: "7", label_vi: "S7", sort_order: 7, visible: true })).rejects.toMatchObject({ code: "max_visible_stats" });
  });
});
