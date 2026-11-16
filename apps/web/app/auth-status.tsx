"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { useMe } from "@/lib/api/use-me";
import { useSession } from "@/lib/auth/session";
import { shortAddress } from "@/lib/auth/wallet";

// Temporary, unstyled auth controls for the placeholder landing. Replaced by the Figma UI later.
export function AuthStatus() {
  const session = useSession();
  const { me, loading, error } = useMe();
  const searchParams = useSearchParams();
  const router = useRouter();
  const opened = useRef(false);

  // /?login=1 (set by the route guard) opens the Privy modal once.
  const wantsLogin = searchParams.get("login") === "1";
  useEffect(() => {
    if (!wantsLogin || opened.current || !session.ready || !session.configured) return;
    opened.current = true;
    router.replace("/", { scroll: false });
    if (!session.authenticated) session.login();
  }, [wantsLogin, session, router]);

  if (!session.configured) {
    return (
      <div className="flex flex-col items-center gap-2">
        <button type="button" disabled className="rounded border px-4 py-2 opacity-50">
          Đăng nhập
        </button>
        <p className="text-sm">Đăng nhập tạm thời không khả dụng: thiếu NEXT_PUBLIC_PRIVY_APP_ID.</p>
      </div>
    );
  }

  if (!session.ready) return <p className="text-sm">Đang tải…</p>;

  if (!session.authenticated) {
    return (
      <button type="button" onClick={session.login} className="rounded border px-4 py-2">
        Đăng nhập
      </button>
    );
  }

  const address = me?.solana_address ?? session.solanaAddress;
  return (
    <div className="flex flex-col items-center gap-2">
      <p className="text-sm">
        {loading ? "Đang tải hồ sơ…" : error ? `Không tải được hồ sơ: ${error.message}` : `Role: ${me?.role ?? "?"}`}
        {" · "}
        Ví Solana: {address ? shortAddress(address) : "chưa có"}
      </p>
      <button type="button" onClick={() => void session.logout()} className="rounded border px-4 py-2">
        Đăng xuất
      </button>
    </div>
  );
}
