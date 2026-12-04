"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ApplyButton } from "@/components/site/apply-button";
import { buttonClass } from "@/components/ui/button";
import { ArrowLeftIcon, LockIcon } from "@/components/ui/icons";
import { useMe } from "@/lib/api/use-me";
import { canAccessMeet } from "@/lib/auth/roles";

export function MeetLockedScreen() {
  return (
    <section
      aria-labelledby="meet-locked-title"
      className="mx-auto flex max-w-[560px] flex-col items-center gap-5 rounded-xl border border-line bg-surface p-8 text-center shadow-glow-blue-s md:p-10"
    >
      <div className="flex size-14 items-center justify-center rounded-full border border-line bg-raised text-accent">
        <LockIcon size={26} />
      </div>
      <div className="flex flex-col gap-2">
        <p className="type-micro uppercase tracking-wider text-dim">DSUC Meet · Nội bộ CLB</p>
        <h1 id="meet-locked-title" className="type-h2 text-fg">
          Chỉ dành cho Member &amp; Mentor DSUC
        </h1>
        <p className="type-body-m text-soft">
          Tính năng hẹn lịch họp nội bộ chỉ mở cho tài khoản Member và Mentor đang hoạt động của DUT Superteam
          University Club. Nếu bạn muốn đồng hành cùng CLB, hãy ứng tuyển ngay nhé.
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
        <ApplyButton fullLabel />
        <Link href="/" className={buttonClass("secondary", "m")}>
          <ArrowLeftIcon size={16} />
          Về trang chủ
        </Link>
      </div>
    </section>
  );
}

export function MeetAccessGate({ children }: { children: ReactNode }) {
  const { me, loading } = useMe();

  if (loading) {
    return (
      <div className="flex min-h-[260px] items-center justify-center">
        <p className="type-micro text-dim">Đang kiểm tra quyền truy cập…</p>
      </div>
    );
  }

  if (!canAccessMeet(me)) {
    return <MeetLockedScreen />;
  }

  return <>{children}</>;
}
