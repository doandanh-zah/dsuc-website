import fs from "node:fs";
import { chromium, expect } from "@playwright/test";

// Run from apps/web against the existing loopback fixture and development test session.
const WEB = "http://127.0.0.1:3411";
const API = "http://127.0.0.1:3410";
const output = new URL("../../../docs/qa/academy-submission-integrity/", import.meta.url);
const summary = [];
fs.mkdirSync(output, { recursive: true });

const options = (count) => Array.from({ length: count }, (_, i) => ({ id: `option-${i + 1}`, text: `Phương án ${i + 1}` }));
const question = (id, count) => ({ id, type: "choice", prompt: "Chọn phương án cuối cùng", options: options(count) });
const result = (auto) => ({
  attempt_id: "http-attempt", score: 1, total: 1, percent: 100, passed: true, pass_percent: 80,
  duration_seconds: 2, attempt_number: 1, max_attempts: 3, attempts_left: 2,
  next_attempt_at: null, submitted_at: new Date().toISOString(), auto_submitted: auto,
  review: [], unlocked: null,
});

const browser = await chromium.launch();
try {
  for (const width of [1440, 390]) {
    for (const scenario of ["manual-save-retry", "timeout", "lesson-21"]) {
      await fetch(`${API}/__test/reset`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      const context = await browser.newContext({ viewport: { width, height: width === 1440 ? 900 : 844 }, reducedMotion: "reduce" });
      await context.addInitScript(() => sessionStorage.setItem("dsuc.e2e.token", "dsuc-e2e-token"));
      const page = await context.newPage();
      const errors = [], saves = [], submissions = [], lessonAnswers = [];
      let failSave = true, failSubmit = scenario === "timeout";
      page.on("pageerror", (error) => errors.push(error.message));
      const errorResponse = (route) => route.fulfill({ status: 503, json: { error: { code: "service_unavailable", message: "Fixture unavailable" } }, headers: { "Access-Control-Allow-Origin": WEB } });
      await page.route(`${API}/courses/http-solana`, async (route) => {
        const response = await route.fetch(), detail = await response.json();
        detail.certificate = { enabled: false, requirement: "Khoá này không cấp chứng chỉ.", earned_at: null };
        await route.fulfill({ response, json: detail });
      });
      await page.route(/^http:\/\/127\.0\.0\.1:3410\/tests\/http-test(?:\/attempts)?(?:\?.*)?$/, async (route) => {
        if (!["GET", "POST"].includes(route.request().method())) { await route.continue(); return; }
        const response = await route.fetch(), data = await response.json();
        if (route.request().method() === "GET") {
          data.is_final = true; data.question_count = 1;
        } else {
          data.questions = [question("http-question", scenario === "timeout" ? 7 : 20)];
          data.expires_at = new Date(Date.now() + (scenario === "timeout" ? 1800 : 600_000)).toISOString();
        }
        await route.fulfill({ response, json: data });
      });
      await page.route(`${API}/tests/attempts/http-attempt`, async (route) => {
        if (route.request().method() !== "PATCH") { await route.continue(); return; }
        saves.push(route.request().postDataJSON());
        if (failSave) { await errorResponse(route); return; }
        await route.fulfill({ status: 200, json: { saved_at: new Date().toISOString() }, headers: { "Access-Control-Allow-Origin": WEB } });
      });
      await page.route(`${API}/tests/attempts/http-attempt/submit`, async (route) => {
        if (route.request().method() !== "POST") { await route.continue(); return; }
        submissions.push(route.request().method());
        if (failSubmit) { await errorResponse(route); return; }
        await route.fulfill({ status: 200, json: result(scenario === "timeout"), headers: { "Access-Control-Allow-Origin": WEB } });
      });
      await page.route(`${API}/lessons/http-lesson`, async (route) => {
        const response = await route.fetch(), lesson = await response.json();
        lesson.kind = "quiz"; lesson.content = { type: "quiz", intro: "Bộ câu hỏi kiểm tra tích hợp local." };
        lesson.questions = Array.from({ length: 21 }, (_, i) => question(`lesson-question-${i + 1}`, 7));
        lesson.answers = [];
        await route.fulfill({ response, json: lesson });
      });
      await page.route(`${API}/lessons/http-lesson/answers`, async (route) => {
        if (route.request().method() !== "POST") { await route.continue(); return; }
        const body = route.request().postDataJSON(); lessonAnswers.push(body);
        await route.fulfill({ status: 200, json: { ...body, correct: true, correct_answer: null, explanation: null }, headers: { "Access-Control-Allow-Origin": WEB } });
      });

      if (scenario === "lesson-21") {
        await page.goto(`${WEB}/academy/http-solana/http-lesson`);
        await expect(page.locator("fieldset")).toHaveCount(21);
        const last = page.locator('fieldset[aria-labelledby="q-lesson-question-21"]');
        await last.getByRole("button", { name: "Phương án 7", exact: true }).click();
        await expect(last.getByRole("status")).toHaveText("Đúng.");
        expect(lessonAnswers).toEqual([{ question_id: "lesson-question-21", answer: "option-7" }]);
      } else {
        await page.goto(`${WEB}/academy/http-solana/test/http-test`);
        await page.getByRole("button", { name: "Bắt đầu làm bài", exact: true }).click();
        const count = scenario === "timeout" ? 7 : 20;
        await expect(page.getByRole("radio")).toHaveCount(count);
        await page.getByRole("radio").filter({ hasText: `Phương án ${count}` }).click();
        if (scenario === "manual-save-retry") {
          await page.getByRole("button", { name: "Nộp bài", exact: true }).first().click();
          const dialog = page.getByRole("dialog", { name: "Nộp bài test?", exact: true });
          await dialog.getByRole("button", { name: "Nộp bài", exact: true }).click();
          await expect(dialog.getByRole("alert")).toContainText("Bài chưa được nộp");
          expect(submissions).toHaveLength(0);
          await page.screenshot({ path: new URL(`manual-save-error-${width}.png`, output).pathname, fullPage: true, style: "nextjs-portal { display: none; }" });
          failSave = false;
          await dialog.getByRole("button", { name: "Nộp bài", exact: true }).click();
          await expect(page.getByRole("heading", { name: "Thông tin chứng chỉ", exact: true })).toBeVisible();
          await expect(page.getByText("Đã đủ điều kiện nhận chứng chỉ", { exact: true })).toHaveCount(0);
          await expect(page.getByRole("link", { name: "Xem chứng chỉ", exact: true })).toHaveCount(0);
          expect(saves.at(-1).answers["http-question"]).toBe("option-20");
          expect(submissions).toHaveLength(1);
          await page.screenshot({ path: new URL(`neutral-result-${width}.png`, output).pathname, fullPage: true, style: "nextjs-portal { display: none; }" });
          await page.getByRole("link", { name: "Về trang khoá", exact: true }).click();
          await expect(page.getByText("Khoá này không cấp chứng chỉ.", { exact: true })).toBeVisible();
          await expect(page.getByRole("link", { name: "Xem chứng chỉ", exact: true })).toHaveCount(0);
        } else {
          await expect(page.getByRole("alert").filter({ hasText: "Đã hết giờ" })).toContainText("đáp án mới chưa lưu sẽ không được tính");
          await expect(page.getByRole("button", { name: "Thử lại", exact: true })).toBeEnabled();
          expect(submissions).toHaveLength(1);
          const previousSaves = saves.length;
          await page.waitForTimeout(2200);
          expect(submissions).toHaveLength(1); expect(saves).toHaveLength(previousSaves);
          await expect(page.getByRole("radio").first()).toBeDisabled();
          await page.screenshot({ path: new URL(`timeout-${width}.png`, output).pathname, fullPage: true, style: "nextjs-portal { display: none; }" });
          failSubmit = false;
          await page.getByRole("button", { name: "Thử lại", exact: true }).click();
          await expect(page.getByRole("heading", { name: "Thông tin chứng chỉ", exact: true })).toBeVisible();
          expect(submissions).toHaveLength(2); expect(saves).toHaveLength(previousSaves);
        }
      }
      expect(errors).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
      summary.push({ width, scenario, passed: true, saves: saves.length, submitRequests: submissions.length, lessonAnswers: lessonAnswers.length, javascriptErrors: errors });
      await context.close();
    }
  }
  fs.writeFileSync(new URL("browser-results.json", output), JSON.stringify({ source: "Loopback HTTP fixtures; course, attempt and result response overrides; remote Academy NOT RUN", cases: summary }, null, 2) + "\n");
  console.log(JSON.stringify(summary, null, 2));
} finally { await browser.close(); }
