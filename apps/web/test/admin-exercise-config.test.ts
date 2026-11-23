import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { previewExercise, solutionRun } from "@/components/admin/lessons/exercise-editor";
import { adminCoursesApi } from "@/lib/admin/courses";
import {
  adminExercisesApi,
  emptyExercise,
  exerciseBody,
  exerciseEditPath,
  exerciseProblems,
  exerciseRouteFromPath,
  isProgramAddress,
  isSafePath,
  officialTests,
  parseExerciseDraft,
  publicConfig,
  sameExercise,
  solutionFiles,
  withSolution,
  type ExerciseDraft,
} from "@/lib/admin/exercise-config";
import { adminQuestionsApi, emptyQuestion } from "@/lib/admin/lesson-questions";
import type { ApiFetch } from "@/lib/api/client";
import { MOCK_ME_STORAGE_KEY, mockFetch, type MockIdentity } from "@/lib/api/mock";
import { readMockAudit } from "@/lib/api/mock-admin";
import { readCatalog } from "@/lib/api/mock-academy-store";

const QID = "3f2a7c10-8e1d-4b2a-9f0e-5d6c2b1a91c0";

// The exercise of apps/api/src/academy-authoring.test.ts (BE-ACADEMY-AUTHORING §4), as stored.
const ROW = {
  id: "e1",
  lesson_id: "l1",
  title: "Bài tập chạy chương trình",
  program_id: "11111111111111111111111111111111",
  public_config: {
    question_id: QID,
    title: "Bài tập chạy chương trình",
    description: "Fixture",
    program: { name: "System", idl: {} },
    files: [
      { path: "client.ts", content: "export const x = 1", readonly: false, language: "typescript" },
      { path: "tests.spec.ts", content: "// tests", readonly: true, language: "typescript" },
    ],
    entry: "client.ts",
    test_files: ["tests.spec.ts"],
    tests: [{ name: "Check" }],
    hints: [],
  },
  official_tests: [{ name: "Hidden", expected: "PRIVATE_OFFICIAL_VALUE" }],
};

const valid = (): ExerciseDraft => ({
  ...emptyExercise(QID),
  title: "Counter",
  program_id: "11111111111111111111111111111111",
  description: "Đề bài",
  program_name: "counter",
  idl: JSON.stringify({ instructions: [], accounts: [], errors: [] }),
  files: [
    { path: "client/increment.ts", content: "export async function main() {}", role: "editable", language: "typescript" },
    { path: "program/lib.rs", content: "// rust", role: "readonly", language: "rust" },
    { path: "tests/counter.test.ts", content: "// test", role: "test", language: "typescript" },
    { path: "README.md", content: "# Đề", role: "brief", language: "markdown" },
  ],
  entry: "client/increment.ts",
  tests: ["gọi increment"],
  hidden: [{ name: "count tăng 1", data: '{"expected": 1}' }],
  hints: ["Đọc lỗi Anchor"],
});

describe("exercise config wire shape", () => {
  it("round-trips the documented exercise exactly", () => {
    const d = parseExerciseDraft(ROW);
    expect(d.files.map((f) => f.role)).toEqual(["editable", "test"]);
    const body = exerciseBody(d);
    expect(body).toEqual({ title: ROW.title, program_id: ROW.program_id, public_config: ROW.public_config, official_tests: ROW.official_tests, solution_files: null });
    expect(Object.keys(body.public_config as object)).toEqual(Object.keys(ROW.public_config));
  });

  it("never puts hidden tests or the program id into public_config", () => {
    const d = valid();
    const pc = JSON.stringify(publicConfig(d));
    expect(pc).not.toContain("count tăng 1");
    expect(pc).not.toContain("expected");
    expect(pc).not.toContain(d.program_id);
    expect(officialTests(d)).toEqual([{ expected: 1, name: "count tăng 1" }]);
    const preview = JSON.stringify(previewExercise("x", d));
    expect(preview).not.toContain("count tăng 1");
    expect(preview).not.toContain("expected");
  });

  it("maps roles to readonly and test_files, and keeps question_id only when set", () => {
    const pc = publicConfig(valid()) as { files: { path: string; readonly: boolean }[]; test_files: string[]; question_id?: string };
    expect(pc.files.map((f) => f.readonly)).toEqual([false, true, true, true]);
    expect(pc.test_files).toEqual(["tests/counter.test.ts"]);
    expect(pc.question_id).toBe(QID);
    expect("question_id" in publicConfig({ ...valid(), question_id: null })).toBe(false);
    expect(exerciseBody({ ...valid(), program_id: " " }, "l9")).toMatchObject({ lesson_id: "l9", program_id: null });
  });
});

const SECRET = "SOLUTION_ONLY_ADMIN";
const solved = (): ExerciseDraft => ({ ...valid(), solution: { "client/increment.ts": `export async function main() { /* ${SECRET} */ }` } });

describe("reference solution (solution_files, admin only)", () => {
  it("round-trips solution_files and sends null when there is none", () => {
    const d = parseExerciseDraft({ ...ROW, solution_files: { "client.ts": "export const x = 2" } });
    expect(d.solution).toEqual({ "client.ts": "export const x = 2" });
    expect(exerciseBody(d).solution_files).toEqual({ "client.ts": "export const x = 2" });
    expect(exerciseBody({ ...d, solution: { "client.ts": "  " } }).solution_files).toBeNull();
  });

  it("keeps only solutions of editable files, by trimmed path", () => {
    const d: ExerciseDraft = { ...solved(), solution: { ...solved().solution, "program/lib.rs": "// locked", "gone.ts": "x" } };
    expect(Object.keys(solutionFiles(d)!)).toEqual(["client/increment.ts"]);
  });

  it("never leaks into public_config or the learner preview", () => {
    const d = solved();
    expect(JSON.stringify(publicConfig(d))).not.toContain(SECRET);
    expect(JSON.stringify(previewExercise("x", d))).not.toContain(SECRET);
    expect(Object.keys(exerciseBody(d))).toEqual(["title", "program_id", "public_config", "official_tests", "solution_files"]);
  });

  it("runs the tests on the solution only in the explicit solution run", () => {
    const run = solutionRun("e1", solved());
    expect(run.files.find((f) => f.path === "client/increment.ts")?.content).toContain(SECRET);
    expect(run.files.find((f) => f.path === "program/lib.rs")?.content).toBe("// rust");
    expect(run.id).toMatch(/^solution-e1-/);
    expect(solutionRun("e1", { ...solved(), solution: { "client/increment.ts": "other" } }).id).not.toBe(run.id);
    expect(withSolution(valid()).files).toEqual(valid().files);
  });

  it("checks the submission limits that block the table write", () => {
    expect(exerciseProblems(solved())).toEqual([]);
    const big = exerciseProblems({ ...solved(), solution: { "client/increment.ts": "x".repeat(32769) } }).filter((p) => p.field === "solution");
    expect(big).toEqual([expect.objectContaining({ save: true })]);
  });
});

describe("exercise checks (backend bundle rules)", () => {
  it("accepts a complete configuration", () => {
    expect(exerciseProblems(valid())).toEqual([]);
  });

  it("lists publish blockers and the few that block saving", () => {
    const d: ExerciseDraft = {
      ...valid(),
      title: "",
      program_id: "not-base58!",
      files: [
        { path: "../x.ts", content: "", role: "editable", language: "typescript" },
        { path: "lib.rs", content: "", role: "editable", language: "rust" },
      ],
      entry: "lib.rs",
      tests: ["a", "a"],
      hidden: [{ name: "", data: "[1]" }],
    };
    const problems = exerciseProblems(d);
    expect(problems.filter((p) => p.save).map((p) => p.field)).toEqual(["title", "program_id", "hidden.0"]);
    expect(problems.map((p) => p.field)).toEqual(
      expect.arrayContaining(["files.0.path", "files.1.role", "files", "tests.1", "hidden", "hidden.0"]),
    );
    expect(exerciseProblems({ ...valid(), hidden: [] }).map((p) => p.field)).toEqual(["hidden"]);
    expect(exerciseProblems({ ...valid(), files: valid().files.map((f, i) => (i === 0 ? { ...f, content: "x".repeat(32769) } : f)) }).map((p) => p.field)).toContain("files.0.content");
    expect(exerciseProblems({ ...valid(), idl: "[]" }).find((p) => p.field === "idl")).toMatchObject({ save: true });
  });

  it("validates Solana addresses and paths like the backend", () => {
    expect(isProgramAddress("11111111111111111111111111111111")).toBe(true);
    expect(isProgramAddress("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA")).toBe(true);
    expect(isProgramAddress("1111111111111111111111111111111")).toBe(false);
    expect(isProgramAddress("0OIl11111111111111111111111111111")).toBe(false);
    expect(isSafePath("client/increment.ts")).toBe(true);
    expect(isSafePath("../etc")).toBe(false);
    expect(isSafePath("a/__proto__/b")).toBe(false);
    expect(isSafePath("/abs.ts")).toBe(false);
  });

  it("maps the editor URL both ways", () => {
    expect(exerciseEditPath("c 1", "l1", "new", "q1")).toBe("/admin/courses/c%201/lessons/l1/exercises/new?question=q1");
    expect(exerciseRouteFromPath("/courses/c1/lessons/l1/exercises/e1")).toEqual({ courseId: "c1", lessonId: "l1", exerciseId: "e1" });
    expect(exerciseRouteFromPath("/admin/courses/c1/lessons/l1")).toBeNull();
    expect(sameExercise(valid(), valid())).toBe(true);
  });
});

describe("mock /admin/tables/exercises", () => {
  const solutionAdmin: MockIdentity = { did: "did:privy:admin" };
  const raw = (path: string, method: string, body: unknown) =>
    mockFetch(path, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) }, solutionAdmin);

  const admin: MockIdentity = { did: "did:privy:admin" };
  let store: Map<string, string>;
  const fetcher: ApiFetch = (path, init) => mockFetch(path, init, admin) as never;
  const exercises = adminExercisesApi(fetcher);
  const questions = adminQuestionsApi(fetcher);
  const courses = adminCoursesApi(fetcher);

  beforeEach(() => {
    store = new Map([[MOCK_ME_STORAGE_KEY, JSON.stringify({ role: "member", position: "president" })]]);
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("creates an exercise for a code question, keeps the link fixed, refuses publishing and deletes", async () => {
    const code = await questions.create("l-3-3", { ...emptyQuestion("code"), prompt: "Counter" }, 3);
    const created = await exercises.create("l-3-3", { ...valid(), question_id: code.id });
    expect(created.draft).toMatchObject({ question_id: code.id, title: "Counter", hidden: [{ name: "count tăng 1" }] });
    const loaded = await exercises.get(created.id);
    expect(loaded?.draft.files.map((f) => f.role)).toEqual(["editable", "readonly", "test", "brief"]);
    await exercises.update(created.id, { ...loaded!.draft, title: "Counter có giới hạn" });
    expect((await exercises.get(created.id))?.draft.title).toBe("Counter có giới hạn");
    await expect(exercises.update(created.id, { ...loaded!.draft, question_id: null })).rejects.toMatchObject({ status: 409, code: "id_conflict" });
    await expect(exercises.create("l-3-3", { ...valid(), question_id: "aq-3-3-1" })).rejects.toMatchObject({ status: 422, field: "public_config.question_id" });
    // The mock, like production without an operator allowlist, refuses publishing a code question.
    await expect(courses.publish("c-1")).rejects.toMatchObject({ status: 422, code: "invalid_course", field: "lessons.l-3-3" });
    await exercises.remove(created.id);
    expect(await exercises.get(created.id)).toBeNull();
    await questions.remove(code.id);
  });

  it("stores solution_files for admins only and refuses invalid ones", async () => {
    const code = await questions.create("l-3-3", { ...emptyQuestion("code"), prompt: "Counter" }, 3);
    const created = await exercises.create("l-3-3", { ...solved(), question_id: code.id });
    expect(created.draft.solution).toEqual(solved().solution);
    expect((await exercises.get(created.id))?.draft.solution).toEqual(solved().solution);
    const stored = readCatalog().courses.find((c) => c.id === "c-1")!.exercises!.find((x) => x.id === created.id)!;
    expect(JSON.stringify(stored.public_config)).not.toContain(SECRET);
    expect(JSON.stringify(readMockAudit())).not.toContain(SECRET);
    const row = `/admin/tables/exercises/${created.id}`;
    for (const bad of [{}, [], "x", { "../x.ts": "a" }, { "a.ts": 1 }, { "a.ts": "x".repeat(32769) }, Object.fromEntries(Array.from({ length: 17 }, (_, i) => [`f${i}.ts`, "a"]))]) {
      await expect(raw(row, "PATCH", { solution_files: bad })).rejects.toMatchObject({ status: 422, field: "solution_files" });
    }
    await exercises.update(created.id, { ...solved(), question_id: code.id, solution: {} });
    expect((await exercises.get(created.id))?.draft.solution).toEqual({});
    await exercises.remove(created.id);
    await questions.remove(code.id);
  });
});
