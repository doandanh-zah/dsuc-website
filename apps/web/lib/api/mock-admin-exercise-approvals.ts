// Mock of Admin · "Duyệt bài code" (backend #179, apps/api/src/features/playground/approvals.ts):
// GET/POST /admin/exercise-approvals and DELETE /admin/exercise-approvals/<id>. The queue is every
// exercise of the mock catalog with its state; approvals live in localStorage. Like the backend, an
// approval covers one (program_id, SHA-256 of the canonical official_tests) pair, only a President or
// Vice President approves or revokes, and a digest that no longer matches is 409 `stale_exercise`.

import { exerciseProblems, parseExerciseDraft } from "@/lib/admin/exercise-config";
import { ApiError } from "./errors";
import { writeAudit } from "./mock-admin";
import { exercisesOf, type MockExerciseRow } from "./mock-admin-questions";
import { readCatalog } from "./mock-academy-store";
import type { Me } from "./types";

export const MOCK_EXERCISE_APPROVALS_STORAGE_KEY = "dsuc.mockExerciseApprovals";

type Actor = { id: string; display_name: string | null };
export type MockExerciseApproval = {
  id: string;
  program_id: string;
  test_digest: string;
  exercise_id: string | null;
  approved_by: Actor;
  approved_at: string;
  revoked_by: Actor | null;
  revoked_at: string | null;
};

// ---- SHA-256 (sync, for the digest the backend computes with node:crypto) ----
const K = Uint32Array.from(
  "428a2f98 71374491 b5c0fbcf e9b5dba5 3956c25b 59f111f1 923f82a4 ab1c5ed5 d807aa98 12835b01 243185be 550c7dc3 72be5d74 80deb1fe 9bdc06a7 c19bf174 e49b69c1 efbe4786 0fc19dc6 240ca1cc 2de92c6f 4a7484aa 5cb0a9dc 76f988da 983e5152 a831c66d b00327c8 bf597fc7 c6e00bf3 d5a79147 06ca6351 14292967 27b70a85 2e1b2138 4d2c6dfc 53380d13 650a7354 766a0abb 81c2c92e 92722c85 a2bfe8a1 a81a664b c24b8b70 c76c51a3 d192e819 d6990624 f40e3585 106aa070 19a4c116 1e376c08 2748774c 34b0bcb5 391c0cb3 4ed8aa4a 5b9cca4f 682e6ff3 748f82ee 78a5636f 84c87814 8cc70208 90befffa a4506ceb bef9a3f7 c67178f2"
    .split(" ")
    .map((h) => parseInt(h, 16)),
);

export function sha256Hex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const len = bytes.length;
  const padded = new Uint8Array(((len + 9 + 63) >> 6) << 6);
  padded.set(bytes);
  padded[len] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, Math.floor((len * 8) / 2 ** 32));
  view.setUint32(padded.length - 4, (len * 8) >>> 0);
  const h = Uint32Array.from([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < padded.length; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      hh = g;
      g = f;
      f = e;
      e = (d + t1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) >>> 0;
    }
    h[0] += a;
    h[1] += b;
    h[2] += c;
    h[3] += d;
    h[4] += e;
    h[5] += f;
    h[6] += g;
    h[7] += hh;
  }
  return [...h].map((x) => x.toString(16).padStart(8, "0")).join("");
}

/** The backend `digest`: SHA-256 of JSON with object keys sorted at every level. */
export function testDigest(value: unknown): string {
  const normalize = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(normalize)
      : v && typeof v === "object"
        ? Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, normalize((v as Record<string, unknown>)[k])]))
        : v;
  return sha256Hex(JSON.stringify(normalize(value)));
}

// ---- store ----
function seedApprovals(): MockExerciseApproval[] {
  const mint = readCatalog().courses.flatMap(exercisesOf).find((x) => x.id === "ex-mint-cpi");
  if (!mint?.program_id) return [];
  return [
    {
      id: "apr-mint-cpi",
      program_id: mint.program_id,
      test_digest: testDigest(mint.official_tests),
      exercise_id: mint.id,
      approved_by: { id: "u-danh", display_name: "Đoàn Thành Danh" },
      approved_at: "2026-11-22T14:40:00.000Z",
      revoked_by: null,
      revoked_at: null,
    },
  ];
}

export function readApprovals(): MockExerciseApproval[] {
  try {
    const raw = globalThis.localStorage?.getItem(MOCK_EXERCISE_APPROVALS_STORAGE_KEY);
    if (raw == null) return seedApprovals();
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as MockExerciseApproval[]) : seedApprovals();
  } catch {
    return seedApprovals();
  }
}

function writeApprovals(rows: MockExerciseApproval[]) {
  try {
    globalThis.localStorage?.setItem(MOCK_EXERCISE_APPROVALS_STORAGE_KEY, JSON.stringify(rows));
  } catch {
    // Storage blocked: the change lasts until the next read only.
  }
}

/** Backend `bundle`: the content a pair can be approved for (the question link is checked elsewhere). */
function complete(x: MockExerciseRow): boolean {
  return Array.isArray(x.official_tests) && exerciseProblems(parseExerciseDraft(x as unknown as Record<string, unknown>)).every((p) => p.field === "question_id");
}

function activeApproval(x: Pick<MockExerciseRow, "program_id" | "official_tests">): MockExerciseApproval | null {
  if (!x.program_id || !Array.isArray(x.official_tests)) return null;
  const digest = testDigest(x.official_tests);
  return readApprovals().find((a) => a.program_id === x.program_id && a.test_digest === digest && a.revoked_at === null) ?? null;
}

/** Publishing a code question in the mock needs this (no operator allowlist in the mock). */
export const isExerciseApproved = (x: MockExerciseRow) => activeApproval(x) !== null;

const canApprove = (me: Me) => me.role === "member" && (me.position === "president" || me.position === "vice_president");

function queue(me: Me) {
  const catalog = readCatalog();
  const exercises = catalog.courses.flatMap((course) =>
    exercisesOf(course).map((x) => {
      const lesson = course.draft.chapters.flatMap((ch) => ch.lessons).find((l) => l.id === x.lesson_id);
      const qid = typeof x.public_config.question_id === "string" ? x.public_config.question_id : null;
      const question = qid ? (course.questions ?? []).find((q) => q.id === qid) : undefined;
      const approval = activeApproval(x);
      const tests = Array.isArray(x.public_config.tests) ? x.public_config.tests : [];
      const description = typeof x.public_config.description === "string" && x.public_config.description.trim() !== "" ? x.public_config.description : null;
      const files = Array.isArray(x.public_config.files)
        ? x.public_config.files
            .filter((f): f is Record<string, unknown> => typeof f === "object" && f !== null && !Array.isArray(f) && typeof (f as Record<string, unknown>).path === "string" && typeof (f as Record<string, unknown>).content === "string")
            .map((f) => ({
              path: f.path as string,
              content: f.content as string,
              readonly: f.readonly === true,
              language: typeof f.language === "string" ? f.language : "text",
            }))
        : [];
      return {
        exercise_id: x.id,
        title: x.title,
        course_id: course.id,
        course_title: course.draft.title || null,
        lesson_id: x.lesson_id,
        lesson_title: lesson?.title ?? null,
        question_id: qid,
        question_prompt: question?.prompt ?? null,
        program_id: x.program_id,
        test_digest: Array.isArray(x.official_tests) ? testDigest(x.official_tests) : null,
        status: approval ? "approved" : complete(x) ? "pending" : "incomplete",
        source: approval ? "admin" : null,
        approval_id: approval?.id ?? null,
        official_tests: x.official_tests,
        public_tests: tests,
        created_by: x.created_by ?? null,
        created_via_agent: x.created_via_agent ?? null,
        updated_at: x.updated_at ?? course.updated_at,
        description,
        files,
      };
    }),
  );
  const approvals = [...readApprovals()].sort((a, b) => b.approved_at.localeCompare(a.approved_at));
  return { can_approve: canApprove(me), exercises, approvals };
}

function approverOnly(me: Me) {
  if (!canApprove(me)) throw new ApiError(403, "forbidden", "President or Vice President required (mock).");
}

const actorOf = (me: Me): Actor => ({ id: me.id, display_name: me.display_name ?? null });

/** /admin/exercise-approvals…; `undefined` for other paths. */
export function mockExerciseApprovalsFetch(method: string, pathname: string, init: RequestInit | undefined, me: Me): unknown {
  if (pathname === "/admin/exercise-approvals") {
    if (method === "GET") return queue(me);
    if (method !== "POST") return undefined;
    let input: Record<string, unknown> = {};
    try {
      input = JSON.parse(typeof init?.body === "string" ? init.body : "{}") as Record<string, unknown>;
    } catch {
      throw new ApiError(400, "bad_request", "Body không hợp lệ (mock).");
    }
    for (const k of Object.keys(input)) if (k !== "exercise_id" && k !== "test_digest") throw new ApiError(422, "unknown_field", `Không có trường ${k}.`, k);
    if (typeof input.test_digest !== "string" || !/^[0-9a-f]{64}$/.test(input.test_digest)) throw new ApiError(422, "invalid_field", "Invalid field", "test_digest");
    approverOnly(me);
    const x = readCatalog().courses.flatMap(exercisesOf).find((e) => e.id === input.exercise_id);
    if (!x) throw new ApiError(404, "not_found", "Không tìm thấy bài Playground (mock).");
    if (!complete(x) || !x.program_id) throw new ApiError(422, "invalid_exercise", "Exercise content is incomplete or invalid; it cannot be approved yet", "exercise_id");
    const digest = testDigest(x.official_tests);
    if (digest !== input.test_digest) throw new ApiError(409, "stale_exercise", "The exercise's official tests changed since you reviewed them; reload and review again", "test_digest");
    const existing = activeApproval(x);
    if (existing) return existing;
    const row: MockExerciseApproval = {
      id: globalThis.crypto?.randomUUID?.() ?? `apr-${Date.now().toString(36)}`,
      program_id: x.program_id,
      test_digest: digest,
      exercise_id: x.id,
      approved_by: actorOf(me),
      approved_at: new Date().toISOString(),
      revoked_by: null,
      revoked_at: null,
    };
    writeApprovals([row, ...readApprovals()]);
    writeAudit({ actor_user_id: me.id, action: "create", table_name: "exercise_approvals", record_id: row.id, before: null, after: { program_id: row.program_id, test_digest: row.test_digest, exercise_id: row.exercise_id } });
    return row;
  }
  const m = /^\/admin\/exercise-approvals\/([^/]+)$/.exec(pathname);
  if (!m || method !== "DELETE") return undefined;
  approverOnly(me);
  const approvalId = decodeURIComponent(m[1]);
  const rows = readApprovals();
  const before = rows.find((a) => a.id === approvalId);
  if (!before) throw new ApiError(404, "not_found", "Không tìm thấy bản duyệt (mock).");
  if (before.revoked_at) throw new ApiError(409, "already_revoked", "Approval already revoked");
  const after: MockExerciseApproval = { ...before, revoked_by: actorOf(me), revoked_at: new Date().toISOString() };
  writeApprovals(rows.map((a) => (a.id === approvalId ? after : a)));
  writeAudit({ actor_user_id: me.id, action: "revoke", table_name: "exercise_approvals", record_id: approvalId, before: { program_id: before.program_id, test_digest: before.test_digest, revoked_at: null }, after: { program_id: after.program_id, test_digest: after.test_digest, revoked_at: after.revoked_at } });
  return after;
}
