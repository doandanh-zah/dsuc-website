import fs from "node:fs";
import { chromium, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// Loopback HTTP fixture only; run with the existing playwright.api.config.ts session settings.
const WEB = "http://127.0.0.1:3411", API = "http://127.0.0.1:3410";
const output = new URL("../../../docs/qa/academy-real-data/", import.meta.url);
const results = [];
const exercise = {
  id: "api-exercise", title: "Exercise fixture", description: "Local gate check only.",
  course_slug: null, course_title: null, chapter: null, lesson: null, question_id: null,
  cluster: "devnet", program: { id: "11111111111111111111111111111111", name: "fixture", idl: { instructions: [] } },
  files: [{ path: "client.ts", content: "export async function main() {}", readonly: false, language: "typescript" },
    { path: "test.ts", content: "", readonly: true, language: "typescript" }],
  entry: "client.ts", test_files: ["test.ts"], tests: [{ name: "Fixture test" }], hints: [], submission: null,
};
fs.mkdirSync(output, { recursive: true });
const browser = await chromium.launch();
try {
  for (const width of [1440, 390]) {
    await fetch(`${API}/__test/reset`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    const context = await browser.newContext({ viewport: { width, height: width === 1440 ? 900 : 844 }, reducedMotion: "reduce" });
    await context.addInitScript(() => {
      sessionStorage.setItem("dsuc.e2e.token", "dsuc-e2e-token");
      for (const key of ["dsuc.mockAcademy", "dsuc.mockAcademyCatalog", "dsuc.mockCourses", "dsuc.mockLearning", "dsuc.mockBadges"])
        localStorage.setItem(key, JSON.stringify([{ title: "Poisoned local demo", progress: 100 }]));
    });
    const page = await context.newPage(), errors = [], mutations = [], unwanted = [], extraQueries = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (url.origin === API && url.searchParams.has("r")) extraQueries.push(request.url());
      if (url.origin === API && !["GET", "OPTIONS"].includes(request.method()) && url.pathname !== "/auth/session") mutations.push(`${request.method()} ${url.pathname}`);
      if (/\/images\/mock\/|\/api\/mock-academy|youtube|\.solana\.com/.test(request.url())) unwanted.push(request.url());
    });
    let failCourses = false, failLearning = false, releaseCatalog;
    const catalogGate = new Promise((resolve) => { releaseCatalog = resolve; });
    let holdCatalog = true;
    const respond = (route, status, json) => route.fulfill({ status, json, headers: { "Access-Control-Allow-Origin": WEB } });
    await page.route(`${API}/**`, async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (route.request().method() !== "GET") return route.continue();
      if (path === "/tracks" || path === "/courses") {
        if (holdCatalog) await catalogGate;
        return respond(route, failCourses ? 503 : 200, failCourses ? { error: { code: "service_unavailable", message: "Unavailable" } } : []);
      }
      if (path === "/me/learning") return respond(route, failLearning ? 503 : 200,
        failLearning ? { error: { code: "service_unavailable", message: "Unavailable" } } : []);
      if (path === "/me/certificates") return respond(route, 200, []);
      if (path === "/exercises/api-exercise") return respond(route, 200, exercise);
      if (/^\/(courses|lessons|tests|exercises)\//.test(path))
        return respond(route, 404, { error: { code: "not_found", message: "Not found" } });
      return route.continue();
    });
    const capture = async (name, scope = page.locator("main")) => {
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await expect(page.getByText("Poisoned local demo")).toHaveCount(0);
      const violations = (await new AxeBuilder({ page }).include("main").analyze()).violations
        .filter((v) => v.impact === "serious" || v.impact === "critical");
      expect(violations.map((v) => v.id)).toEqual([]);
      await scope.screenshot({ path: new URL(`${name}-${width}.png`, output).pathname, style: "nextjs-portal { display: none; }" });
      results.push({ width, scenario: name, seriousOrCriticalAxeViolations: 0, horizontalOverflow: false, status: "passed" });
    };

    await page.goto(`${WEB}/academy`);
    await expect(page.locator('[aria-label="Đang tải khoá học"]')).toBeVisible();
    holdCatalog = false; releaseCatalog();
    await expect(page.getByRole("heading", { name: "Chưa có khoá học nào", exact: true })).toBeVisible();
    await expect(page.locator('a[href^="/academy/"]')).toHaveCount(0);
    await capture("catalog-empty");

    failCourses = true;
    await page.reload();
    await expect(page.getByRole("heading", { name: "Không tải được khoá học", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Không tải được lộ trình", exact: true })).toBeVisible();
    await capture("catalog-error");
    failCourses = false;
    await page.getByRole("button", { name: "Thử lại", exact: true }).first().click();
    await expect(page.getByRole("heading", { name: "Chưa có khoá học nào", exact: true })).toBeVisible();

    await page.goto(WEB);
    await expect(page.locator("#home-academy-title")).toBeVisible();
    const section = page.locator('section[aria-labelledby="home-academy-title"]');
    await expect(section.getByRole("heading", { name: "Chưa có khoá học nào", exact: true })).toBeVisible();
    await capture("home-empty", section);
    failLearning = true;
    await page.reload();
    await expect(section.getByRole("alert")).toContainText("Không tải được dữ liệu Academy");
    await expect(section.getByRole("heading", { name: "Chưa có khoá học nào", exact: true })).toHaveCount(0);
    await capture("home-error", section);
    failLearning = false;
    await section.getByRole("button", { name: "Thử lại", exact: true }).click();
    await expect(section.getByRole("heading", { name: "Chưa có khoá học nào", exact: true })).toBeVisible();

    for (const [path, title] of [
      ["/academy/absent", "Không tìm thấy khoá học"],
      ["/academy/absent/absent-lesson", "Không tìm thấy bài học"],
      ["/academy/absent/test/absent-test", "Không tìm thấy bài test"],
      ["/playground", "Chưa chọn bài tập"],
      ["/playground?exercise=absent", "Không tìm thấy bài tập"],
      ["/playground?exercise=api-exercise", "Playground chưa sẵn sàng"],
    ]) {
      await page.goto(`${WEB}${path}`);
      await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
      await expect(page.locator("iframe,textarea,[role=textbox]")).toHaveCount(0);
      if (title === "Playground chưa sẵn sàng") {
        await expect(page.getByRole("button", { name: /Chạy|Test|Nộp|Airdrop/ })).toHaveCount(0);
        await capture("playground-unavailable");
      }
    }
    expect(await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith("dsuc.playgroundWallet.")))).toEqual([]);
    expect(errors).toEqual([]); expect(mutations).toEqual([]); expect(unwanted).toEqual([]); expect(extraQueries).toEqual([]);
    results.push({ width, scenario: "API-only-health", pageErrors: errors, businessMutations: mutations, mockAssetOrRpcRequests: unwanted, undocumentedRefreshQueries: extraQueries, status: "passed" });
    await context.close();
  }
} finally { await browser.close(); }
fs.writeFileSync(new URL("browser-results.json", output), JSON.stringify({ mode: "loopback HTTP fixture; API mock disabled", results }, null, 2) + "\n");
console.log(JSON.stringify(results, null, 2));
