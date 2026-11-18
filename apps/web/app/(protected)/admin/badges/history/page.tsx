import { Suspense } from "react";
import { AwardHistory } from "@/components/admin/badges/award-history";

// /admin/badges/history?type=&badge=&range=. Filters are read in the browser (Suspense for
// useSearchParams). Rendered only after the client-side auth guard resolves.
export const instant = false;

export default function Page() {
  return (
    <Suspense fallback={null}>
      <AwardHistory />
    </Suspense>
  );
}
