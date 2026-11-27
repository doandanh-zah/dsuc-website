"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api/client";

export type PublicDepartment = {
  key: string;
  name: string;
  lead_user_id: string | null;
  lead: { id: string; display_name: string | null; handle: string | null; avatar_url: string | null } | null;
  member_count: number;
};

const record = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const nullableString = (v: unknown): v is string | null => v === null || typeof v === "string";

/** Validate the public contract and retain no private lead fields. Keys remain opaque. */
export function parsePublicDepartments(raw: unknown): PublicDepartment[] {
  if (!Array.isArray(raw)) throw new Error("Danh sách ban không hợp lệ. Thử lại sau.");
  const keys = new Set<string>();
  return raw.map((v) => {
    if (!record(v) || typeof v.key !== "string" || !v.key || typeof v.name !== "string" ||
      !nullableString(v.lead_user_id) || !Number.isInteger(v.member_count) || (v.member_count as number) < 0) {
      throw new Error("Danh sách ban không hợp lệ. Thử lại sau.");
    }
    if (keys.has(v.key)) throw new Error("Danh sách ban không hợp lệ. Thử lại sau.");
    keys.add(v.key);
    let lead: PublicDepartment["lead"] = null;
    if (v.lead !== null) {
      const p = v.lead;
      if (!record(p) || typeof p.id !== "string" || !nullableString(p.display_name) ||
        !nullableString(p.handle) || !nullableString(p.avatar_url) || !nullableString(p.email)) {
        throw new Error("Danh sách ban không hợp lệ. Thử lại sau.");
      }
      lead = { id: p.id, display_name: p.display_name, handle: p.handle, avatar_url: p.avatar_url };
    }
    return { key: v.key, name: v.name, lead_user_id: v.lead_user_id, lead, member_count: v.member_count as number };
  });
}

export async function fetchPublicDepartments(): Promise<PublicDepartment[]> {
  return parsePublicDepartments(await apiFetch<unknown>("/departments"));
}

/** Preserve an existing selection while loading or after its department is removed. */
export function publicDepartmentOptions(departments: readonly PublicDepartment[] | null, current = "") {
  const options = (departments ?? []).map((d) => ({ value: d.key, label: d.name }));
  if (current && !options.some((o) => o.value === current)) options.unshift({ value: current, label: current });
  return options;
}

const EMPTY_DEPARTMENT_NAMES: Record<string, string> = {};
let cachedDepartmentNames: Record<string, string> | null = null;
let pendingDepartmentNames: Promise<Record<string, string>> | null = null;

export function departmentNameMap(departments: readonly PublicDepartment[] | null | undefined): Record<string, string> {
  if (!departments || departments.length === 0) return EMPTY_DEPARTMENT_NAMES;
  const map: Record<string, string> = {};
  for (const d of departments) map[d.key] = d.name;
  return map;
}

export function clearPublicDepartmentCache(): void {
  cachedDepartmentNames = null;
  pendingDepartmentNames = null;
}

export function loadPublicDepartmentNames(): Promise<Record<string, string>> {
  if (cachedDepartmentNames) return Promise.resolve(cachedDepartmentNames);
  if (!pendingDepartmentNames) {
    pendingDepartmentNames = fetchPublicDepartments()
      .then((departments) => {
        const names = departmentNameMap(departments);
        cachedDepartmentNames = names;
        return names;
      })
      .catch(() => {
        pendingDepartmentNames = null;
        return EMPTY_DEPARTMENT_NAMES;
      });
  }
  return pendingDepartmentNames;
}

/** Shared, cached key → display name map from GET /departments. Falls back to `{}` on error. */
export function usePublicDepartmentNames(skip = false): Record<string, string> {
  const [names, setNames] = useState<Record<string, string>>(() => cachedDepartmentNames ?? EMPTY_DEPARTMENT_NAMES);

  useEffect(() => {
    if (skip || cachedDepartmentNames) return;
    let cancelled = false;
    void loadPublicDepartmentNames().then((resolved) => {
      if (!cancelled) setNames(resolved);
    });
    return () => {
      cancelled = true;
    };
  }, [skip]);

  return skip ? EMPTY_DEPARTMENT_NAMES : (cachedDepartmentNames ?? names);
}
