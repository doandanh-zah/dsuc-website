import type { Metadata } from "next";
import { Suspense } from "react";
import { MembersDirectory } from "@/components/members/members-directory";
import { AppHeader } from "@/components/site/app-header";

// Rendered only after the client-side auth guard resolves, so it cannot be validated as instant.
export const instant = false;

export const metadata: Metadata = { title: "Members" };

export default function Page() {
  return (
    <>
      <AppHeader />
      <main className="relative isolate flex-1 overflow-x-clip px-4 pt-6 pb-20 md:px-[120px] md:pt-12 md:pb-[120px]">
        <div
          aria-hidden="true"
          className="halo top-[-200px] left-[-240px] -z-10"
          style={{ width: "calc(560px + 540 * var(--fluid))", height: "calc(420px + 200 * var(--fluid))" }}
        />
        <div className="mx-auto flex max-w-[1200px] flex-col gap-5 md:gap-8">
          <header className="flex flex-col gap-3">
            <p className="type-micro text-[var(--accent-text)]">Danh bạ</p>
            <h1 className="type-display-m text-fg">Member & Mentor</h1>
            <p className="type-body-l max-w-[760px] text-soft">
              Những người đang build cùng DSUC. Bấm vào thẻ để xem dự án, kỹ năng và liên hệ.
            </p>
          </header>
          <Suspense fallback={null}>
            <MembersDirectory />
          </Suspense>
        </div>
      </main>
    </>
  );
}
