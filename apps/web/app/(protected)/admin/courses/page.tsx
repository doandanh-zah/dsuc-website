import { Suspense } from "react";
import { CoursesAdmin } from "@/components/admin/courses/courses-admin";

export default function Page() {
  return (
    <Suspense fallback={null}>
      <CoursesAdmin />
    </Suspense>
  );
}
