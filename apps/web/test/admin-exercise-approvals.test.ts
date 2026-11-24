import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { adminCoursesApi } from "@/lib/admin/courses";
import { adminExercisesApi } from "@/lib/admin/exercise-config";
import {
  approvalOf,
  approved,
  approvalsPath,
  exerciseApprovalsApi,
  officialTestsText,
  parseApprovalItem,
  parseQueue,
  pendingCount,
  revokedApprovals,
  shortDigest,
  waiting,
} from "@/lib/admin/exercise-approvals";
import { adminQuestionsApi, emptyQuestion } from "@/lib/admin/lesson-questions";
import type { ApiFetch } from "@/lib/api/client";
import { MOCK_ME_STORAGE_KEY, mockFetch, type MockIdentity } from "@/lib/api/mock";
import { readMockAudit } from "@/lib/api/mock-admin";
import { sha256Hex, testDigest } from "@/lib/api/mock-admin-exercise-approvals";

describe("exercise approval contract", () => {
  it("parses a queue item and drops what it cannot read", () => {
    const item = parseApprovalItem({
      exercise_id: "e1",
      title: "T",
      course_id: "c",
      course_title: "Khoá",
      lesson_id: "l",
      lesson_title: null,
      question_id: null,
      question_prompt: null,
      program_id: "P",
      test_digest: "d",
      status: "pending",
      source: null,
      approval_id: null,
      official_tests: [{ name: "<b>x</b>" }],
      public_tests: [{ name: "a" }, { nope: 1 }],
      created_by: { id: "u1", display_name: "Nguyễn Minh Anh" },
      created_via_agent: { client_id: "ag-1", client_name: "DSUC Author Bot" },
      updated_at: "2026-11-23T08:15:00.000Z",
      description: "Viết hàm tăng counter.",
      files: [
        { path: "client/main.ts", content: "export {}", readonly: false, language: "typescript" },
        { path: "", content: "drop me" },
      ],
      solution_files: { "client/main.ts": "SECRET" },
    });
    expect(item).toMatchObject({
      status: "pending",
      public_tests: ["a"],
      source: null,
      created_by: { id: "u1", display_name: "Nguyễn Minh Anh" },
      created_via_agent: { client_id: "ag-1", client_name: "DSUC Author Bot" },
      updated_at: "2026-11-23T08:15:00.000Z",
      description: "Viết hàm tăng counter.",
      files: [{ path: "client/main.ts", content: "export {}", readonly: false, language: "typescript" }],
    });
    expect(Object.hasOwn(item!, "solution_files")).toBe(false);
    expect(parseApprovalItem({ title: "no id" })).toBeNull();
    expect(parseApprovalItem({ exercise_id: "e", course_id: "c", lesson_id: "l", status: "weird" })?.status).toBe("incomplete");
    expect(parseQueue({ can_approve: "yes", exercises: [null], approvals: [{}] })).toEqual({ can_approve: false, exercises: [], approvals: [] });
  });

  it("shows official tests as plain text and builds links", () => {
    expect(officialTestsText([{ name: "<script>" }])).toContain('"name": "<script>"');
    expect(officialTestsText(null)).toBe("Chưa có bộ test chính thức.");
    expect(shortDigest("a".repeat(64))).toBe(`${"a".repeat(10)}…${"a".repeat(8)}`);
    expect(approvalsPath("e 1")).toBe("/admin/exercise-approvals?exercise=e%201");
  });

  it("hashes like the backend digest (sorted keys, SHA-256)", () => {
    for (const s of ["", "abc", "x".repeat(200), "Tiếng Việt ✓"]) expect(sha256Hex(s)).toBe(createHash("sha256").update(s).digest("hex"));
    expect(testDigest([{ b: 1, a: { d: 2, c: 3 } }])).toBe(createHash("sha256").update('[{"a":{"c":3,"d":2},"b":1}]').digest("hex"));
  });
});

describe("mock /admin/exercise-approvals", () => {
  let store: Map<string, string>;
  const identity: MockIdentity = { did: "did:privy:admin" };
  const fetcher: ApiFetch = (path, init) => mockFetch(path, init, identity) as never;
  const api = exerciseApprovalsApi(fetcher);
  const exercises = adminExercisesApi(fetcher);
  const as = (position: string) => store.set(MOCK_ME_STORAGE_KEY, JSON.stringify({ role: "member", position }));

  beforeEach(() => {
    store = new Map();
    as("president");
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("lists every state, with the private tests for review", async () => {
    const q = await api.queue();
    expect(q.can_approve).toBe(true);
    const by = Object.fromEntries(q.exercises.map((e) => [e.exercise_id, e.status]));
    expect(by).toMatchObject({ "ex-counter-limit": "pending", "ex-mint-cpi": "approved", "ex-sol-transfer": "incomplete" });
    expect(pendingCount(q)).toBe(1);
    expect(waiting(q).map((e) => e.exercise_id)).toEqual(expect.arrayContaining(["ex-counter-limit", "ex-sol-transfer"]));
    const mint = approved(q)[0];
    expect(approvalOf(q, mint)?.approved_by.display_name).toBe("Đoàn Thành Danh");
    const counter = q.exercises.find((e) => e.exercise_id === "ex-counter-limit")!;
    expect(JSON.stringify(counter.official_tests)).toContain("CounterFull");
    expect(counter.created_by).toEqual({ id: "u-minh", display_name: "Nguyễn Minh Anh" });
    expect(counter.created_via_agent).toEqual({ client_id: "ag-dsuc-author", client_name: "DSUC Author Bot" });
    expect(counter.updated_at).toBe("2026-11-23T08:15:00.000Z");
    expect(counter.description).toContain("Gọi increment");
    expect(counter.files.map((f) => f.path)).toContain("client/increment.ts");
  });

  it("approves the reviewed digest, refuses a stale one, revokes once", async () => {
    let item = (await api.queue()).exercises.find((e) => e.exercise_id === "ex-counter-limit")!;
    // The tests change while the reviewer reads: 409 stale_exercise.
    const ex = (await exercises.get("ex-counter-limit"))!;
    await exercises.update(ex.id, { ...ex.draft, hidden: [...ex.draft.hidden.slice(0, 2), { name: "mới", data: "" }] });
    await expect(api.approve(item)).rejects.toMatchObject({ status: 409, code: "stale_exercise" });
    item = (await api.queue()).exercises.find((e) => e.exercise_id === "ex-counter-limit")!;
    const approval = await api.approve(item);
    expect(approval).toMatchObject({ exercise_id: "ex-counter-limit", program_id: item.program_id, test_digest: item.test_digest, revoked_at: null });
    // Same pair again: the existing approval comes back.
    expect((await api.approve(item)).id).toBe(approval.id);
    const q = await api.queue();
    expect(q.exercises.find((e) => e.exercise_id === "ex-counter-limit")).toMatchObject({ status: "approved", approval_id: approval.id });
    const revoked = await api.revoke(approval.id);
    expect(revoked.revoked_at).not.toBeNull();
    await expect(api.revoke(approval.id)).rejects.toMatchObject({ status: 409, code: "already_revoked" });
    expect(revokedApprovals(await api.queue()).map((a) => a.id)).toContain(approval.id);
    expect(readMockAudit().slice(0, 2).map((a) => `${a.table_name}.${a.action}`)).toEqual(["exercise_approvals.revoke", "exercise_approvals.create"]);
    // Editing the program again needs a new approval.
    expect((await api.queue()).exercises.find((e) => e.exercise_id === "ex-counter-limit")?.status).toBe("pending");
  });

  it("refuses incomplete exercises and non-approvers", async () => {
    const q = await api.queue();
    const sol = q.exercises.find((e) => e.exercise_id === "ex-sol-transfer")!;
    await expect(api.approve({ exercise_id: sol.exercise_id, test_digest: sol.test_digest ?? "0".repeat(64) })).rejects.toMatchObject({ status: 422, code: "invalid_exercise" });
    as("corelead");
    const view = await api.queue();
    expect(view.can_approve).toBe(false);
    const counter = view.exercises.find((e) => e.exercise_id === "ex-counter-limit")!;
    await expect(api.approve(counter)).rejects.toMatchObject({ status: 403 });
    await expect(api.revoke("apr-mint-cpi")).rejects.toMatchObject({ status: 403 });
  });

  it("lets a course publish a code question once its exercise is approved", async () => {
    const questions = adminQuestionsApi(fetcher);
    const courses = adminCoursesApi(fetcher);
    const code = await questions.create("l-3-3", { ...emptyQuestion("code"), prompt: "Counter" }, 3);
    const ex = (await exercises.get("ex-counter-limit"))!;
    await exercises.update(ex.id, { ...ex.draft, question_id: code.id });
    await expect(courses.publish("c-1")).rejects.toMatchObject({ status: 422, field: "lessons.l-3-3" });
    const item = (await api.queue()).exercises.find((e) => e.exercise_id === "ex-counter-limit")!;
    await api.approve(item);
    await expect(courses.publish("c-1")).resolves.toMatchObject({ status: "published" });
  });
});
