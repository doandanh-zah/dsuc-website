import { Suspense } from "react";
import { ExerciseEditor } from "@/components/admin/lessons/exercise-editor";

// Playground configuration, served at /admin/courses/<course>/lessons/<lesson>/exercises/<exercise|new>
// through a rewrite in next.config.ts; ids come from the browser URL (Suspense for useSearchParams).

// Rendered only after the client-side auth guard resolves, so it cannot be validated as instant.
export const instant = false;

export default function Page() {
  return (
    <Suspense fallback={null}>
      <ExerciseEditor />
    </Suspense>
  );
}
