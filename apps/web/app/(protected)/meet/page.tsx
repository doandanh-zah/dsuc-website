import type { Metadata } from "next";
import { Suspense } from "react";
import { MeetListView } from "@/components/meet/meet-list-view";
import { AppHeader } from "@/components/site/app-header";

export const instant = false;

export const metadata: Metadata = { title: "Hẹn lịch họp · DSUC Meet" };

export default function MeetPage() {
  return (
    <>
      <AppHeader />
      <main className="relative isolate flex-1 overflow-x-clip px-4 pt-4 pb-12 md:px-10 lg:px-16 md:pt-6 md:pb-16">
        <div
          aria-hidden="true"
          className="halo top-[-200px] left-[-240px] -z-10"
          style={{ width: "calc(560px + 540 * var(--fluid))", height: "calc(420px + 200 * var(--fluid))" }}
        />
        <div className="mx-auto flex max-w-[1200px] flex-col gap-4">
          <Suspense fallback={null}>
            <MeetListView />
          </Suspense>
        </div>
      </main>
    </>
  );
}
