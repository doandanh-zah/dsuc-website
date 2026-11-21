// Departments ("ban") managed in Admin · "Người dùng & ban". The API owns the list;
// loading, an empty response and an error never substitute local department rows.
//
//   GET    /admin/departments          -> Department[]   (display order)
//   POST   /admin/departments          body: { name }                     -> Department (server makes the key)
//   PATCH  /admin/departments/:key     body: { name?, lead_user_id? }     -> Department
//   DELETE /admin/departments/:key     -> 204; 409 `department_not_empty` while it has members
//
// Server rules:
// - the lead must be a member (role "member") of that department (400 `lead_not_in_department`);
//   a lead who leaves the department or stops being a member is no longer its lead;
// - Media: being its lead ⇔ position `media_lead` (DECISIONS 2026-11-17, Social approvals). The
//   server keeps both in step: setting the Media lead gives that user `media_lead` and takes it
//   from the previous one; giving someone `media_lead` makes them the Media lead. A user holding an
//   admin position cannot be the Media lead (409 `lead_has_admin_position`; position is one value);
// - names are unique, 1–40 characters (409 `department_exists`);
// - every write adds an audit row (`department.create` / `department.update` / `department.delete`).

import type { ApiFetch } from "@/lib/api/client";
import { isRecord, parsePerson, text, type AdminPerson } from "./parse";

/** The department whose lead holds position `media_lead`. */
export const MEDIA_DEPARTMENT_KEY = "Media";

export type Department = {
  key: string;
  name: string;
  lead_user_id: string | null;
  /** The lead as a person, when the server includes it. */
  lead: AdminPerson | null;
  member_count: number;
};

export const DEPARTMENT_PATHS = {
  list: "/admin/departments",
  item: (key: string) => `/admin/departments/${encodeURIComponent(key)}`,
} as const;

export const MAX_DEPARTMENT_NAME = 40;

export function parseDepartment(v: unknown): Department | null {
  if (!isRecord(v)) return null;
  const key = text(v.key);
  const name = text(v.name);
  const leadId = v.lead_user_id === null ? null : text(v.lead_user_id);
  const lead = v.lead === null ? null : parsePerson(v.lead);
  const count = v.member_count;
  if (!key || !name || typeof count !== "number" || !Number.isInteger(count) || count < 0 ||
    (leadId === null && v.lead_user_id !== null) || (lead === null && v.lead !== null)) return null;
  return { key, name, lead_user_id: leadId, lead, member_count: count };
}

export function departmentsApi(fetcher: ApiFetch) {
  const one = (v: unknown) => {
    const row = parseDepartment(v);
    if (!row) throw new Error("Phản hồi từ máy chủ không hợp lệ.");
    return row;
  };
  return {
    list: async (signal?: AbortSignal) => {
      const value = await (signal ? fetcher(DEPARTMENT_PATHS.list, { signal }) : fetcher(DEPARTMENT_PATHS.list));
      if (!Array.isArray(value)) throw new Error("Phản hồi từ máy chủ không hợp lệ.");
      return value.map(one);
    },
    create: async (name: string) => one(await fetcher(DEPARTMENT_PATHS.list, { method: "POST", body: JSON.stringify({ name }) })),
    update: async (key: string, patch: { name?: string; lead_user_id?: string | null }) =>
      one(await fetcher(DEPARTMENT_PATHS.item(key), { method: "PATCH", body: JSON.stringify(patch) })),
    remove: async (key: string) => {
      await fetcher(DEPARTMENT_PATHS.item(key), { method: "DELETE" });
    },
  };
}

/** Select options for a department field. */
export function departmentOptions(departments: readonly Department[]): { value: string; label: string }[] {
  return departments.map((d) => ({ value: d.key, label: d.name }));
}

export function departmentName(departments: readonly Department[], key: string | null | undefined): string | null {
  if (!key) return null;
  return departments.find((d) => d.key === key)?.name ?? key;
}

export function validateDepartmentName(name: string, departments: readonly Department[], editingKey: string | null): string | undefined {
  const n = name.trim();
  if (!n) return "Nhập tên ban.";
  if ([...n].length > MAX_DEPARTMENT_NAME) return `Tên ban tối đa ${MAX_DEPARTMENT_NAME} ký tự.`;
  const clash = departments.find((d) => d.key !== editingKey && d.name.toLocaleLowerCase("vi") === n.toLocaleLowerCase("vi"));
  return clash ? "Đã có ban tên này." : undefined;
}

/** The department key `userId` leads, if any. */
export function ledDepartment(departments: readonly Department[], userId: string): Department | null {
  return departments.find((d) => d.lead_user_id === userId) ?? null;
}
