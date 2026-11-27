import http from "node:http";
import fs from "node:fs";
import Ajv from "ajv";

const fixtures = JSON.parse(fs.readFileSync(new URL("./fixtures/learner.json", import.meta.url), "utf8"));
const contract = JSON.parse(fs.readFileSync(new URL("../lib/api/learner-contract.json", import.meta.url), "utf8"));
const ajv = new Ajv({ allErrors: true });
ajv.addSchema({ $id: "contract", components: contract.components });
for (const [key, name] of Object.entries({ me: "Me", course: "CourseSummary", detail: "CourseDetail", member: "MemberSummary", memberDetail: "MemberDetail", lesson: "LessonDetail", test: "TestInfo", certificate: "Certificate" })) {
  const check = ajv.compile({ $ref: `contract#/components/schemas/${name}` });
  if (!check(fixtures[key])) throw new Error(`${name}: ${JSON.stringify(check.errors)}`);
}
let me = structuredClone(fixtures.me);
let attempt = null;
let failures = [];
let calls = [];
let sessionReady = false;
const error = (code) => ({ error: { code, message: "Server message in English" } });

const server = http.createServer(async (request, response) => {
  response.setHeader("Access-Control-Allow-Origin", "http://127.0.0.1:3411");
  response.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
  response.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS");
  response.setHeader("Cache-Control", "no-store");
  if (request.method === "OPTIONS") { response.writeHead(204).end(); return; }
  const path = new URL(request.url, "http://127.0.0.1").pathname;
  const send = (status, value) => { response.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(value)); };
  if (path === "/fixtures/avatar.jpg" && request.method === "GET") {
    response.writeHead(200, { "Content-Type": "image/jpeg" }).end(fs.readFileSync(new URL("../public/images/act-08.jpg", import.meta.url)));
    return;
  }
  let raw = "";
  for await (const chunk of request) { raw += chunk; if (raw.length > 64_000) { send(413, error("too_large")); return; } }
  let body;
  try { body = raw ? JSON.parse(raw) : {}; } catch { send(400, error("bad_request")); return; }
  if (path === "/__test/reset" && request.method === "POST") {
    me = structuredClone(fixtures.me); attempt = null; calls = []; sessionReady = false; failures = body.failures ?? [];
    send(200, { ok: true }); return;
  }
  if (path === "/__test/calls") { send(200, calls); return; }
  if (path === "/health") { send(200, { status: "ok" }); return; }
  const publicPath = path.startsWith("/public/") || path.startsWith("/certificates/");
  const authorized = request.headers.authorization === "Bearer dsuc-e2e-token";
  calls.push({ method: request.method, path, authorized, sessionReady });
  if (!publicPath && !authorized) { send(401, error("unauthorized")); return; }
  const failure = failures.find((f) => f.path === path && f.method === request.method && f.remaining !== 0);
  if (failure) {
    if (failure.remaining > 0) failure.remaining -= 1;
    if (failure.delay) await new Promise((resolve) => setTimeout(resolve, failure.delay));
    send(failure.status, error(failure.code)); return;
  }
  if (path === "/auth/session" && request.method === "POST") {
    await new Promise((resolve) => setTimeout(resolve, 50));
    sessionReady = true; send(200, { user: me, isAdmin: true }); return;
  }
  if (!publicPath && !sessionReady) { send(409, error("session_required")); return; }
  if (path === "/me" && request.method === "PATCH") {
    if (body.handle === "takenhandle") { send(409, error("handle_taken")); return; }
    if (body.handle === "invalidhandle") { send(422, error("invalid_handle")); return; }
    me = { ...me, ...body }; send(200, me); return;
  }
  const lists = {
    "/me": me, "/me/badges": [], "/me/projects": [], "/me/certificates": [fixtures.certificate],
    "/members/featured": [{ ...fixtures.member, skills: undefined }],
    "/members": { items: [fixtures.member], next_cursor: null, total: 1 },
    "/members/minhkhoa": fixtures.memberDetail, "/tracks": fixtures.tracks, "/courses": [fixtures.course],
    "/courses/http-solana": fixtures.detail, "/lessons/http-lesson": fixtures.lesson,
    "/tests/http-test": { ...fixtures.test, open_attempt_id: attempt?.id ?? null },
    "/me/learning": [{ course: Object.fromEntries(Object.entries(fixtures.course).filter(([key]) => !["track_key", "description", "progress"].includes(key))), progress: 50,
      next_lesson: { id: "http-lesson", number: "1.1", title: "Bài đọc HTTP", kind: "text", duration_minutes: 10 }, last_activity_at: me.created_at }],
    "/public/stats": [{ id: "http-stat", value: "1", label_vi: "Bộ dữ liệu kiểm tra", label_en: "Test fixture", sort_order: 1, visible: true }],
    "/public/partners": [],
    "/certificates/DSUC-RA-7K2Q9F": { ...fixtures.certificate, holder_name: "Trần Minh Khoa", issuer: "DUT Superteam University Club", status: "valid", revoked_at: null },
  };
  if (request.method === "GET" && path in lists) { send(200, lists[path]); return; }
  if (request.method === "POST" && path === "/lessons/http-lesson/complete") { send(200, { completed: true, course_progress: 50 }); return; }
  if (request.method === "POST" && path === "/tests/http-test/attempts") {
    attempt = { id: "http-attempt", test_id: "http-test", attempt_number: 1, started_at: new Date().toISOString(), expires_at: new Date(Date.now() + 600_000).toISOString(), questions: fixtures.questions, answers: {}, flagged: [], saved_at: null };
    send(200, attempt); return;
  }
  if (path === "/tests/attempts/http-attempt" && attempt) {
    if (request.method === "GET") { send(200, attempt); return; }
    if (request.method === "PATCH") { attempt = { ...attempt, ...body, saved_at: new Date().toISOString() }; send(200, { saved_at: attempt.saved_at }); return; }
  }
  if (request.method === "POST" && path === "/tests/attempts/http-attempt/submit" && attempt) {
    send(200, { attempt_id: attempt.id, score: 0, total: 2, percent: 0, passed: false, pass_percent: 80, duration_seconds: 1, attempt_number: 1, max_attempts: 3, attempts_left: 2, next_attempt_at: null, submitted_at: new Date().toISOString(), auto_submitted: false, review: [], unlocked: null }); return;
  }
  send(404, error("not_found"));
});
server.listen(3410, "127.0.0.1", () => console.log("HTTP fixture API listening on 127.0.0.1:3410"));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => server.close(() => process.exit(0)));
