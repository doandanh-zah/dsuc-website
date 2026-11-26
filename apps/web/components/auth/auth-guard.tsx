"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { ApiError } from "@/lib/api/client";
import { useMe } from "@/lib/api/use-me";
import { useApiWaking } from "@/lib/api/use-api-waking";
import { useSession } from "@/lib/auth/session";
import { isAdminHost } from "@/lib/admin-url";
import { isSocialHost } from "@/lib/social-url";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n";
import { getCommonCopy } from "@/lib/i18n/common";

// Everything under this group requires a signed-in user. Guests go back to the
// landing page, which opens the login modal because of ?login=1. Admin and Social
// guests open login in place so OAuth retains the current origin, path and query.
export function AuthGuard({ children }: { children: ReactNode }) {
  const { ready, authenticated, configured, login } = useSession();
  const loginOpened = useRef(false);
  const router = useRouter();
  const { error, loading, refresh } = useMe();
  const waking = useApiWaking();
  const { locale } = useLocale();
  const copy = getCommonCopy(locale);

  useEffect(() => {
    if (!ready || authenticated) return;
    if (isAdminHost(window.location.hostname) || isSocialHost(window.location.hostname)) {
      if (configured && !loginOpened.current) {
        loginOpened.current = true;
        login();
      }
    } else {
      router.replace("/?login=1");
    }
  }, [ready, authenticated, configured, login, router]);

  if (!ready || !authenticated || loading) {
    return (
      <div aria-busy="true" className="p-4">
        <p className="text-sm" role="status">{waking && loading ? copy.apiWaking : copy.guards.checkingLogin}</p>
        {ready && !authenticated && configured && <Button variant="secondary" size="s" className="mt-3" onClick={login}>{copy.login}</Button>}
      </div>
    );
  }

  if (error) {
    return (
      <div role="alert" className="flex flex-col items-start gap-3 rounded-xl border border-line-subtle bg-surface p-6">
        <p className="type-body-s text-soft">{error.message}</p>
        {!(error instanceof ApiError && error.status === 403) && <Button variant="secondary" size="s" onClick={refresh}>{copy.guards.retry}</Button>}
      </div>
    );
  }

  return <>{children}</>;
}
