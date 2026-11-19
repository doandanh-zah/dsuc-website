"use client";

import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { ApiError } from "@/lib/api/client";
import { useMe } from "@/lib/api/use-me";
import { useSession } from "@/lib/auth/session";

// Everything under this group requires a signed-in user. Guests go back to the
// landing page, which opens the login modal because of ?login=1.
export function AuthGuard({ children }: { children: ReactNode }) {
  const { ready, authenticated } = useSession();
  const router = useRouter();
  const { error, loading } = useMe();

  useEffect(() => {
    if (ready && !authenticated) router.replace("/?login=1");
  }, [ready, authenticated, router]);

  if (!ready || !authenticated || loading) {
    return (
      <div aria-busy="true" className="p-4">
        <p className="text-sm">Đang kiểm tra đăng nhập…</p>
      </div>
    );
  }

  if (error instanceof ApiError && error.status === 403) {
    return <div role="alert" className="rounded-xl border border-line-subtle bg-surface p-6"><p className="type-body-s text-soft">{error.message}</p></div>;
  }

  return <>{children}</>;
}
