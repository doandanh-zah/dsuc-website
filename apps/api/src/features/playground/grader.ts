import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { AcademyError, isObject, safeText } from "../academy/model.ts";
import { approvedBundle, devnetGenesis, digest, type ExerciseBundle } from "./model.ts";
import type { Approval } from "./approvals.ts";

export interface GradeRequest {
  version: 1;
  nonce: string;
  submission_id: string;
  exercise_id: string;
  user_id: string;
  source_digest: string;
  bundle_digest: string;
  test_digest: string;
  program_id: string;
  genesis_hash: string;
  files: Record<string, string>;
  exercise: ExerciseBundle;
  /** Who approved this exact program + official tests: operator settings, or a President/VP in Admin (the API attests it). */
  approval: Approval;
  budget: { wall_seconds: 15; cpu_seconds: 10; memory_mib: 128; max_rpc_requests: 50; network: "devnet-broker-only" };
}
export type GradeResult = { accepted: boolean; passed: number; total: number; message: string | null };
export type Grader = (request: GradeRequest) => Promise<GradeResult>;
export function gradeRequest(submissionId: string, exerciseId: string, userId: string, files: Record<string, string>, exercise: ExerciseBundle, approval: Approval): GradeRequest {
  return { version: 1, nonce: randomUUID(), submission_id: submissionId, exercise_id: exerciseId, user_id: userId,
    source_digest: digest(files), bundle_digest: digest(exercise), test_digest: digest(exercise.official_tests), program_id: exercise.program_id,
    genesis_hash: devnetGenesis, files, exercise, approval,
    budget: { wall_seconds: 15, cpu_seconds: 10, memory_mib: 128, max_rpc_requests: 50, network: "devnet-broker-only" } };
}
export function signature(key: string, body: string): string { return createHmac("sha256", key).update(body).digest("hex"); }
const uuidText = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** Operator approval is re-checked here; an admin approval was verified in the database by the caller. */
function approvedRequest(request: GradeRequest, env: NodeJS.ProcessEnv): boolean {
  const a = request.approval as Approval | undefined;
  if (a?.source === "operator") return approvedBundle(request.exercise, env);
  return a?.source === "admin" && typeof a.id === "string" && uuidText.test(a.id);
}
function refused(): never { throw new AcademyError(409, "grader_unavailable", "Trusted grading is unavailable"); }
function validEndpoint(raw: string): URL {
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.username || url.password || url.hash || url.search ||
        ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || !url.hostname.includes(".")) refused();
    return url;
  } catch { return refused(); }
}
/** Control-plane transport only. It never evaluates student code or creates a sandbox. */
export function configuredGrader(env: NodeJS.ProcessEnv = process.env, transport: typeof fetch = fetch): Grader {
  return async (request) => {
    const key = env.DSUC_PLAYGROUND_GRADER_KEY, endpoint = env.DSUC_PLAYGROUND_GRADER_URL;
    if (!key || Buffer.byteLength(key) < 32 || !endpoint || !approvedRequest(request, env) ||
        request.program_id !== request.exercise.program_id || request.genesis_hash !== devnetGenesis ||
        request.source_digest !== digest(request.files) || request.bundle_digest !== digest(request.exercise) ||
        request.test_digest !== digest(request.exercise.official_tests)) refused();
    const body = JSON.stringify(request);
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => { controller.abort(); reject(new Error("Grader deadline")); }, 17000);
      timer.unref();
    });
    const exchange = async (): Promise<GradeResult> => {
      let response: Response;
      response = await transport(validEndpoint(endpoint), { method: "POST", redirect: "error", signal: controller.signal,
        headers: { "Content-Type": "application/json", "X-DSUC-Signature": signature(key, body) }, body });
      if (response.status !== 200 || !/^application\/json(?:\s*;|$)/i.test(response.headers.get("content-type") ?? "") ||
          Number(response.headers.get("content-length") ?? 0) > 16384 || !response.body) refused();
      const chunks: Uint8Array[] = []; let size = 0;
      const reader = response.body.getReader();
      try {
        for (;;) { const item = await reader.read(); if (item.done) break; size += item.value.length;
          if (size > 16384) { controller.abort(); await reader.cancel(); refused(); } chunks.push(item.value); }
      } finally { reader.releaseLock(); }
      const raw = Buffer.concat(chunks).toString("utf8"), expected = signature(key, raw), actual = response.headers.get("x-dsuc-signature") ?? "";
      if (!/^[a-f0-9]{64}$/.test(actual) || !timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(actual, "hex"))) refused();
      const result: unknown = JSON.parse(raw);
      if (!isObject(result) || Object.keys(result).sort().join(",") !== "bundle_digest,exercise_id,genesis_hash,message,nonce,passed,program_id,source_digest,submission_id,test_digest,total,user_id,version" ||
          result.version !== 1 || ["nonce", "submission_id", "exercise_id", "user_id", "source_digest", "bundle_digest", "test_digest", "program_id", "genesis_hash"].some(k => result[k] !== request[k as keyof GradeRequest]) ||
          !Number.isInteger(result.passed) || !Number.isInteger(result.total) || result.total !== request.exercise.official_tests.length ||
          Number(result.total) <= 0 || Number(result.passed) < 0 || Number(result.passed) > Number(result.total) ||
          !(result.message === null || safeText(result.message, 500))) refused();
      return { accepted: result.passed === result.total, passed: Number(result.passed), total: Number(result.total), message: null };
    };
    try { return await Promise.race([exchange(), deadline]); }
    catch { return refused(); } finally { clearTimeout(timer!); }
  };
}
