"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { useSession } from "@/lib/auth/session";

/**
 * /?login=1 (set by the route guard when a guest opens a protected page) opens the
 * login modal once, then cleans the URL. Renders nothing; wrap it in <Suspense>.
 */
export function LoginIntent() {
  const session = useSession();
  const searchParams = useSearchParams();
  const router = useRouter();
  const opened = useRef(false);

  const wantsLogin = searchParams.get("login") === "1";
  useEffect(() => {
    if (!wantsLogin || opened.current || !session.ready || !session.configured) return;
    opened.current = true;
    router.replace("/", { scroll: false });
    if (!session.authenticated) session.login();
  }, [wantsLogin, session, router]);

  return null;
}
