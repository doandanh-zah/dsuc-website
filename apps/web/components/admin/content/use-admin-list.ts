"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { moveRow, reorderPatches, sortRows, type AdminResource } from "@/lib/api/admin-content";

type Row = { id: string; sort_order: number; visible: boolean };

export type AdminList<T extends Row, I> = {
  /** null while the first load is running. */
  rows: T[] | null;
  /** Set when the list itself could not be loaded. */
  loadError: string | null;
  /** Set when a quick action (toggle, reorder, delete) failed; the list has been reloaded. */
  actionError: string | null;
  clearActionError: () => void;
  reload: () => void;
  /** These two reject on failure so the drawer can show the error next to the form. */
  create: (input: I) => Promise<void>;
  update: (id: string, patch: Partial<I>) => Promise<void>;
  /** Quick actions: optimistic, never reject. */
  patch: (id: string, patch: Partial<I>) => void;
  remove: (id: string) => Promise<void>;
  reorder: (from: number, to: number) => void;
};

function message(error: unknown): string {
  return error instanceof Error && error.message ? error.message : "Lỗi không xác định.";
}

/** Loads one admin collection and keeps the screen in step with every change made to it. */
export function useAdminList<T extends Row, I>(api: AdminResource<T, I>): AdminList<T, I> {
  const [rows, setRows] = useState<T[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const alive = useRef(true);

  // Bumped to fetch the list again (retry after an error, or resync after a failed action).
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    alive.current = true;
    api.list().then(
      (loaded) => {
        if (!alive.current) return;
        setRows(loaded);
        setLoadError(null);
      },
      (error: unknown) => {
        if (!alive.current) return;
        setRows(null);
        setLoadError(message(error));
      },
    );
    return () => {
      alive.current = false;
    };
  }, [api, nonce]);

  const reload = useCallback(() => {
    setRows(null);
    setLoadError(null);
    setNonce((n) => n + 1);
  }, []);

  /** Runs a quick action; on failure reports it and reloads the truth from the server. */
  const attempt = useCallback(async (what: string, action: () => Promise<unknown>) => {
    try {
      await action();
    } catch (error) {
      if (!alive.current) return;
      setActionError(`${what}: ${message(error)}`);
      setNonce((n) => n + 1);
    }
  }, []);

  const create = useCallback(
    async (input: I) => {
      const created = await api.create(input);
      setRows((current) => sortRows([...(current ?? []), created]));
    },
    [api],
  );

  const update = useCallback(
    async (id: string, patch: Partial<I>) => {
      const updated = await api.update(id, patch);
      setRows((current) => sortRows((current ?? []).map((row) => (row.id === id ? updated : row))));
    },
    [api],
  );

  const patch = useCallback(
    (id: string, change: Partial<I>) => {
      setRows((current) => current && current.map((row) => (row.id === id ? { ...row, ...change } : row)));
      void attempt("Không lưu được thay đổi", () => api.update(id, change));
    },
    [api, attempt],
  );

  const remove = useCallback(
    async (id: string) => {
      setRows((current) => current && current.filter((row) => row.id !== id));
      await attempt("Không xoá được", () => api.remove(id));
    },
    [api, attempt],
  );

  const reorder = useCallback(
    (from: number, to: number) => {
      if (!rows) return;
      const next = moveRow(rows, from, to);
      const patches = reorderPatches(rows, next);
      if (patches.length === 0) return;
      setRows(next);
      void attempt("Không lưu được thứ tự", () =>
        Promise.all(patches.map((p) => api.update(p.id, { sort_order: p.sort_order } as unknown as Partial<I>))),
      );
    },
    [api, attempt, rows],
  );

  return {
    rows,
    loadError,
    actionError,
    clearActionError: useCallback(() => setActionError(null), []),
    reload,
    create,
    update,
    patch,
    remove,
    reorder,
  };
}
