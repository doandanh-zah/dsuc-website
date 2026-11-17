import type { Metadata } from "next";
import Link from "next/link";
import { AppHeader } from "@/components/site/app-header";
import { buttonClass } from "@/components/ui/button";

// Placeholder: the Academy Playground (Figma 94:1618) is built in a later task.

// Rendered only after the client-side auth guard resolves, so it cannot be validated as instant.
export const instant = false;

export const metadata: Metadata = { title: "Playground" };

export default function Page() {
  return (
    <>
      <AppHeader />
      <main className="flex-1 px-4 pt-12 pb-20 md:px-[120px]">
        <div className="mx-auto flex max-w-[720px] flex-col items-start gap-3 rounded-xl border border-line-subtle bg-surface p-6 md:p-8">
          <p className="type-micro text-[var(--accent-text)]">Sắp có</p>
          <h1 className="type-h4 text-fg">Playground</h1>
          <p className="type-body-s text-soft">
            Viết và chạy test cho bài tập code ngay trên trình duyệt. Tính năng này đang được làm.
          </p>
          <Link href="/academy" className={buttonClass("secondary", "s")}>
            Về Academy
          </Link>
        </div>
      </main>
    </>
  );
}
