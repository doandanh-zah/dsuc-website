import http from "node:http";
import fs from "node:fs";
import Ajv from "ajv";

// Public loopback fixture for production-mode certificate metadata/body checks. Never deployed.
const fixtures = JSON.parse(fs.readFileSync(new URL("./fixtures/certificates.json", import.meta.url), "utf8"));
const contract = JSON.parse(fs.readFileSync(new URL("../lib/api/learner-contract.json", import.meta.url), "utf8"));
const ajv = new Ajv({ allErrors: true });
ajv.addSchema({ $id: "contract", components: contract.components });
const check = ajv.compile({ $ref: "contract#/components/schemas/VerifiedCertificate" });
for (const fixture of fixtures) if (!check(fixture)) throw new Error(JSON.stringify(check.errors));
const origins = new Set(["http://localhost:3310", "http://127.0.0.1:3310"]);
const server = http.createServer((request, response) => {
  if (origins.has(request.headers.origin)) response.setHeader("Access-Control-Allow-Origin", request.headers.origin);
  response.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  response.setHeader("Access-Control-Allow-Headers", "Accept, Content-Type");
  response.setHeader("Cache-Control", "no-store");
  if (request.method === "OPTIONS") { response.writeHead(204).end(); return; }
  const path = new URL(request.url, "http://127.0.0.1:3312").pathname;
  const send = (status, json) => response.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(json));
  if (request.method !== "GET" || request.headers.authorization) {
    send(400, { error: { code: "bad_request", message: "Public GET fixture only" } }); return;
  }
  if (path === "/health") { send(200, { status: "ok" }); return; }
  if (path === "/public/stats" || path === "/public/partners") { send(200, []); return; }
  const certificate = fixtures.find((item) => path === `/certificates/${item.id}`);
  if (certificate) { send(200, certificate); return; }
  send(404, { error: { code: "not_found", message: "Not found" } });
});
server.listen(3312, "127.0.0.1", () => console.log("Public certificate fixture listening on 127.0.0.1:3312"));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => server.close(() => process.exit(0)));
