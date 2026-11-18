"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { DEFAULT_DEPARTMENTS, departmentsApi, type Department } from "@/lib/admin/departments";
import { roleRequestsApi } from "@/lib/admin/role-requests";
import { apiFetch } from "@/lib/api/client";

const api = roleRequestsApi(apiFetch);
const deptApi = departmentsApi(apiFetch);

type AdminCounts = {
  /** Role requests waiting for a decision; null until loaded (or when loading failed). */
  pendingRoles: number | null;
  /** Screens call this after a change so the sidebar badge follows. */
  setPendingRoles: (n: number) => void;
  refresh: () => void;
};

const Ctx = createContext<AdminCounts>({ pendingRoles: null, setPendingRoles: () => {}, refresh: () => {} });

type Departments = {
  /** The managed list; the built-in four until the server answers (or when it cannot). */
  departments: Department[];
  /** Set when the list could not be loaded (the built-in list is shown). */
  error: string | null;
  reload: () => void;
};

const DeptCtx = createContext<Departments>({ departments: DEFAULT_DEPARTMENTS, error: null, reload: () => {} });

/** Departments, shared by every admin screen (Duyệt role, Người dùng & ban). */
function DepartmentsProvider({ children }: { children: ReactNode }) {
  const [departments, setDepartments] = useState<Department[]>(DEFAULT_DEPARTMENTS);
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let alive = true;
    deptApi.list().then(
      (rows) => {
        if (!alive) return;
        setDepartments(rows.length > 0 ? rows : DEFAULT_DEPARTMENTS);
        setError(null);
      },
      (e: unknown) => alive && setError(e instanceof Error ? e.message : "Lỗi không xác định."),
    );
    return () => {
      alive = false;
    };
  }, [nonce]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  return <DeptCtx.Provider value={{ departments, error, reload }}>{children}</DeptCtx.Provider>;
}

export function useDepartments(): Departments {
  return useContext(DeptCtx);
}

/** Numbers shown in the admin navigation (the "Duyệt role" badge) and the shared department list. */
export function AdminCountsProvider({ children }: { children: ReactNode }) {
  const [pendingRoles, setPendingRoles] = useState<number | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let alive = true;
    api.list("pending").then(
      (page) => alive && setPendingRoles(page.counts?.pending ?? page.items.length),
      () => alive && setPendingRoles(null),
    );
    return () => {
      alive = false;
    };
  }, [nonce]);

  const refresh = useCallback(() => setNonce((n) => n + 1), []);
  return (
    <Ctx.Provider value={{ pendingRoles, setPendingRoles, refresh }}>
      <DepartmentsProvider>{children}</DepartmentsProvider>
    </Ctx.Provider>
  );
}

export function useAdminCounts(): AdminCounts {
  return useContext(Ctx);
}

/** The count shown next to a nav item, if it has one. */
export function useNavCount(href: string): number | null {
  const { pendingRoles } = useAdminCounts();
  return href === "/admin/roles" && pendingRoles ? pendingRoles : null;
}
