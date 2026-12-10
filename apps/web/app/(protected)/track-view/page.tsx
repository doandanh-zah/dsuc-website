import type { Metadata } from "next";
import { Suspense } from "react";
import { TrackDetail } from "@/components/academy/track-detail";
import { AppHeader } from "@/components/site/app-header";

// Track page, served at /academy/tracks/<key> through a rewrite in next.config.ts
// (same reason as course-view: a dynamic segment under the client-side auth guard
// does not build with Cache Components, and the rewrite must precede /academy/:course/:lesson).

// Rendered only after the client-side auth guard resolves, so it cannot be validated as instant.
export const instant = false;

export const metadata: Metadata = { title: "Lộ trình · Academy" };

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
          <Suspense fallback={null}>
            <TrackDetail />
          </Suspense>
        </div>
      </main>
    </>
  );
}
