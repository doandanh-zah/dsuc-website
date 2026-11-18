import { Suspense } from "react";
import { CoursesAdmin } from "@/components/admin/courses/courses-admin";

// Rendered only after the client-side auth guard resolves, so it cannot be validated as instant.
export const instant = false;

export default function Page() {
  return (
    <Suspense fallback={null}>
      <CoursesAdmin />
    </Suspense>
  );
}
