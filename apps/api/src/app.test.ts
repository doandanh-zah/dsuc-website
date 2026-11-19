import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { createApp } from "./app.ts";
async function request(healthy: boolean, path: string, method = "GET") {
  const app = createApp({ query: async () => { if (!healthy) throw Error("Database unavailable"); return []; } });
  const server = createServer(app);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const addr = server.address();
  if (!addr || typeof addr === "string") throw Error("Unexpected address");
  try {
    const response = await fetch("http://127.0.0.1:" + addr.port + path, { method });
    const json = await response.json();
    return { status: response.status, json, cache: response.headers.get("cache-control") };
  } finally { server.close(); await once(server, "close"); }
}
test("GET /health confirms database readiness without bearer", async () => {
  const r = await request(true, "/health");
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { status: "ok", service: "dsuc-api" });
  assert.equal(r.cache, "no-store");
});
test("GET /health never reports healthy when DB is down", async () => {
  const r = await request(false, "/health");
  assert.equal(r.status, 503);
  assert.deepEqual(r.json, { error: { code: "service_unavailable", message: "Service unavailable" } });
});
test("protected endpoints fail closed when no auth services are configured", async () => {
  const r = await request(true, "/me");
  assert.equal(r.status, 503);
  assert.equal(r.json.error.code, "service_unavailable");
});
test("unsupported health methods return 405 without content", async () => {
  const r = await request(true, "/health", "POST");
  assert.equal(r.status, 405);
  assert.equal(r.json.error.code, "method_not_allowed");
});
