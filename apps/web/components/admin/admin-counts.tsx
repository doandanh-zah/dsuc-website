"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { departmentsApi, type Department } from "@/lib/admin/departments";
import { exerciseApprovalsApi, pendingCount } from "@/lib/admin/exercise-approvals";
import { roleRequestsApi } from "@/lib/admin/role-requests";
import { apiFetch } from "@/lib/api/client";

const api = roleRequestsApi(apiFetch);
const deptApi = departmentsApi(apiFetch);
const approvalsApi = exerciseApprovalsApi(apiFetch);

type AdminCounts = {
  /** Role requests waiting for a decision; null until loaded (or when loading failed). */
  pendingRoles: number | null;
  /** Screens call this after a change so the sidebar badge follows. */
  setPendingRoles: (n: number) => void;
  /** Code exercises a President/VP can approve now ("Duyệt bài code"); null until loaded. */
  pendingExercises: number | null;
  setPendingExercises: (n: number) => void;
  refresh: () => void;
};

const Ctx = createContext<AdminCounts>({ pendingRoles: null, setPendingRoles: () => {}, pendingExercises: null, setPendingExercises: () => {}, refresh: () => {} });

type Departments = {
  /** Only rows from the latest successful API response; empty while loading or on error. */
  departments: Department[];
  loading: boolean;
  error: string | null;
  reload: () => void;
};

const DeptCtx = createContext<Departments>({ departments: [], loading: true, error: null, reload: () => {} });

/** Departments, shared by every admin screen (Duyệt role, Người dùng & ban). */
function DepartmentsProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ departments: Department[]; loading: boolean; error: string | null }>({ departments: [], loading: true, error: null });
  const [nonce, setNonce] = useState(0);
  const active = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    active.current = controller;
    deptApi.list(controller.signal).then(
      (rows) => {
        if (controller.signal.aborted) return;
        setState({ departments: rows, loading: false, error: null });
      },
      (e: unknown) => {
        if (controller.signal.aborted) return;
        setState({ departments: [], loading: false, error: e instanceof Error ? e.message : "Lỗi không xác định." });
      },
    );
    return () => controller.abort();
  }, [nonce]);

  const reload = useCallback(() => {
    active.current?.abort();
    setState({ departments: [], loading: true, error: null });
    setNonce((n) => n + 1);
  }, []);
  return <DeptCtx.Provider value={{ ...state, reload }}>{children}</DeptCtx.Provider>;
}

export function useDepartments(): Departments {
  return useContext(DeptCtx);
}

/** Numbers shown in the admin navigation (the "Duyệt role" badge) and the shared department list. */
export function AdminCountsProvider({ children }: { children: ReactNode }) {
  const [pendingRoles, setPendingRoles] = useState<number | null>(null);
  const [pendingExercises, setPendingExercises] = useState<number | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let alive = true;
    api.list("pending").then(
      (page) => alive && setPendingRoles(page.counts?.pending ?? page.items.length),
      () => alive && setPendingRoles(null),
    );
    approvalsApi.queue().then(
      (q) => alive && setPendingExercises(pendingCount(q)),
      () => alive && setPendingExercises(null),
    );
    return () => {
      alive = false;
    };
  }, [nonce]);

  const refresh = useCallback(() => setNonce((n) => n + 1), []);
  return (
    <Ctx.Provider value={{ pendingRoles, setPendingRoles, pendingExercises, setPendingExercises, refresh }}>
      <DepartmentsProvider>{children}</DepartmentsProvider>
    </Ctx.Provider>
  );
}

export function useAdminCounts(): AdminCounts {
  return useContext(Ctx);
}

/** The count shown next to a nav item, if it has one. */
export function useNavCount(href: string): number | null {
  const { pendingRoles, pendingExercises } = useAdminCounts();
  if (href === "/admin/roles") return pendingRoles || null;
  if (href === "/admin/exercise-approvals") return pendingExercises || null;
  return null;
}
