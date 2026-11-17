import type { Metadata } from "next";
import Link from "next/link";
import { AppHeader } from "@/components/site/app-header";
import { buttonClass } from "@/components/ui/button";

// Lesson and chapter-test pages, served at /academy/<course>/<lesson> and /academy/<course>/test/<id>
// through rewrites in next.config.ts. Placeholder until the lesson player lands.

// Rendered only after the client-side auth guard resolves, so it cannot be validated as instant.
export const instant = false;

export const metadata: Metadata = { title: "Bài học" };

export default function Page() {
  return (
    <>
      <AppHeader />
      <main className="flex-1 px-4 pt-12 pb-20 md:px-[120px]">
        <div className="mx-auto flex max-w-[720px] flex-col items-start gap-3 rounded-xl border border-line-subtle bg-surface p-6 md:p-8">
          <h1 className="type-h4 text-fg">Trang bài học sắp có</h1>
          <p className="type-body-s text-soft">Trình học bài và bài test chương đang được làm.</p>
          <Link href="/academy" className={buttonClass("secondary", "s")}>
            Về Academy
          </Link>
        </div>
      </main>
    </>
  );
}
