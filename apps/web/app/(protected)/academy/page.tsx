import type { Metadata } from "next";
import { Suspense } from "react";
import { AcademyCatalog } from "@/components/academy/academy-catalog";
import { AppHeader } from "@/components/site/app-header";

// Rendered only after the client-side auth guard resolves, so it cannot be validated as instant.
export const instant = false;

export const metadata: Metadata = { title: "Academy" };

export default function Page() {
  return (
    <>
      <AppHeader />
      <main className="relative isolate flex-1 overflow-x-clip px-4 pt-6 pb-20 md:px-[120px] md:pt-12 md:pb-[120px]">
        <div
          aria-hidden="true"
          className="halo top-[-260px] left-[-120px] -z-10"
          style={{ width: "calc(560px + 340 * var(--fluid))", height: "calc(420px + 220 * var(--fluid))" }}
        />
        <div className="mx-auto flex max-w-[1200px] flex-col gap-10 md:gap-16">
          <header className="flex flex-col gap-3 md:gap-4">
            <p className="type-micro text-[var(--accent-text)]">Academy</p>
            <h1 className="type-display-l text-fg">Học để ship</h1>
            <p className="type-body-l max-w-[720px] text-soft">
              Lộ trình tự học có mentor. Mỗi chương có bài test; qua hết là có chứng chỉ trên hồ sơ.
            </p>
          </header>
          <Suspense fallback={null}>
            <AcademyCatalog />
          </Suspense>
        </div>
      </main>
    </>
  );
}
