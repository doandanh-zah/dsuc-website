import { Suspense } from "react";
import { BadgeCreatePage } from "@/components/admin/badges/badge-editor";

// /admin/badges/new?mode=auto|manual. Rendered only after the client-side auth guard resolves.
export default function Page() {
  return (
    <Suspense fallback={null}>
      <BadgeCreatePage />
    </Suspense>
  );
}
