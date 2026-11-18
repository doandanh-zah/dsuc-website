import { CourseEditor } from "@/components/admin/courses/course-editor";

// Course editor, served at /admin/courses/<id> through a rewrite in next.config.ts (a dynamic segment
// under the client-side auth guard does not build with Cache Components; see course-view).

// Rendered only after the client-side auth guard resolves, so it cannot be validated as instant.
export const instant = false;

export default function Page() {
  return <CourseEditor />;
}
