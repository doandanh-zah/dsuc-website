import { fileURLToPath } from "node:url";
import { makePool } from "../../db.ts";
import { reconcileAutomaticBadges } from "./service.ts";
/** Explicit operator sweep; no scheduler or notification delivery is implied. */
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (process.env.DSUC_BADGE_SWEEP_CONFIRM !== "operator-approved") {
    process.stderr.write(
      "Configure DSUC_BADGE_SWEEP_CONFIRM=operator-approved before the badge sweep. No database action attempted.\n",
    );
    process.exitCode = 1;
  } else {
    const db = makePool();
    reconcileAutomaticBadges(db, process.env.DSUC_BADGE_USER_ID)
      .then((result) =>
        process.stdout.write(
          `Automatic badge sweep completed: ${result.awarded} awards.\n`,
        ),
      )
      .catch(() => {
        process.stderr.write(
          "Automatic badge sweep failed; no credential or account detail is printed.\n",
        );
        process.exitCode = 1;
      })
      .finally(() => db.end());
  }
}
