import http from "node:http";
import fs from "node:fs";
import assert from "node:assert/strict";
import { once } from "node:events";
import { chromium, expect } from "@playwright/test";

// Development-only loopback fixture. This does not verify remote authentication or persistence.
const fixtures = JSON.parse(fs.readFileSync(new URL("../e2e/fixtures/learner.json", import.meta.url), "utf8"));
const output = new URL("./evidence/profile-project-readiness/", import.meta.url);
fs.mkdirSync(output, { recursive: true });
const me = { ...fixtures.me, role: "member", position: null, member_number: null };
let projects = [];
const outcomes = [];
const server = http.createServer(async (request, response) => {
  response.setHeader("Access-Control-Allow-Origin", "http://127.0.0.1:3421");
  response.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
  response.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, OPTIONS");
  response.setHeader("Cache-Control", "no-store");
  if (request.method === "OPTIONS") { response.writeHead(204).end(); return; }
  const send = (status, value) => response.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(value));
  const path = new URL(request.url, "http://127.0.0.1").pathname;
  const empty = new Set(["/public/stats", "/public/partners", "/members/featured", "/courses", "/me/learning", "/me/badges", "/me/certificates"]);
  if (empty.has(path)) { send(200, []); return; }
  if (path === "/departments") { send(200, [{ key: "Technical", name: "Technical", lead_user_id: null, lead: null, member_count: 1 }]); return; }
  if (request.headers.authorization !== "Bearer dsuc-e2e-token") { send(401, { error: { code: "unauthorized", message: "Loopback fixture login required" } }); return; }
  let raw = "";
  for await (const chunk of request) raw += chunk;
  const body = raw ? JSON.parse(raw) : {};
  if (path === "/auth/session") { send(200, { user: me, isAdmin: false }); return; }
  if (path === "/me") { send(200, me); return; }
  if (path === "/me/projects" && request.method === "GET") { send(200, projects); return; }
  if (path === "/me/projects" && request.method === "POST") {
    if (body.title === "Conflict fixture") {
      outcomes.push(409); send(409, { error: { code: "project_conflict", message: "Fixture conflict", field: "title" } }); return;
    }
    if (body.title === "Validation fixture") {
      outcomes.push(422); send(422, { error: { code: "invalid_field", message: "Fixture validation", field: "repo_url" } }); return;
    }
    assert.equal(body.image_url, null); assert.equal(body.description, null); assert.equal(body.result, null);
    const project = { id: "9dc971f6-8d62-4b17-9c11-43fbe947c42a", ...body };
    projects.push(project); outcomes.push(201); send(201, project); return;
  }
  send(404, { error: { code: "not_found", message: "Unknown fixture route" } });
});
let browser;
try {
  server.listen(3420, "127.0.0.1"); await once(server, "listening");
  browser = await chromium.launch({ headless: true });
  for (const width of [1440, 390]) {
    projects = [];
    const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 1000 }, reducedMotion: "reduce" });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    const capture = async (name, fullPage = false) => {
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await page.screenshot({ path: new URL(`${name}-${width}.png`, output).pathname, fullPage, style: "nextjs-portal { display: none; }" });
    };
    await page.goto("http://127.0.0.1:3421/", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Đăng nhập", exact: true }).last().click();
    await expect(page.locator("#home-title")).toContainText(me.display_name);
    await page.goto("http://127.0.0.1:3421/profile", { waitUntil: "networkidle" });
    await expect(page.locator("#profile-title")).toHaveText(me.display_name);
    await expect(page.getByRole("link", { name: /Trang công khai/ })).toHaveCount(0);
    await expect(page.locator(`a[href="/members/${me.handle}"]`)).toHaveCount(0);
    await expect(page.getByText("#—", { exact: true })).toBeVisible();
    await capture("profile-unassigned", true);
    await page.goto("http://127.0.0.1:3421/profile/edit", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Thêm dự án đầu tiên", exact: true }).click();
    const drawer = page.getByRole("dialog", { name: "Thêm dự án", exact: true });
    const title = drawer.getByLabel("Tên dự án", { exact: true });
    const repo = drawer.getByLabel("Link mã nguồn (không bắt buộc)", { exact: true });
    const save = drawer.getByRole("button", { name: "Lưu dự án", exact: true });
    await title.fill("Conflict fixture"); await repo.fill("https://localhost/repo"); await save.click();
    await expect(title).toHaveAttribute("aria-invalid", "true"); await expect(title).toBeFocused();
    await capture("project-409-focus");
    await title.fill("Validation fixture"); await expect(title).not.toHaveAttribute("aria-invalid", "true"); await save.click();
    await expect(repo).toHaveAttribute("aria-invalid", "true"); await expect(repo).toBeFocused();
    const noteId = await repo.getAttribute("aria-describedby");
    await page.locator(`[id="${noteId}"]`).scrollIntoViewIfNeeded();
    await expect(repo).toBeFocused();
    await capture("project-422-focus");
    await title.fill("Corrected project"); await repo.fill("https://localhost/corrected");
    await expect(repo).not.toHaveAttribute("aria-invalid", "true"); await save.click();
    await expect(drawer).not.toBeVisible();
    await expect(page.getByText("Corrected project", { exact: true })).toBeVisible();
    assert.deepEqual(errors, []);
    await context.close();
  }
  assert.deepEqual(outcomes, [409, 422, 201, 409, 422, 201]);
  console.log("Loopback HTTP evidence passed at 1440/390: nullable profile publication, 409/422 field focus, correction and save. Remote authentication and persistence NOT RUN.");
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
