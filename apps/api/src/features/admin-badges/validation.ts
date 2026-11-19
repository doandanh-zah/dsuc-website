import {
  bool,
  integer,
  invalid,
  object,
  text,
  webUrl,
} from "../admin-users/common.ts";
export const badgeFields = [
  "name",
  "description",
  "icon_url",
  "icon",
  "tone",
  "mode",
  "conditions",
  "award_existing",
  "default_note",
  "public",
  "notify",
  "hidden",
] as const;
export type Condition =
  | {
      type: "course_completed";
      course: string;
    }
  | {
      type: "final_test_score";
      course: string;
      min_percent: number;
    }
  | {
      type: "lessons_completed";
      count: number;
    }
  | {
      type: "member_days";
      days: number;
    }
  | {
      type: "has_role";
      role: "member" | "mentor";
    };
export interface BadgeInput {
  name: string;
  description: string | null;
  icon_url: string | null;
  icon: string;
  tone: string;
  mode: "auto" | "manual";
  conditions: Condition[];
  award_existing: boolean;
  default_note: string | null;
  public: boolean;
  notify: boolean;
  hidden: boolean;
}
export interface BadgeRow extends BadgeInput {
  id: string;
  created_at: Date;
  updated_at: Date;
}
export function conditions(value: unknown): Condition[] {
  if (!Array.isArray(value) || value.length > 5) invalid("conditions");
  const result: Condition[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item))
      invalid("conditions");
    const kind = (item as Record<string, unknown>).type;
    if (kind === "course_completed" || kind === "final_test_score") {
      const v = object(
        item,
        kind === "course_completed"
          ? ["type", "course"]
          : ["type", "course", "min_percent"],
        kind === "course_completed"
          ? ["type", "course"]
          : ["type", "course", "min_percent"],
      );
      const course = text(v.course, "conditions", 200, false, true)!;
      result.push(
        kind === "course_completed"
          ? { type: kind, course }
          : {
              type: kind,
              course,
              min_percent: integer(v.min_percent, "conditions", 1, 100),
            },
      );
    } else if (kind === "lessons_completed") {
      const v = object(item, ["type", "count"], ["type", "count"]);
      result.push({
        type: kind,
        count: integer(v.count, "conditions", 1, 10000),
      });
    } else if (kind === "member_days") {
      const v = object(item, ["type", "days"], ["type", "days"]);
      result.push({ type: kind, days: integer(v.days, "conditions", 1, 3650) });
    } else if (kind === "has_role") {
      const v = object(item, ["type", "role"], ["type", "role"]);
      if (v.role !== "member" && v.role !== "mentor") invalid("conditions");
      result.push({ type: kind, role: v.role });
    } else invalid("conditions");
  }
  if (new Set(result.map((c) => JSON.stringify(c))).size !== result.length)
    invalid("conditions");
  return result;
}
export function validateBadge(
  input: unknown,
  previous?: BadgeInput,
): BadgeInput {
  const v = object(input, badgeFields, previous ? [] : badgeFields);
  const next = { ...previous } as BadgeInput;
  for (const [key, value] of Object.entries(v)) {
    if (key === "name") next.name = text(value, key, 40, false, true)!;
    else if (key === "description")
      next.description = text(value, key, 160, true);
    else if (key === "default_note")
      next.default_note = text(value, key, 160, true);
    else if (key === "icon_url")
      next.icon_url = value === null ? null : webUrl(value, key);
    else if (["award_existing", "public", "notify", "hidden"].includes(key))
      (next as unknown as Record<string, unknown>)[key] = bool(value, key);
    else if (key === "conditions") next.conditions = conditions(value);
    else if (key === "mode") {
      if (value !== "auto" && value !== "manual") invalid(key);
      next.mode = value;
    } else if (key === "icon") {
      if (
        typeof value !== "string" ||
        !["award", "sparkle", "users", "code", "star"].includes(value)
      )
        invalid(key);
      next.icon = value;
    } else if (key === "tone") {
      if (
        typeof value !== "string" ||
        !["blue", "purple", "gold", "teal", "graphite"].includes(value)
      )
        invalid(key);
      next.tone = value;
    }
  }
  if (next.mode === "auto" && !next.conditions.length) invalid("conditions");
  if (next.mode === "manual" && (next.conditions.length || next.award_existing))
    invalid("conditions");
  return next;
}
export function badgeInput(row: BadgeInput): BadgeInput {
  return Object.fromEntries(
    badgeFields.map((key) => [key, row[key]]),
  ) as unknown as BadgeInput;
}
