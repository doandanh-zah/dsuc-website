import type { RouteDatabase } from "../../routes/types.ts";
import {
  badgesTableAdapter,
  userBadgesTableAdapter,
} from "../admin-badges/table-adapter.ts";
import {
  academyContentAdapters,
  courseTableAdapter,
  trackTableAdapter,
  projectCourseTableRow,
} from "../admin-courses/table-adapter.ts";

export type AdminTableName =
  | "badges"
  | "user_badges"
  | "site_stats"
  | "partners"
  | "tracks"
  | "courses"
  | "chapters"
  | "lessons"
  | "questions"
  | "tests"
  | "exercises";
export interface AdminField {
  name: string;
  type: string;
  required: boolean;
  editable: boolean;
  options?: string[];
  unique?: boolean;
  label?: string | null;
}
export interface AdminTableAdapter {
  /** Fields describe the dedicated service input, never arbitrary SQL assignments. */
  fields: readonly AdminField[];
  /** Raw SQL columns can differ from the domain's editable input projection. */
  projectRow?(row: Record<string, unknown>): Record<string, unknown>;
  mutate(context: {
    db: RouteDatabase;
    actorId: string;
    operation: "create" | "update" | "delete";
    id: string | null;
    input: unknown;
  }): Promise<Record<string, unknown> | null>;
}
// Domain owners export validated adapters. The coordinator wires them here only
// after their implementations and transaction/audit tests have been reviewed.
// Missing adapters deliberately leave the corresponding table read-only.
const adapters: Partial<Record<AdminTableName, AdminTableAdapter>> = {
  badges: badgesTableAdapter,
  user_badges: {
    ...userBadgesTableAdapter,
    fields: userBadgesTableAdapter.fields.map((f) => ({
      ...f,
      ...(f.name === "note"
        ? { required: false, label: "Note (required when awarding)" }
        : {}),
      ...(f.name === "reason"
        ? { label: "Reason (required when revoking)" }
        : {}),
      ...(["badge_id", "user_id"].includes(f.name)
        ? { label: `${f.name} (create only)` }
        : {}),
    })),
  },
  tracks: {
    ...trackTableAdapter,
    mutate(ctx) {
      const input =
        ctx.operation === "create" &&
        ctx.input &&
        typeof ctx.input === "object" &&
        !Array.isArray(ctx.input) &&
        !Object.hasOwn(ctx.input, "description")
          ? { ...ctx.input, description: null }
          : ctx.input;
      return trackTableAdapter.mutate({ ...ctx, input });
    },
  },
  courses: { ...courseTableAdapter, projectRow: projectCourseTableRow },
  ...academyContentAdapters,
};
export function tableAdapter(
  name: AdminTableName,
): AdminTableAdapter | undefined {
  return adapters[name];
}
