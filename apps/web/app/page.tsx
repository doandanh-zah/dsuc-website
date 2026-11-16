import Image from "next/image";
import { Suspense } from "react";
import { AuthStatus } from "./auth-status";

export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 px-4 text-center">
      <Image src="/dsuc-mark.png" alt="DSUC" width={96} height={96} priority />
      <p className="font-display text-lg font-semibold tracking-wide sm:text-xl">
        dsuc.website — đang xây dựng
      </p>
      <Suspense fallback={null}>
        <AuthStatus />
      </Suspense>
    </main>
  );
}
