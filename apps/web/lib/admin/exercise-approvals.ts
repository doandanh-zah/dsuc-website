// Admin · "Duyệt bài code" (backend #179, contracts/openapi.yaml, docs/BE-ACADEMY-AUTHORING.md):
//
//   GET    /admin/exercise-approvals               → { can_approve, exercises: [Item], approvals: [Approval] }
//   POST   /admin/exercise-approvals  { exercise_id, test_digest } → 201 (or 200 when the pair is already approved)
//   DELETE /admin/exercise-approvals/<id>           → 200 Approval (revoked; kept as history)
//
// Every admin reads the queue (with the private official tests, to review them); only a President or Vice
// President approves or revokes (`can_approve`). An approval covers one exact (program_id, test_digest)
// pair: editing program_id or official_tests needs a new one. 409 `stale_exercise` = the tests changed
// since the reviewer read them; 409 `already_revoked`; 422 `invalid_exercise` = content incomplete.
// Backend #187 adds `created_by`, `created_via_agent`, `updated_at`, `description`, and public `files`
// directly to each `ExerciseApprovalItem` (never `solution_files`).

import type { ApiFetch } from "@/lib/api/client";
import type { ExerciseFile } from "@/lib/api/learner-types";
import { id, isRecord, text, timestamp } from "./parse";

export const EXERCISE_APPROVAL_PATHS = {
  queue: "/admin/exercise-approvals",
  approve: "/admin/exercise-approvals",
  revoke: (approvalId: string) => `/admin/exercise-approvals/${encodeURIComponent(approvalId)}`,
} as const;

export type ApprovalStatus = "approved" | "pending" | "incomplete";
export const APPROVAL_STATUS_LABELS: Record<ApprovalStatus, string> = { approved: "Đã duyệt", pending: "Chờ duyệt", incomplete: "Chưa đủ" };

export type ApprovalActor = { id: string; display_name: string | null };
export type ApprovalAgent = { client_id: string; client_name: string };
export type ApprovalFile = ExerciseFile;

export type ExerciseApproval = {
  id: string;
  program_id: string;
  test_digest: string;
  /** Null once the reviewed exercise was deleted. */
  exercise_id: string | null;
  approved_by: ApprovalActor;
  approved_at: string;
  revoked_by: ApprovalActor | null;
  revoked_at: string | null;
};

export type ApprovalItem = {
  exercise_id: string;
  title: string;
  course_id: string;
  course_title: string | null;
  lesson_id: string;
  lesson_title: string | null;
  question_id: string | null;
  question_prompt: string | null;
  program_id: string | null;
  test_digest: string | null;
  status: ApprovalStatus;
  /** Who approved the pair: operator allowlist or a President/VP in Admin. */
  source: "operator" | "admin" | null;
  approval_id: string | null;
  /** Private grader tests (admin only), shown as plain text. */
  official_tests: unknown;
  /** Public test names learners see. */
  public_tests: string[];
  /** Administrator who most recently created or updated this exercise, or null for legacy rows. */
  created_by: ApprovalActor | null;
  /** Agent client metadata when the most recent create/update went through MCP. */
  created_via_agent: ApprovalAgent | null;
  /** ISO timestamp of the most recent create/update on this exercise. */
  updated_at: string | null;
  /** Public problem description from public_config, or null when unset. */
  description: string | null;
  /** Public starter files from public_config (never includes solution_files). */
  files: ApprovalFile[];
};

export type ApprovalQueue = { can_approve: boolean; exercises: ApprovalItem[]; approvals: ExerciseApproval[] };

const STATUSES: readonly ApprovalStatus[] = ["approved", "pending", "incomplete"];
const FILE_LANGUAGES: readonly ApprovalFile["language"][] = ["typescript", "rust", "toml", "json", "markdown", "text"];

function actor(v: unknown): ApprovalActor | null {
  if (!isRecord(v)) return null;
  const actorId = id(v.id);
  return actorId ? { id: actorId, display_name: text(v.display_name) } : null;
}

function agent(v: unknown): ApprovalAgent | null {
  if (!isRecord(v)) return null;
  const clientId = id(v.client_id);
  const clientName = text(v.client_name);
  return clientId && clientName ? { client_id: clientId, client_name: clientName } : null;
}

function parseFile(v: unknown): ApprovalFile | null {
  if (!isRecord(v)) return null;
  const path = text(v.path);
  if (!path || typeof v.content !== "string") return null;
  const language = FILE_LANGUAGES.find((l) => l === v.language) ?? "text";
  return { path, content: v.content, readonly: v.readonly === true, language };
}

export function parseApproval(v: unknown): ExerciseApproval | null {
  if (!isRecord(v)) return null;
  const approvalId = id(v.id);
  const by = actor(v.approved_by);
  const at = timestamp(v.approved_at);
  const program = text(v.program_id);
  const digest = text(v.test_digest);
  if (!approvalId || !by || !at || !program || !digest) return null;
  return {
    id: approvalId,
    program_id: program,
    test_digest: digest,
    exercise_id: id(v.exercise_id),
    approved_by: by,
    approved_at: at,
    revoked_by: actor(v.revoked_by),
    revoked_at: timestamp(v.revoked_at),
  };
}

export function parseApprovalItem(v: unknown): ApprovalItem | null {
  if (!isRecord(v)) return null;
  const exerciseId = id(v.exercise_id);
  const courseId = id(v.course_id);
  const lessonId = id(v.lesson_id);
  if (!exerciseId || !courseId || !lessonId) return null;
  const status = STATUSES.find((s) => s === v.status) ?? "incomplete";
  return {
    exercise_id: exerciseId,
    title: text(v.title) ?? "Bài Playground chưa có tên",
    course_id: courseId,
    course_title: text(v.course_title),
    lesson_id: lessonId,
    lesson_title: text(v.lesson_title),
    question_id: id(v.question_id),
    question_prompt: text(v.question_prompt),
    program_id: text(v.program_id),
    test_digest: text(v.test_digest),
    status,
    source: v.source === "operator" || v.source === "admin" ? v.source : null,
    approval_id: id(v.approval_id),
    official_tests: v.official_tests ?? null,
    public_tests: (Array.isArray(v.public_tests) ? v.public_tests : [])
      .map((t) => (isRecord(t) ? text(t.name) : null))
      .filter((n): n is string => n !== null),
    created_by: actor(v.created_by),
    created_via_agent: agent(v.created_via_agent),
    updated_at: timestamp(v.updated_at),
    description: typeof v.description === "string" && v.description.trim() !== "" ? v.description : null,
    files: (Array.isArray(v.files) ? v.files : []).map(parseFile).filter((f): f is ApprovalFile => f !== null),
  };
}

export function parseQueue(v: unknown): ApprovalQueue {
  const r = isRecord(v) ? v : {};
  const list = <T,>(x: unknown, f: (row: unknown) => T | null) => (Array.isArray(x) ? x.map(f).filter((row): row is T => row !== null) : []);
  return { can_approve: r.can_approve === true, exercises: list(r.exercises, parseApprovalItem), approvals: list(r.approvals, parseApproval) };
}

/** Tab "Chờ duyệt" holds pending and incomplete exercises; "Đã duyệt" the approved ones. */
export const waiting = (q: ApprovalQueue) => q.exercises.filter((e) => e.status !== "approved");
export const approved = (q: ApprovalQueue) => q.exercises.filter((e) => e.status === "approved");
/** Sidebar badge: what a President/VP can act on now. */
export const pendingCount = (q: ApprovalQueue) => q.exercises.filter((e) => e.status === "pending").length;

/** The active Admin approval of an item, if the queue history has it. */
export const approvalOf = (q: ApprovalQueue, item: ApprovalItem) => (item.approval_id ? (q.approvals.find((a) => a.id === item.approval_id) ?? null) : null);

/** Revoked approvals, newest first (history kept by the backend). */
export const revokedApprovals = (q: ApprovalQueue) => q.approvals.filter((a) => a.revoked_at !== null);

/** Official tests as plain text for reading (never rendered as HTML). */
export function officialTestsText(v: unknown): string {
  if (v === null || v === undefined) return "Chưa có bộ test chính thức.";
  try {
    return JSON.stringify(v, null, 2) ?? String(v);
  } catch {
    return String(v);
  }
}

export const shortDigest = (d: string) => (d.length > 20 ? `${d.slice(0, 10)}…${d.slice(-8)}` : d);
export const devnetAccountUrl = (address: string) => `https://explorer.solana.com/address/${encodeURIComponent(address)}?cluster=devnet`;
export const approvalsPath = (exerciseId?: string) => (exerciseId ? `/admin/exercise-approvals?exercise=${encodeURIComponent(exerciseId)}` : "/admin/exercise-approvals");

const json = (method: string, body: unknown): RequestInit => ({ method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

export function exerciseApprovalsApi(fetcher: ApiFetch) {
  return {
    queue: async (signal?: AbortSignal) => parseQueue(await fetcher(EXERCISE_APPROVAL_PATHS.queue, { signal })),
    /** Approves exactly the digest the reviewer read; 409 stale_exercise when it changed. */
    approve: async (item: Pick<ApprovalItem, "exercise_id" | "test_digest">) => {
      const row = parseApproval(await fetcher(EXERCISE_APPROVAL_PATHS.approve, json("POST", { exercise_id: item.exercise_id, test_digest: item.test_digest })));
      if (!row) throw new Error("Máy chủ trả bản duyệt không đọc được.");
      return row;
    },
    revoke: async (approvalId: string) => {
      const row = parseApproval(await fetcher(EXERCISE_APPROVAL_PATHS.revoke(approvalId), { method: "DELETE" }));
      if (!row) throw new Error("Máy chủ trả bản duyệt không đọc được.");
      return row;
    },
  };
}
