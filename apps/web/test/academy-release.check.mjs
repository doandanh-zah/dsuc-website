import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

// Run from apps/web after a clean production API=0 build. Cache/source fixtures are not artifacts.
const output = new URL("../../../docs/qa/academy-real-data/", import.meta.url);
const findings = [];
const markers = ["dsuc.mockAcademy", "dsuc.mockPlayground", "DSUC-RA-7K2Q9F", "Counter có giới hạn", "gradeMockRequests"];
let inspectedJavaScriptFiles = 0, inspectedTraces = 0;
function visit(root) {
  if (!fs.existsSync(root)) return;
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    const file = path.join(root, entry.name);
    if (entry.isDirectory()) { visit(file); continue; }
    if (file.endsWith(".js")) {
      inspectedJavaScriptFiles++;
      const text = fs.readFileSync(file, "utf8").replace(/\\u([0-9a-f]{4})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
      const found = markers.filter((marker) => text.includes(marker));
      if (found.length) findings.push({ file, markers: found });
    }
    if (file.endsWith(".nft.json")) {
      inspectedTraces++;
      const traced = JSON.parse(fs.readFileSync(file, "utf8")).files ?? [];
      const found = traced.filter((name) => /test\/fixtures\/media\/mock|lib\/mock-server\//.test(name));
      if (found.length) findings.push({ file, fixtureTraces: found });
    }
  }
}
if (!fs.existsSync(".next/BUILD_ID")) throw new Error("A completed production build is required");
visit(".next/static"); visit(".next/server");
const publicDemoAssets = fs.existsSync("public/images/mock");
if (publicDemoAssets) findings.push({ file: "public/images/mock", error: "Demo assets still exposed from public" });
if (!inspectedJavaScriptFiles || !inspectedTraces) throw new Error("Build artifact scan was incomplete");
const sourceHead = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
const buildId = fs.readFileSync(".next/BUILD_ID", "utf8").trim();
const report = { mode: "production API=0 artifact inspection", sourceHead, buildId, inspectedJavaScriptFiles, inspectedTraces,
  publicDemoAssets, findings, status: findings.length ? "failed" : "passed" };
fs.mkdirSync(output, { recursive: true });
fs.writeFileSync(new URL("release-bundle-results.json", output), JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify(report, null, 2));
if (findings.length) process.exitCode = 1;

// Optional: check the same compiled application running locally, never a hosted deployment.
if (process.env.ACADEMY_RELEASE_HTTP && !findings.length) {
  const origin = new URL(process.env.ACADEMY_RELEASE_HTTP);
  if (origin.hostname !== "127.0.0.1" || origin.protocol !== "http:") throw new Error("Loopback HTTP only");
  const inventory = JSON.parse(fs.readFileSync(new URL("mock-media-inventory.json", output), "utf8")).assets;
  const requests = [];
  for (const asset of inventory) {
    const response = await fetch(new URL(asset.url, origin));
    requests.push({ path: asset.url, status: response.status });
  }
  const grading = await fetch(new URL("/api/mock-academy", origin), { method: "POST", body: "[]", headers: { "Content-Type": "application/json" } });
  requests.push({ path: "/api/mock-academy", method: "POST", status: grading.status });
  const http = { sourceHead, buildId, origin: origin.origin, requests, status: requests.every((request) => request.status === 404) ? "passed" : "failed" };
  fs.writeFileSync(new URL("release-http-results.json", output), JSON.stringify(http, null, 2) + "\n");
  console.log(JSON.stringify(http, null, 2));
  if (http.status !== "passed") process.exitCode = 1;
}
