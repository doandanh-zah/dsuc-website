"use client";

import type { ReactNode } from "react";
import { useMe } from "@/lib/api/use-me";
import { API_WAKING_MESSAGE, useApiWaking } from "@/lib/api/use-api-waking";
import { isAdmin } from "@/lib/auth/roles";

// UX only: the backend checks admin rights on every /admin/* endpoint.
export function AdminGuard({ children }: { children: ReactNode }) {
  const { me, loading, error } = useMe();
  const waking = useApiWaking();

  if (loading) {
    return (
      <div aria-busy="true" className="p-4">
        <p className="text-sm" role="status">{waking ? API_WAKING_MESSAGE : "Đang tải quyền…"}</p>
      </div>
    );
  }

  if (error && !me) {
    return (
      <div className="p-4">
        <p className="text-sm">Không tải được hồ sơ: {error.message}</p>
      </div>
    );
  }

  if (!isAdmin(me)) {
    return (
      <div className="p-4">
        <h1>403</h1>
        <p className="text-sm">Bạn không có quyền vào trang quản trị.</p>
      </div>
    );
  }

  return <>{children}</>;
}
