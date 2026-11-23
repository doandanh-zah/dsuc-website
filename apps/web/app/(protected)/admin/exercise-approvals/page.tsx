import { Suspense } from "react";
import { ExerciseApprovalsAdmin } from "@/components/admin/exercise-approvals/exercise-approvals-admin";

// /admin/exercise-approvals (admin host: /exercise-approvals). Review queue of code exercises; a President
// or Vice President approves the program + official tests pair (backend #179). `?exercise=<id>` opens one.
export const instant = false;

export default function Page() {
  return (
    <Suspense>
      <ExerciseApprovalsAdmin />
    </Suspense>
  );
}
