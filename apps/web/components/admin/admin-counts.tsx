"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { roleRequestsApi } from "@/lib/admin/role-requests";
import { apiFetch } from "@/lib/api/client";

const api = roleRequestsApi(apiFetch);

type AdminCounts = {
  /** Role requests waiting for a decision; null until loaded (or when loading failed). */
  pendingRoles: number | null;
  /** Screens call this after a change so the sidebar badge follows. */
  setPendingRoles: (n: number) => void;
  refresh: () => void;
};

const Ctx = createContext<AdminCounts>({ pendingRoles: null, setPendingRoles: () => {}, refresh: () => {} });

/** Numbers shown in the admin navigation (the "Duyệt role" badge). */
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
  return <Ctx.Provider value={{ pendingRoles, setPendingRoles, refresh }}>{children}</Ctx.Provider>;
}

export function useAdminCounts(): AdminCounts {
  return useContext(Ctx);
}

/** The count shown next to a nav item, if it has one. */
export function useNavCount(href: string): number | null {
  const { pendingRoles } = useAdminCounts();
  return href === "/admin/roles" && pendingRoles ? pendingRoles : null;
}
