import type { Metadata } from "next";
import { Suspense } from "react";
import { PlaygroundView } from "@/components/academy/playground/playground-view";

// Academy Playground: /playground?exercise=<id>. Reads the exercise id from the URL in the browser
// (Suspense for useSearchParams); full-screen layout with its own top bar instead of the app header.

export const metadata: Metadata = { title: "Playground" };

export default function Page() {
  return (
    <Suspense fallback={null}>
      <PlaygroundView />
    </Suspense>
  );
}
