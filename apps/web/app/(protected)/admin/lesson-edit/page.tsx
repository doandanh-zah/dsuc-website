import { LessonEditor } from "@/components/admin/lessons/lesson-editor";

// Lesson content editor, served at /admin/courses/<course>/lessons/<lesson> through a rewrite in
// next.config.ts (same pattern as course-edit: the page reads the ids from the browser URL).

export default function Page() {
  return <LessonEditor />;
}
