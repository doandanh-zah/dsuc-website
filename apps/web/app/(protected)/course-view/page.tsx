import type { Metadata } from "next";
import { Suspense } from "react";
import { CourseDetailView } from "@/components/academy/course-detail";
import { AppHeader } from "@/components/site/app-header";

// Course page, served at /academy/<slug> through a rewrite in next.config.ts (same reason as member-view:
// a dynamic segment under the client-side auth guard does not build with Cache Components).

// Rendered only after the client-side auth guard resolves, so it cannot be validated as instant.
export const instant = false;

export const metadata: Metadata = { title: "Khoá học" };

export default function Page() {
  return (
    <>
      <AppHeader />
      <main className="relative isolate flex-1 overflow-x-clip px-4 pt-6 pb-20 md:px-[120px] md:pt-12 md:pb-[120px]">
        <div className="mx-auto max-w-[1200px]">
          <Suspense fallback={null}>
            <CourseDetailView />
          </Suspense>
        </div>
      </main>
    </>
  );
}
