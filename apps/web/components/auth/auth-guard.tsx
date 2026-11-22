"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { ApiError } from "@/lib/api/client";
import { useMe } from "@/lib/api/use-me";
import { API_WAKING_MESSAGE, useApiWaking } from "@/lib/api/use-api-waking";
import { useSession } from "@/lib/auth/session";
import { isAdminHost } from "@/lib/admin-url";
import { Button } from "@/components/ui/button";

// Everything under this group requires a signed-in user. Guests go back to the
// landing page, which opens the login modal because of ?login=1. Admin guests
// open login in place so OAuth stays on the admin origin and retains the current path.
export function AuthGuard({ children }: { children: ReactNode }) {
  const { ready, authenticated, configured, login } = useSession();
  const loginOpened = useRef(false);
  const router = useRouter();
  const { error, loading, refresh } = useMe();
  const waking = useApiWaking();

  useEffect(() => {
    if (!ready || authenticated) return;
    if (isAdminHost(window.location.hostname)) {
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
        <p className="text-sm" role="status">{waking && loading ? API_WAKING_MESSAGE : "Đang kiểm tra đăng nhập…"}</p>
        {ready && !authenticated && configured && <Button variant="secondary" size="s" className="mt-3" onClick={login}>Đăng nhập</Button>}
      </div>
    );
  }

  if (error) {
    return (
      <div role="alert" className="flex flex-col items-start gap-3 rounded-xl border border-line-subtle bg-surface p-6">
        <p className="type-body-s text-soft">{error.message}</p>
        {!(error instanceof ApiError && error.status === 403) && <Button variant="secondary" size="s" onClick={refresh}>Thử lại</Button>}
      </div>
    );
  }

  return <>{children}</>;
}
