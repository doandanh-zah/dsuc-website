import type { RouteDatabase } from "../../routes/types.ts";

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
const adapters: Partial<Record<AdminTableName, AdminTableAdapter>> = {};
export function tableAdapter(
  name: AdminTableName,
): AdminTableAdapter | undefined {
  return adapters[name];
}
