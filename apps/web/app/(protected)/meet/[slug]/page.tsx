import type { Metadata } from "next";
import { Suspense } from "react";
import { MeetRoomView } from "@/components/meet/meet-room-view";
import { AppHeader } from "@/components/site/app-header";

export const instant = false;

export const metadata: Metadata = { title: "Phòng hẹn lịch · DSUC Meet" };

async function MeetRoomBody({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <MeetRoomView key={slug} slug={slug} />;
}

export default function MeetRoomPage({ params }: { params: Promise<{ slug: string }> }) {
  return (
    <>
      <AppHeader />
      <main className="relative isolate flex-1 overflow-x-clip px-4 pt-6 pb-20 md:px-[120px] md:pt-12 md:pb-[120px]">
        <div
          aria-hidden="true"
          className="halo top-[-200px] left-[-240px] -z-10"
          style={{ width: "calc(560px + 540 * var(--fluid))", height: "calc(420px + 200 * var(--fluid))" }}
        />
        <div className="mx-auto flex max-w-[1200px] flex-col gap-6">
          <Suspense fallback={null}>
            <MeetRoomBody params={params} />
          </Suspense>
        </div>
      </main>
    </>
  );
}
