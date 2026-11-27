"use client";

import type { ReactNode } from "react";
import { ForbiddenScreen } from "@/components/system/forbidden-screen";
import { useMe } from "@/lib/api/use-me";
import { useApiWaking } from "@/lib/api/use-api-waking";
import { isAdmin } from "@/lib/auth/roles";
import { useLocale } from "@/lib/i18n";
import { getCommonCopy } from "@/lib/i18n/common";

// UX only: the backend checks admin rights on every /admin/* endpoint.
export function AdminGuard({ children }: { children: ReactNode }) {
  const { me, isAdmin: sessionIsAdmin, loading, error } = useMe();
  const canAccessAdmin = sessionIsAdmin ?? isAdmin(me);
  const waking = useApiWaking();
  const { locale } = useLocale();
  const copy = getCommonCopy(locale);

  if (loading) {
    return (
      <div aria-busy="true" className="p-4">
        <p className="text-sm" role="status">{waking ? copy.apiWaking : copy.guards.loadingPermissions}</p>
      </div>
    );
  }

  if (error && !me) {
    return (
      <div className="p-4">
        <p className="text-sm">{copy.guards.profileLoadFailed(error.message)}</p>
      </div>
    );
  }

  if (!canAccessAdmin) {
    return <ForbiddenScreen me={me} />;
  }

  return <>{children}</>;
}
