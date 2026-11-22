import type { RateGroup } from "./rate-limit.ts";
import type { RouteDatabase } from "./routes/types.ts";

export interface SharedRateGate {
  take(group: RateGroup, subject: string): Promise<number | null>;
}

/** Database owns time, limits, hashing, atomic counters and bounded storage. */
export function createPostgresRateGate(db: Pick<RouteDatabase, "query">): SharedRateGate {
  return {
    async take(group, subject) {
      try {
        if (!["public", "auth", "protected", "account", "expensive"].includes(group) ||
            typeof subject !== "string" || !subject || Buffer.byteLength(subject, "utf8") > 256 || /[\u0000-\u001f\u007f]/u.test(subject))
          throw new Error();
        const result = await db.query<{ retry_after: number | null }>(
          "SELECT dsuc.take_rate_budget($1::text, $2::text) AS retry_after",
          [group, subject],
        );
        if (result.rows.length !== 1) throw new Error();
        const retry = result.rows[0]!.retry_after;
        if (retry !== null && (!Number.isSafeInteger(retry) || retry < 1 || retry > 60)) throw new Error();
        return retry;
      } catch {
        // Never expose connection errors or the server-derived subject.
        throw new Error("Shared rate budget unavailable");
      }
    },
  };
}
