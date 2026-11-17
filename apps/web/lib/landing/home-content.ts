import { apiFetch, type ApiFetch } from "@/lib/api/client";
import type { Partner, SiteStat } from "@/lib/api/types";
import { safeExternalUrl } from "@/lib/links";

/** The stats row holds at most six cells (Figma: Section · Số liệu). */
export const MAX_STATS = 6;

type Row = { id: string; sort_order: number; visible: boolean };

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}

function isRow(v: unknown): v is Row & Record<string, unknown> {
  return (
    isRecord(v) &&
    (typeof v.id === "string" || typeof v.id === "number") &&
    typeof v.sort_order === "number" &&
    typeof v.visible === "boolean"
  );
}

/** Keeps well-formed rows that are switched on, ordered by `sort_order` (ties keep API order). */
export function visibleSorted<T extends Row>(rows: unknown, isValid: (row: Row & Record<string, unknown>) => boolean): T[] {
  if (!Array.isArray(rows)) return [];
  return rows
    .filter((row): row is T => isRow(row) && row.visible && isValid(row))
    .map((row, index) => ({ row, index }))
    .sort((a, b) => a.row.sort_order - b.row.sort_order || a.index - b.index)
    .map(({ row }) => row);
}

const hasText = (v: unknown): v is string => typeof v === "string" && v.trim() !== "";

export function selectStats(rows: unknown): SiteStat[] {
  return visibleSorted<SiteStat>(rows, (r) => hasText(r.value) && hasText(r.label_vi)).slice(0, MAX_STATS);
}

/** Absolute http(s) URL, or a same-origin path (used by the mock preview). */
function isImageUrl(v: unknown): v is string {
  if (!hasText(v)) return false;
  if (v.startsWith("/") && !v.startsWith("//")) return true;
  return safeExternalUrl(v, "") !== "";
}

export function selectPartners(rows: unknown): Partner[] {
  return visibleSorted<Partner>(
    rows,
    (r) => hasText(r.name) && isImageUrl(r.logo_url) && safeExternalUrl(r.url as string | undefined, "") !== "",
  );
}

export type HomeContent = { stats: SiteStat[]; partners: Partner[] };

export const EMPTY_HOME_CONTENT: HomeContent = { stats: [], partners: [] };

/**
 * Loads both optional sections. Each request fails on its own: an API error just
 * leaves that section empty (hidden), it never breaks the page.
 */
export async function loadHomeContent(fetcher: ApiFetch = apiFetch): Promise<HomeContent> {
  const [stats, partners] = await Promise.all([
    fetcher("/public/stats").then(selectStats, () => []),
    fetcher("/public/partners").then(selectPartners, () => []),
  ]);
  return { stats, partners };
}
