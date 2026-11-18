import { Suspense } from "react";
import { BadgeEditPage } from "@/components/admin/badges/badge-editor";

// /admin/badges/edit?id=<badge id>. The id is read in the browser (Suspense for useSearchParams).
// Rendered only after the client-side auth guard resolves.
export const instant = false;

export default function Page() {
  return (
    <Suspense fallback={null}>
      <BadgeEditPage />
    </Suspense>
  );
}
