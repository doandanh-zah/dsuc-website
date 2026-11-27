import http from "node:http";
import fs from "node:fs";

// Loopback-only data for manual browser acceptance; no remote users or credentials.
const baseMe = JSON.parse(fs.readFileSync(new URL("../e2e/fixtures/learner.json", import.meta.url), "utf8")).me;
const port = Number(process.env.FIXTURE_PORT || 3454);
baseMe.avatar_url = "http://localhost:3455/images/act-08.jpg";
const rows = [
  { id: "http-user", display_name: "Trần Minh Khoa", handle: "minhkhoa", position: "president", department: "Technical", member_number: 1 },
  { id: "member-a", display_name: "Nguyễn Ánh Dương", handle: "anhduong", position: "corelead", department: "Technical", member_number: 2 },
  { id: "member-b", display_name: "Võ Gia Bảo", handle: "giabao", department: "Business", member_number: 3 },
  { id: "member-c", display_name: "Đặng Quỳnh Anh", handle: "quynhanh", position: "media_lead", department: "Media", member_number: 4 },
  { id: "member-d", display_name: "Lê Thu Hà", handle: null, role: "mentor", department: null, member_number: 5 },
  { id: "member-e", display_name: "Trương Văn Nam", handle: null, role: "community", department: null, member_number: null },
].map((row) => ({ ...baseMe, email: null, privy_did: row.id === "http-user" ? "did:privy:e2e" : `did:privy:fixture_${row.id}`, role: "member", position: null, status: "active", lock_reason: null, featured: false, ...row }));
let users = structuredClone(rows);
let config = { delayMs: 0, failOnceId: null, failureStatus: 422, failureCode: "invalid_field", malformedOnceId: null };
const writes = [];
const departments = () => ["Technical", "Business", "Media"].map((key) => ({ key, name: key, lead_user_id: key === "Media" ? users.find((user) => user.position === "media_lead")?.id ?? null : null, lead: null, member_count: users.filter((user) => user.department === key).length }));
const me = () => {
  const person = { ...users.find((user) => user.id === "http-user") };
  delete person.featured;
  return person;
};
const server = http.createServer(async (request, response) => {
  const origin = request.headers.origin;
  if (origin && /^http:\/\/(admin\.localhost|localhost|127\.0\.0\.1):3455$/.test(origin)) response.setHeader("Access-Control-Allow-Origin", origin);
  response.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
  response.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, OPTIONS");
  response.setHeader("Cache-Control", "no-store");
  if (request.method === "OPTIONS") { response.writeHead(204).end(); return; }
  const send = (status, value) => response.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(value));
  const url = new URL(request.url, "http://127.0.0.1");
  const path = url.pathname;
  let raw = "";
  for await (const chunk of request) raw += chunk;
  let body = {};
  try { body = raw ? JSON.parse(raw) : {}; } catch { send(400, { error: { code: "invalid_request", message: "Invalid JSON" } }); return; }
  if (path === "/__fixture/state") { send(200, { users, config, writes }); return; }
  if (path === "/__fixture/config" && request.method === "POST") { config = { ...config, ...body }; send(200, config); return; }
  if (path === "/__fixture/reset" && request.method === "POST") { users = structuredClone(rows); writes.length = 0; config = { delayMs: 0, failOnceId: null, failureStatus: 422, failureCode: "invalid_field", malformedOnceId: null }; send(200, { ok: true }); return; }
  if (path === "/health") { send(200, { ok: true }); return; }
  if (["/public/stats", "/public/partners", "/members/featured", "/courses"].includes(path)) { send(200, []); return; }
  if (request.headers.authorization !== "Bearer dsuc-e2e-token") { send(401, { error: { code: "unauthorized", message: "Fixture login required" } }); return; }
  if (path === "/auth/session" && request.method === "POST") { send(200, { user: me(), isAdmin: true }); return; }
  if (path === "/me") { send(200, me()); return; }
  if (path === "/admin/departments" || path === "/departments") { send(200, departments()); return; }
  if (path === "/admin/role-requests") { send(200, { items: [], next_cursor: null, counts: { pending: 0, approved: 0, rejected: 0 } }); return; }
  if (path === "/admin/exercise-approvals") { send(200, { can_approve: true, exercises: [], approvals: [] }); return; }
  if (path === "/admin/users" && request.method === "GET") {
    const query = (url.searchParams.get("q") ?? "").toLowerCase();
    const role = url.searchParams.get("role");
    const items = users.filter((user) => (!query || [user.display_name, user.handle, user.email].some((value) => value?.toLowerCase().includes(query))) && (!role || user.role === role));
    send(200, { items, next_cursor: null, total: items.length }); return;
  }
  const match = path.match(/^\/admin\/users\/([^/]+)(?:\/(lock|unlock))?$/);
  if (match && ["POST", "PATCH"].includes(request.method)) {
    const [, id, lockAction] = match;
    const user = users.find((row) => row.id === id);
    if (!user) { send(404, { error: { code: "not_found", message: "Unknown user" } }); return; }
    writes.push({ id, path, method: request.method, body, at: new Date().toISOString() });
    if (config.delayMs) await new Promise((resolve) => setTimeout(resolve, config.delayMs));
    if (config.failOnceId === id) { config.failOnceId = null; send(config.failureStatus, { error: { code: config.failureCode, message: "Fixture error" } }); return; }
    if (id === "http-user" && ("role" in body || "position" in body || lockAction === "lock")) { send(403, { error: { code: lockAction ? "self_lock" : "self_change", message: "Own account guard" } }); return; }
    if (body.handle !== undefined && (!/^[a-z0-9_]{3,20}$/.test(body.handle) || users.some((other) => other.id !== id && other.handle === body.handle))) { send(409, { error: { code: "handle_taken", message: "Handle conflict", field: "handle" } }); return; }
    if (body.featured === true && (user.status !== "active" || !["member", "mentor"].includes(user.role) || !user.handle || user.member_number === null)) { send(422, { error: { code: "featured_ineligible", message: "Not eligible", field: "featured" } }); return; }
    if (lockAction === "lock") Object.assign(user, { status: "locked", lock_reason: body.reason });
    else if (lockAction === "unlock") Object.assign(user, { status: "active", lock_reason: null });
    else {
      const patch = Object.fromEntries(Object.entries(body).filter(([field]) => field !== "note"));
      Object.assign(user, patch);
      if (user.role !== "member") user.position = null;
      if (user.position === "media_lead" && user.department !== "Media") user.position = null;
    }
    if (config.malformedOnceId === id) { config.malformedOnceId = null; send(200, { bad: true }); return; }
    send(200, user); return;
  }
  send(404, { error: { code: "not_found", message: "Unknown fixture route" } });
});
server.listen(port, "127.0.0.1", () => process.stdout.write(`Bulk fixture listening on http://127.0.0.1:${port}\n`));
