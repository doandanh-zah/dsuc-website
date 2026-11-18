// Admin · "Nội dung trang chủ": everything about the admin API for homepage stats and partners.
//
// TENTATIVE contract (Backend has not published one yet). Paths, payload types and the
// rules the form checks all live in this file, so adopting the real contract is a one-file change.
//
//   GET    /admin/site_stats        -> SiteStat[]      (all rows, hidden ones included)
//   POST   /admin/site_stats        -> SiteStat        body: SiteStatInput
//   PATCH  /admin/site_stats/:id    -> SiteStat        body: Partial<SiteStatInput>
//   DELETE /admin/site_stats/:id    -> 204
//   ... and the same four for /admin/partners with Partner / PartnerInput.
// Reordering is a PATCH of `sort_order` for each row that moved.

import type { ApiFetch } from "./client";
import type { Partner, SiteStat } from "./types";

export const ADMIN_CONTENT_PATHS = {
  stats: "/admin/site_stats",
  partners: "/admin/partners",
} as const;

export type SiteStatInput = Omit<SiteStat, "id">;
export type PartnerInput = Omit<Partner, "id">;

/** The landing shows at most this many stats, so at most this many may be switched on. */
export const MAX_VISIBLE_STATS = 6;
export const MAX_STAT_VALUE_LENGTH = 12;

type Row = { id: string; sort_order: number; visible: boolean };

export type AdminResource<T extends Row, I> = {
  list: () => Promise<T[]>;
  create: (input: I) => Promise<T>;
  update: (id: string, patch: Partial<I>) => Promise<T>;
  remove: (id: string) => Promise<void>;
};

function resource<T extends Row, I>(path: string, fetcher: ApiFetch): AdminResource<T, I> {
  const item = (id: string) => `${path}/${encodeURIComponent(id)}`;
  return {
    list: async () => sortRows(asRows<T>(await fetcher(path))),
    create: (input) => fetcher<T>(path, { method: "POST", body: JSON.stringify(input) }),
    update: (id, patch) => fetcher<T>(item(id), { method: "PATCH", body: JSON.stringify(patch) }),
    remove: async (id) => {
      await fetcher(item(id), { method: "DELETE" });
    },
  };
}

/** Pass `apiFetch` from "@/lib/api/client" (kept as a parameter so the mock can import this file). */
export function adminContentApi(fetcher: ApiFetch) {
  return {
    stats: resource<SiteStat, SiteStatInput>(ADMIN_CONTENT_PATHS.stats, fetcher),
    partners: resource<Partner, PartnerInput>(ADMIN_CONTENT_PATHS.partners, fetcher),
  };
}

function asRows<T>(payload: unknown): T[] {
  return Array.isArray(payload) ? (payload as T[]) : [];
}

/* ---------- ordering ---------- */

/** Rows by `sort_order`; equal values keep their incoming order. */
export function sortRows<T extends { sort_order: number }>(rows: readonly T[]): T[] {
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => a.row.sort_order - b.row.sort_order || a.index - b.index)
    .map(({ row }) => row);
}

/** Moves the row at `from` to `to` and renumbers every row 1..n. Out-of-range targets are clamped. */
export function moveRow<T extends { sort_order: number }>(rows: readonly T[], from: number, to: number): T[] {
  if (from < 0 || from >= rows.length) return [...rows];
  const target = Math.min(rows.length - 1, Math.max(0, to));
  const next = [...rows];
  const [moved] = next.splice(from, 1);
  next.splice(target, 0, moved);
  return next.map((row, index) => (row.sort_order === index + 1 ? row : { ...row, sort_order: index + 1 }));
}

/** The `sort_order` PATCHes needed to turn `before` into `after`: only rows whose number changed. */
export function reorderPatches<T extends { id: string; sort_order: number }>(
  before: readonly T[],
  after: readonly T[],
): { id: string; sort_order: number }[] {
  const old = new Map(before.map((row) => [row.id, row.sort_order]));
  return after.filter((row) => old.get(row.id) !== row.sort_order).map(({ id, sort_order }) => ({ id, sort_order }));
}

/** Default position for a new row: after the last one. */
export function nextSortOrder(rows: readonly { sort_order: number }[]): number {
  return rows.reduce((max, row) => Math.max(max, row.sort_order), 0) + 1;
}

/* ---------- visibility ---------- */

export function visibleCount(rows: readonly { visible: boolean }[]): number {
  return rows.filter((row) => row.visible).length;
}

/**
 * Whether the stat `id` (or a new one when `id` is null) may be visible, given the
 * other rows: at most MAX_VISIBLE_STATS are on at once.
 */
export function canShowStat(rows: readonly Row[], id: string | null): boolean {
  return visibleCount(rows.filter((row) => row.id !== id)) < MAX_VISIBLE_STATS;
}

export const STAT_LIMIT_MESSAGE = `Tối đa ${MAX_VISIBLE_STATS} số liệu hiện cùng lúc. Hãy ẩn một dòng khác trước.`;

/** The line above each table, e.g. "Đang hiện trên trang chủ · 3/4 dòng bật · tối đa 6". */
export function statusLine(rows: readonly { visible: boolean }[], limit?: number): { live: boolean; text: string } {
  const on = visibleCount(rows);
  if (on === 0) return { live: false, text: "Mục đang ẩn trên trang chủ" };
  const parts = ["Đang hiện trên trang chủ", `${on}/${rows.length} dòng bật`];
  if (limit !== undefined) parts.push(`tối đa ${limit}`);
  return { live: true, text: parts.join(" · ") };
}

/* ---------- validation ---------- */

export type FieldErrors<K extends string> = Partial<Record<K, string>>;

export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value.trim());
    return (url.protocol === "https:" || url.protocol === "http:") && url.hostname !== "";
  } catch {
    return false;
  }
}

/** True for a link to an SVG file (`.svg` path, any case, query or hash ignored). Logos must be raster. */
export function isSvgUrl(value: string): boolean {
  try {
    return new URL(value.trim()).pathname.toLowerCase().endsWith(".svg");
  } catch {
    return /\.svg(\?|#|$)/i.test(value.trim());
  }
}

export const LOGO_RULE = "PNG/JPG/WebP, nền trong suốt, rộng ≥ 240px. Không nhận SVG.";

function sortOrderError(value: number): string | undefined {
  return Number.isInteger(value) && value >= 1 ? undefined : "Thứ tự là số nguyên từ 1 trở lên.";
}

export function validateStat(input: SiteStatInput): FieldErrors<keyof SiteStatInput> {
  const errors: FieldErrors<keyof SiteStatInput> = {};
  const value = input.value.trim();
  if (!value) errors.value = "Nhập giá trị.";
  else if ([...value].length > MAX_STAT_VALUE_LENGTH) errors.value = `Giá trị tối đa ${MAX_STAT_VALUE_LENGTH} ký tự.`;
  if (!input.label_vi.trim()) errors.label_vi = "Nhập nhãn tiếng Việt.";
  const order = sortOrderError(input.sort_order);
  if (order) errors.sort_order = order;
  return errors;
}

export function validatePartner(input: PartnerInput): FieldErrors<keyof PartnerInput> {
  const errors: FieldErrors<keyof PartnerInput> = {};
  if (!input.name.trim()) errors.name = "Nhập tên đối tác.";
  if (!input.logo_url.trim()) errors.logo_url = "Tải logo lên hoặc dán URL logo.";
  else if (!isHttpUrl(input.logo_url)) errors.logo_url = "URL logo phải bắt đầu bằng http:// hoặc https://.";
  else if (isSvgUrl(input.logo_url)) errors.logo_url = "Không nhận logo SVG. Dùng PNG, JPG hoặc WebP.";
  if (!input.url.trim()) errors.url = "Nhập link.";
  else if (!isHttpUrl(input.url)) errors.url = "Link phải bắt đầu bằng http:// hoặc https://.";
  const order = sortOrderError(input.sort_order);
  if (order) errors.sort_order = order;
  return errors;
}

export function hasErrors(errors: Record<string, string | undefined>): boolean {
  return Object.values(errors).some(Boolean);
}

/** Trims text fields before sending. */
export function cleanStat(input: SiteStatInput): SiteStatInput {
  return { ...input, value: input.value.trim(), label_vi: input.label_vi.trim(), label_en: input.label_en.trim() };
}

export function cleanPartner(input: PartnerInput): PartnerInput {
  return { ...input, name: input.name.trim(), logo_url: input.logo_url.trim(), url: input.url.trim() };
}
