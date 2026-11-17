import type { Metadata } from "next";
import { Suspense } from "react";
import { MemberPublic } from "@/components/members/member-public";
import { AppHeader } from "@/components/site/app-header";

// Public member profile, served at /members/<handle> through a rewrite in next.config.ts.
// A real [handle] segment cannot prerender a shell here (Cache Components + client-only auth guard),
// and the profile loads in the browser anyway, so one static page reads the handle from the URL.

// Rendered only after the client-side auth guard resolves, so it cannot be validated as instant.
export const instant = false;

export const metadata: Metadata = { title: "Hồ sơ member" };

export default function Page() {
  return (
    <>
      <AppHeader />
      <main className="relative isolate flex-1 overflow-x-clip px-4 pt-8 pb-20 md:px-[120px] md:pt-10 md:pb-[120px]">
        <div
          aria-hidden="true"
          className="halo top-[-120px] left-[-200px] -z-10"
          style={{ width: "calc(600px + 400 * var(--fluid))", height: "calc(460px + 240 * var(--fluid))" }}
        />
        <div className="mx-auto max-w-[1200px]">
          <Suspense fallback={null}>
            <MemberPublic />
          </Suspense>
        </div>
      </main>
    </>
  );
}
