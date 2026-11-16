"use client";

import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { useSession } from "@/lib/auth/session";

// Everything under this group requires a signed-in user. Guests go back to the
// landing page, which opens the login modal because of ?login=1.
export function AuthGuard({ children }: { children: ReactNode }) {
  const { ready, authenticated } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (ready && !authenticated) router.replace("/?login=1");
  }, [ready, authenticated, router]);

  if (!ready || !authenticated) {
    return (
      <div aria-busy="true" className="p-4">
        <p className="text-sm">Đang kiểm tra đăng nhập…</p>
      </div>
    );
  }

  return <>{children}</>;
}
