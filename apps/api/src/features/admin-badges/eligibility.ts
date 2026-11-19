import type { RouteDatabase } from "../../routes/types.ts";
import { publication, visibleLessons, isObject } from "../academy/model.ts";
import type { Condition } from "./validation.ts";
type Query = Pick<RouteDatabase, "query">;
export interface Candidate {
  id: string;
  role: string;
  status: string;
  display_name: string | null;
  handle: string | null;
  email: string | null;
  avatar_url: string | null;
}
export interface Facts {
  user: Candidate;
  roleAt: Date | null;
  memberSince: Date | null;
  completed: Map<string, Date>;
  courses: Map<
    string,
    {
      completedAt: Date | null;
      finals: {
        percent: number;
        at: Date;
      }[];
    }
  >;
}
const approved = (role: unknown) => role === "member" || role === "mentor";
export async function facts(
  db: Query,
  user: Candidate,
  lockCourses = false,
): Promise<Facts> {
  const audits = (
    await db.query<{
      before: Record<string, unknown> | null;
      after: Record<string, unknown> | null;
      created_at: Date;
    }>(
      "SELECT before,after,created_at FROM audit_log WHERE table_name='users' AND record_id=$1 ORDER BY created_at,id",
      [user.id],
    )
  ).rows;
  let memberSince: Date | null = null,
    roleAt: Date | null = null,
    lastRole: unknown;
  for (const a of audits) {
    if (!a.after || typeof a.after.role !== "string") continue;
    const before = a.before?.role,
      after = a.after.role;
    lastRole = after;
    if (before !== after) roleAt = a.created_at;
    if (!approved(after)) memberSince = null;
    else if (!approved(before)) memberSince = a.created_at;
  }
  if (!approved(user.role) || lastRole !== user.role) memberSince = null;
  if (lastRole !== user.role) roleAt = null;
  const progress = (
    await db.query<{
      lesson_id: string;
      completed_at: Date;
    }>("SELECT lesson_id,completed_at FROM lesson_progress WHERE user_id=$1", [
      user.id,
    ])
  ).rows;
  const rawProgress = new Map(
    progress.map((p) => [p.lesson_id, p.completed_at]),
  );
  const attempts = (
    await db.query<{
      test_id: string;
      submitted_at: Date;
      policy_snapshot: unknown;
      result: unknown;
    }>(
      "SELECT test_id,submitted_at,policy_snapshot,result FROM test_attempts WHERE user_id=$1 AND submitted_at IS NOT NULL",
      [user.id],
    )
  ).rows;
  const courses = new Map<
      string,
      {
        completedAt: Date | null;
        finals: {
          percent: number;
          at: Date;
        }[];
      }
    >(),
    completed = new Map<string, Date>();
  const rows = (
    await db.query<{
      id: string;
      published: unknown;
    }>(
      `SELECT id,published FROM courses WHERE status='published' AND published IS NOT NULL ORDER BY id${lockCourses ? " FOR SHARE" : ""}`,
    )
  ).rows;
  for (const row of rows) {
    const p = publication(row.published);
    if (!p || (p.members_only && !approved(user.role))) continue;
    const items = visibleLessons({
      id: row.id,
      status: "published",
      published: p,
      published_at: null,
      track_title: null,
      track_order: null,
    });
    const dates: Date[] = [],
      finals: {
        percent: number;
        at: Date;
      }[] = [];
    for (const { lesson } of items) {
      let at: Date | undefined;
      if (lesson.kind !== "test") at = rawProgress.get(lesson.id);
      else {
        const valid = attempts.filter(
          (a) =>
            a.test_id === lesson.id &&
            isObject(a.policy_snapshot) &&
            a.policy_snapshot.version === 1 &&
            a.policy_snapshot.course_id === row.id &&
            a.policy_snapshot.lesson_id === lesson.id &&
            isObject(a.result),
        );
        const passes = valid
          .filter((a) => isObject(a.result) && a.result.passed === true)
          .map((a) => a.submitted_at);
        if (passes.length)
          at = new Date(Math.min(...passes.map((t) => t.getTime())));
        for (const a of valid)
          if (
            isObject(a.policy_snapshot) &&
            a.policy_snapshot.is_final === true &&
            p._academy.tests[lesson.id]?.is_final &&
            isObject(a.result) &&
            typeof a.result.percent === "number" &&
            Number.isInteger(a.result.percent) &&
            a.result.percent >= 0 &&
            a.result.percent <= 100
          )
            finals.push({ percent: a.result.percent, at: a.submitted_at });
      }
      if (at) {
        completed.set(lesson.id, at);
        dates.push(at);
      }
    }
    courses.set(p.slug, {
      completedAt:
        items.length && dates.length === items.length
          ? new Date(Math.max(...dates.map((t) => t.getTime())))
          : null,
      finals,
    });
  }
  return { user, roleAt, memberSince, completed, courses };
}
export function evaluate(
  conditions: Condition[],
  f: Facts,
  now: Date,
): {
  eligible: boolean;
  achievedAt: Date | null;
} {
  if (f.user.status !== "active" || !conditions.length)
    return { eligible: false, achievedAt: null };
  const dates: Date[] = [];
  let known = true;
  for (const c of conditions) {
    let at: Date | null = null;
    if (c.type === "has_role") {
      if (f.user.role !== c.role) return { eligible: false, achievedAt: null };
      at = f.roleAt;
    } else if (c.type === "member_days") {
      if (!f.memberSince) return { eligible: false, achievedAt: null };
      at = new Date(f.memberSince.getTime() + c.days * 86400000);
      if (at > now) return { eligible: false, achievedAt: null };
    } else if (c.type === "lessons_completed") {
      const times = [...f.completed.values()].sort(
        (a, b) => a.getTime() - b.getTime(),
      );
      if (times.length < c.count) return { eligible: false, achievedAt: null };
      at = times[c.count - 1]!;
    } else if (c.type === "course_completed") {
      at = f.courses.get(c.course)?.completedAt ?? null;
      if (!at) return { eligible: false, achievedAt: null };
    } else {
      const times = (f.courses.get(c.course)?.finals ?? [])
        .filter((a) => a.percent >= c.min_percent)
        .map((a) => a.at)
        .sort((a, b) => a.getTime() - b.getTime());
      if (!times.length) return { eligible: false, achievedAt: null };
      at = times[0]!;
    }
    if (at) dates.push(at);
    else known = false;
  }
  return {
    eligible: true,
    achievedAt:
      known && dates.length
        ? new Date(Math.max(...dates.map((t) => t.getTime())))
        : null,
  };
}
