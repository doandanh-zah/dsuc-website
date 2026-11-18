// Mock for Admin · "Dữ liệu (CRUD)": /admin/schema and /admin/tables/* (contracts/openapi.yaml).
// Rows live in localStorage `dsuc.mockTables` ({ [table]: rows }); site_stats and partners use the
// same keys as the landing and Admin · "Nội dung trang chủ", so edits show up there too.
// The schema also sends the optional extras the screen can use (options, unique, row_count, total).
//
//   localStorage.removeItem("dsuc.mockTables")   // back to the seeded rows

import { ApiError } from "./errors";

export const MOCK_TABLES_STORAGE_KEY = "dsuc.mockTables";

type Field = { name: string; type: string; required: boolean; editable: boolean; options?: string[]; unique?: boolean };

const f = (name: string, type: string, extra: Partial<Field> = {}): Field => ({ name, type, required: false, editable: true, ...extra });

const SCHEMA: Record<string, Field[]> = {
  courses: [
    f("title", "text", { required: true }),
    f("slug", "text", { required: true, unique: true }),
    f("track", "enum", { required: true, options: ["developer", "product", "design"] }),
    f("level", "enum", { required: true, options: ["co_ban", "trung_binh", "nang_cao"] }),
    f("published", "bool"),
    f("duration_minutes", "integer"),
    f("metadata", "json"),
    f("updated_at", "datetime", { editable: false }),
  ],
  lessons: [
    f("title", "text", { required: true }),
    f("course_slug", "text", { required: true }),
    f("kind", "enum", { required: true, options: ["video", "reading", "slide", "quiz", "test"] }),
    f("number", "text", { required: true }),
    f("published", "bool"),
    f("updated_at", "datetime", { editable: false }),
  ],
  tracks: [f("key", "text", { required: true, unique: true }), f("title", "text", { required: true }), f("description", "longtext")],
  badges: [
    f("name", "text", { required: true }),
    f("icon", "enum", { required: true, options: ["award", "star", "flag", "code"] }),
    f("criteria", "longtext"),
  ],
  site_stats: [
    f("value", "text", { required: true }),
    f("label_vi", "text", { required: true }),
    f("label_en", "text"),
    f("sort_order", "integer", { required: true }),
    f("visible", "bool"),
  ],
  partners: [
    f("name", "text", { required: true }),
    f("logo_url", "url", { required: true }),
    f("url", "url", { required: true }),
    f("sort_order", "integer", { required: true }),
    f("visible", "bool"),
  ],
};

/** Tables whose rows live under their own localStorage key (shared with other screens). */
const SHARED_KEYS: Record<string, string> = { site_stats: "dsuc.mockStats", partners: "dsuc.mockPartners" };

const ago = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();

function seed(): Record<string, Record<string, unknown>[]> {
  const course = (id: string, title: string, slug: string, track: string, level: string, published: boolean, h: number) => ({
    id,
    title,
    slug,
    track,
    level,
    published,
    duration_minutes: 480,
    metadata: { tags: [slug.split("-")[0]] },
    updated_at: ago(h),
  });
  return {
    courses: [
      course("3f2a7c10-8e1d-4b2a-9f0e-5d6c2b1a91c0", "Rust & Anchor cho người mới", "rust-anchor-co-ban", "developer", "co_ban", true, 2),
      course("8b10c4d2-1a3f-4e5b-8c7d-9f0a1b2ce2d4", "Solana từ con số 0", "solana-tu-con-so-0", "developer", "co_ban", true, 150),
      course("c7e35a1b-2d4c-4f6e-8a9b-0c1d2e3f0a5f", "Viết dApp với Next.js", "dapp-nextjs", "developer", "trung_binh", false, 200),
      course("1d9b0e2f-3a4b-4c5d-9e6f-7a8b9c0d77aa", "Thiết kế sản phẩm Web3", "thiet-ke-san-pham-web3", "product", "co_ban", true, 390),
      course("5e44d3c2-b1a0-4f9e-8d7c-6b5a4f3ec1b2", "Nghiên cứu người dùng", "nghien-cuu-nguoi-dung", "product", "co_ban", false, 460),
    ],
    lessons: [
      { id: "l-1-1", title: "Cài môi trường Rust", course_slug: "rust-anchor-co-ban", kind: "video", number: "1.1", published: true, updated_at: ago(30) },
      { id: "l-1-2", title: "Tài khoản và chương trình", course_slug: "rust-anchor-co-ban", kind: "reading", number: "1.2", published: true, updated_at: ago(28) },
      { id: "l-1-t", title: "Bài test chương 1", course_slug: "rust-anchor-co-ban", kind: "test", number: "1.T", published: false, updated_at: ago(20) },
    ],
    tracks: [
      { id: "developer", key: "developer", title: "Solana Developer", description: "Lập trình chương trình và dApp." },
      { id: "product", key: "product", title: "Product", description: "Làm sản phẩm Web3." },
      { id: "design", key: "design", title: "Design", description: null },
    ],
    badges: [
      { id: "b-first", name: "Bài đầu tiên", icon: "star", criteria: "Hoàn thành một bài học." },
      { id: "b-hack", name: "Hacker", icon: "code", criteria: "Tham gia một hackathon." },
    ],
  };
}

function readAll(): Record<string, Record<string, unknown>[]> {
  try {
    const raw = globalThis.localStorage?.getItem(MOCK_TABLES_STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) return parsed as Record<string, Record<string, unknown>[]>;
  } catch {
    // fall through
  }
  return seed();
}

function rowsOf(table: string): Record<string, unknown>[] {
  const shared = SHARED_KEYS[table];
  if (shared) {
    try {
      const parsed: unknown = JSON.parse(globalThis.localStorage?.getItem(shared) ?? "[]");
      return Array.isArray(parsed) ? (parsed as Record<string, unknown>[]) : [];
    } catch {
      return [];
    }
  }
  return readAll()[table] ?? [];
}

function saveRows(table: string, rows: Record<string, unknown>[]): void {
  try {
    const shared = SHARED_KEYS[table];
    if (shared) globalThis.localStorage?.setItem(shared, JSON.stringify(rows));
    else globalThis.localStorage?.setItem(MOCK_TABLES_STORAGE_KEY, JSON.stringify({ ...readAll(), [table]: rows }));
  } catch {
    // Storage full or blocked.
  }
}

function body(init: RequestInit | undefined): Record<string, unknown> {
  try {
    const parsed: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : null;
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
  } catch {
    // fall through
  }
  throw new ApiError(400, "bad_request", "Body không hợp lệ (mock).");
}

/** Field checks the backend does per table (422), for the fields in SCHEMA. */
function check(table: string, record: Record<string, unknown>, rows: Record<string, unknown>[], rowId: string | null, partial: boolean): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    const field = SCHEMA[table].find((x) => x.name === key);
    if (!field) throw new ApiError(422, "unknown_field", `Bảng ${table} không có cột ${key}.`);
    if (!field.editable) throw new ApiError(422, "read_only_field", `Cột ${key} chỉ đọc.`);
    if (field.options && value !== null && !field.options.includes(String(value))) throw new ApiError(422, "invalid_enum", `${key}: giá trị không hợp lệ.`);
    if (field.unique && value !== null && rows.some((r) => r.id !== rowId && r[key] === value)) {
      throw new ApiError(409, "unique_violation", `${key} "${String(value)}" đã có ở dòng khác.`);
    }
    out[key] = value;
  }
  if (!partial) {
    for (const field of SCHEMA[table]) {
      if (field.required && field.editable && (out[field.name] === undefined || out[field.name] === null || out[field.name] === "")) {
        throw new ApiError(422, "required_field", `Thiếu cột ${field.name}.`);
      }
    }
  }
  if (table === "site_stats") {
    const merged = rows.map((r) => (r.id === rowId ? { ...r, ...out } : r));
    if (!rowId) merged.push(out);
    if (merged.filter((r) => r.visible === true).length > 6) throw new ApiError(422, "max_visible_stats", "Tối đa 6 số liệu hiện cùng lúc.");
  }
  return out;
}

export type TableChange = { table: string; rowId: string; before: Record<string, unknown> | null; after: Record<string, unknown> | null };

/**
 * /admin/schema and /admin/tables/*; `undefined` when the path is not one of these.
 * `onWrite` receives each change so the caller can write the audit row.
 */
export function mockAdminTables(
  method: string,
  pathname: string,
  params: URLSearchParams,
  init: RequestInit | undefined,
  onWrite: (change: TableChange) => void,
): unknown {
  if (pathname === "/admin/schema" && method === "GET") {
    return { tables: Object.entries(SCHEMA).map(([name, fields]) => ({ name, fields, row_count: rowsOf(name).length })) };
  }
  const match = /^\/admin\/tables\/([^/]+)(?:\/([^/]+))?$/.exec(pathname);
  if (!match) return undefined;
  const table = decodeURIComponent(match[1]);
  if (!SCHEMA[table]) throw new ApiError(404, "unknown_table", `Bảng ${table} không có trong allowlist.`);
  const rowId = match[2] ? decodeURIComponent(match[2]) : null;
  const rows = rowsOf(table);

  if (!rowId) {
    if (method === "GET") {
      const q = (params.get("q") ?? "").trim().toLowerCase();
      const filters = [...params.entries()].filter(([k]) => /^filter\[.+\]$/.test(k)).map(([k, v]) => [k.slice(7, -1), v] as const);
      const matching = rows
        .filter((r) => filters.every(([k, v]) => String(r[k]) === v))
        .filter((r) => !q || Object.values(r).some((v) => typeof v === "string" && v.toLowerCase().includes(q)))
        .sort((a, b) => String(b.updated_at ?? "").localeCompare(String(a.updated_at ?? "")));
      const offset = Math.max(0, Number(params.get("cursor")) || 0);
      const limit = Math.min(100, Math.max(1, Number(params.get("limit")) || 20));
      return { items: matching.slice(offset, offset + limit), next_cursor: offset + limit < matching.length ? String(offset + limit) : null, total: matching.length };
    }
    if (method === "POST") {
      const values = check(table, body(init), rows, null, false);
      const created: Record<string, unknown> = {
        ...values,
        id: globalThis.crypto?.randomUUID?.() ?? `row-${Date.now().toString(36)}`,
        ...(SCHEMA[table].some((x) => x.name === "updated_at") ? { updated_at: new Date().toISOString() } : {}),
      };
      saveRows(table, [...rows, created]);
      onWrite({ table, rowId: String(created.id), before: null, after: created });
      return created;
    }
    return undefined;
  }

  const index = rows.findIndex((r) => String(r.id) === rowId);
  if (index === -1) throw new ApiError(404, "not_found", "Không tìm thấy dòng này (mock).");
  const before = rows[index];
  if (method === "PATCH") {
    const values = check(table, body(init), rows, rowId, true);
    const after: Record<string, unknown> = {
      ...before,
      ...values,
      id: before.id,
      ...("updated_at" in before ? { updated_at: new Date().toISOString() } : {}),
    };
    saveRows(table, rows.map((r, i) => (i === index ? after : r)));
    onWrite({ table, rowId, before, after });
    return after;
  }
  if (method === "DELETE") {
    saveRows(table, rows.filter((_, i) => i !== index));
    onWrite({ table, rowId, before, after: null });
    return null;
  }
  return undefined;
}
