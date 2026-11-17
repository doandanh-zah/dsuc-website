"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "./client";

export type ApiData<T> = {
  data: T | null;
  loading: boolean;
  error: Error | null;
};

type Loaded<T> = { key: string; data: T | null; error: Error | null };

/**
 * GETs `path` once `enabled` is true and runs the response through `parse`.
 * Errors are returned, never thrown, so a failing block can hide itself without breaking the page.
 * `parse` should be a stable (module-level) function.
 */
export function useApiData<T>(path: string, parse: (raw: unknown) => T, enabled = true): ApiData<T> {
  const [loaded, setLoaded] = useState<Loaded<T> | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    apiFetch<unknown>(path).then(
      (raw) => {
        if (!cancelled) setLoaded({ key: path, data: parse(raw), error: null });
      },
      (e: unknown) => {
        if (!cancelled) setLoaded({ key: path, data: null, error: e instanceof Error ? e : new Error(String(e)) });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [path, parse, enabled]);

  const current = enabled && loaded?.key === path ? loaded : null;
  return { data: current?.data ?? null, error: current?.error ?? null, loading: enabled && !current };
}
