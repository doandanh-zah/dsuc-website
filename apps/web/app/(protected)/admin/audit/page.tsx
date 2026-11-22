import { Suspense } from "react";
import { AuditLog } from "@/components/admin/audit/audit-log";

// /admin/audit?actor=&table=&kind=&range=. Filters are read in the browser (Suspense for
// useSearchParams). Rendered only after the client-side auth guard resolves.
export const instant = false;

export default function Page() {
  return (
    <Suspense fallback={null}>
      <AuditLog />
    </Suspense>
  );
}
