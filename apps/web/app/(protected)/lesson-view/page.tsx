import type { Metadata } from "next";
import { Suspense } from "react";
import { LessonView } from "@/components/academy/lesson/lesson-view";
import { AppHeader } from "@/components/site/app-header";

// Lesson and chapter-test pages, served at /academy/<course>/<lesson> and /academy/<course>/test/<id>
// through rewrites in next.config.ts (a dynamic segment under the client-side auth guard does not build
// with Cache Components; see docs/DECISIONS.md). The page reads the ids from the URL in the browser.

// Rendered only after the client-side auth guard resolves, so it cannot be validated as instant.
export const instant = false;

export const metadata: Metadata = { title: "Bài học" };

export default function Page() {
  return (
    <>
      <AppHeader />
      <main className="relative isolate flex flex-1 flex-col overflow-x-clip">
        <Suspense fallback={null}>
          <LessonView />
        </Suspense>
      </main>
    </>
  );
}
