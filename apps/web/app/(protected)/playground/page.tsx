import type { Metadata } from "next";
import { Suspense } from "react";
import { PlaygroundView } from "@/components/academy/playground/playground-view";

// Academy Playground: /playground?exercise=<id>. Reads the exercise id from the URL in the browser
// (Suspense for useSearchParams); full-screen layout with its own top bar instead of the app header.

// Rendered only after the client-side auth guard resolves, so it cannot be validated as instant.
export const instant = false;

export const metadata: Metadata = { title: "Playground" };

export default function Page() {
  return (
    <Suspense fallback={null}>
      <PlaygroundView />
    </Suspense>
  );
}
