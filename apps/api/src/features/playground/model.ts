import { createHash } from "node:crypto";
import { AcademyError, isObject, safeText, uuid } from "../academy/model.ts";

export const limits = Object.freeze({ files: 16, fileBytes: 32768, totalBytes: 65536, testCount: 100, perMinute: 3, perHour: 20 });
export const devnetGenesis = "EtWTRABZaYq6iMfeYKouRu166VU2xqa1";
export type ExerciseFile = { path: string; content: string; readonly: boolean; language: string };
export interface ExerciseBundle {
  version: 1;
  program_id: string;
  public_config: {
    question_id: string;
    title: string;
    description: string;
    program: { name: string; idl: Record<string, unknown> };
    files: ExerciseFile[];
    entry: string;
    test_files: string[];
    tests: { name: string }[];
    hints: string[];
  };
  official_tests: unknown[];
}
export function unavailable(): never {
  throw new AcademyError(409, "exercise_unavailable", "Exercise publication is unavailable");
}
export function safePath(value: unknown): value is string {
  return typeof value === "string" && value.length <= 120 &&
    /^[A-Za-z0-9_][A-Za-z0-9_.-]*(\/[A-Za-z0-9_][A-Za-z0-9_.-]*)*$/.test(value) &&
    !value.split("/").some(p => p === "." || p === ".." || ["__proto__", "prototype", "constructor"].includes(p));
}
export function programAddress(value: unknown): value is string {
  if (typeof value !== "string" || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value)) return false;
  const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let n = 0n;
  for (const c of value) n = n * 58n + BigInt(alphabet.indexOf(c));
  const leading = value.match(/^1*/)?.[0].length ?? 0;
  return leading + (n === 0n ? 0 : Math.ceil(n.toString(16).length / 2)) === 32;
}
export function bundle(value: unknown): ExerciseBundle {
  if (!isObject(value) || value.version !== 1 || !programAddress(value.program_id) || !isObject(value.public_config) ||
      !Array.isArray(value.official_tests) || value.official_tests.length === 0 || value.official_tests.length > limits.testCount)
    unavailable();
  const p = value.public_config;
  if (typeof p.question_id !== "string" || !uuid.test(p.question_id) || !safeText(p.title, 300) || !p.title.trim() || !safeText(p.description, 20000) ||
      !isObject(p.program) || !safeText(p.program.name, 100) || !isObject(p.program.idl) ||
      !Array.isArray(p.files) || !p.files.length || p.files.length > limits.files ||
      !safePath(p.entry) || !Array.isArray(p.test_files) || !p.test_files.length ||
      !Array.isArray(p.tests) || !p.tests.length || p.tests.length > limits.testCount ||
      !Array.isArray(p.hints) || p.hints.length > 10 || !p.hints.every(h => safeText(h, 4000))) unavailable();
  let size = 0;
  const paths = new Set<string>();
  for (const f of p.files) {
    if (!isObject(f) || !safePath(f.path) || paths.has(f.path) || !safeText(f.content, limits.fileBytes) ||
        Buffer.byteLength(f.content, "utf8") > limits.fileBytes || typeof f.readonly !== "boolean" ||
        !["typescript", "rust", "toml", "json", "markdown", "text"].includes(String(f.language))) unavailable();
    paths.add(f.path); size += Buffer.byteLength(f.content, "utf8");
  }
  if (size > limits.totalBytes || !paths.has(p.entry) ||
      !p.test_files.every(path => safePath(path) && paths.has(path)) ||
      new Set(p.test_files).size !== p.test_files.length ||
      !p.tests.every(t => isObject(t) && safeText(t.name, 200) && t.name.trim()) ||
      new Set(p.tests.map(t => (t as {name: string}).name)).size !== p.tests.length) unavailable();
  for (const file of p.files as ExerciseFile[]) {
    if (p.test_files.includes(file.path) && !file.readonly) unavailable();
    if ((file.path.endsWith(".rs") || file.path.endsWith(".toml")) && !file.readonly) unavailable();
  }
  if ((p.files as ExerciseFile[]).find(f => f.path === p.entry)?.readonly) unavailable();
  if (value.official_tests.length !== p.tests.length) unavailable();
  // JSON from the database is finite; bound the complete server-owned payload too.
  if (Buffer.byteLength(JSON.stringify(value), "utf8") > 262144) unavailable();
  return value as unknown as ExerciseBundle;
}
export function validateSubmission(input: unknown, exercise: ExerciseBundle): Record<string, string> {
  if (!isObject(input) || Object.keys(input).some(k => !["files", "client_results"].includes(k)) || !isObject(input.files))
    throw new AcademyError(422, "invalid_field", "Invalid submission", "files");
  if (input.client_results !== undefined && (!Array.isArray(input.client_results) || input.client_results.length > limits.testCount ||
      !input.client_results.every(r => isObject(r) && Object.keys(r).sort().join(",") === "name,passed" && safeText(r.name, 200) && typeof r.passed === "boolean")))
    throw new AcademyError(422, "invalid_field", "Invalid client result hints", "client_results");
  const editable = exercise.public_config.files.filter(f => !f.readonly);
  const keys = Object.keys(input.files);
  if (keys.length !== editable.length || !editable.length) throw new AcademyError(422, "invalid_field", "Submit exactly the editable files", "files");
  const out: Record<string, string> = Object.create(null);
  let bytes = 0;
  for (const [path, source] of Object.entries(input.files)) {
    if (!safePath(path) || !editable.some(f => f.path === path) || exercise.public_config.test_files.includes(path) ||
        !safeText(source, limits.fileBytes) || Buffer.byteLength(source, "utf8") > limits.fileBytes)
      throw new AcademyError(422, "invalid_field", "Invalid editable file", "files");
    bytes += Buffer.byteLength(source, "utf8"); out[path] = source;
  }
  if (bytes > limits.totalBytes) throw new AcademyError(422, "invalid_field", "Submission is too large", "files");
  return out;
}
export function digest(value: unknown): string {
  const normalize = (v: unknown): unknown => Array.isArray(v) ? v.map(normalize) : isObject(v) ?
    Object.fromEntries(Object.keys(v).sort().map(k => [k, normalize(v[k])])) : v;
  return createHash("sha256").update(JSON.stringify(normalize(value))).digest("hex");
}

/** Operator approval manifest only; publishing needs no grader credential/network. */
export function approvedBundle(exercise: ExerciseBundle, env: NodeJS.ProcessEnv = process.env): boolean {
  const programs = (env.DSUC_PLAYGROUND_PROGRAM_ALLOWLIST ?? "").split(",").map(s => s.trim()).filter(Boolean);
  const tests = (env.DSUC_PLAYGROUND_TEST_DIGEST_ALLOWLIST ?? "").split(",").map(s => s.trim()).filter(Boolean);
  return programs.includes(exercise.program_id) && tests.includes(digest(exercise.official_tests));
}
