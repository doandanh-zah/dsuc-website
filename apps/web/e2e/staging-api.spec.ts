import { expect, test } from "@playwright/test";
import { matchesLearnerSchema } from "../lib/api/learner-contract";
import { apiPath, bootstrap, jsonResponse, navigate, protectRequests, screenshot, waitForApi } from "./staging/browser";
import { membersHref, readStagingSettings, validHealth } from "./staging/settings.cjs";

// Other local suites discover this file, but only the staging config may register remote tests.
if (process.env.DSUC_STAGING_ACTIVE_CONFIG === "1") {
  const staging = readStagingSettings();

  test("@health B1 health returns only the public readiness shape", async ({ request }) => {
    const response = await request.get(`${staging.apiURL}/health`, { maxRedirects: 0 });
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"] || "").toMatch(/^application\/json\b/i);
    expect(validHealth(await response.json().catch(() => null)), "Health must contain exactly status=ok and service=dsuc-api; no other fields or secrets").toBe(true);
  });

  if (staging.feURL) {
    test("@cors browser reads B1 health from the staging FE origin", async ({ page }) => {
      const safety = await protectRequests(page, staging);
      // A real text document retains the FE origin without starting the landing SDK.
      const document = await safety.guard(page.goto("/robots.txt"));
      expect(document?.status(), "CORS entry must be the real FE text document").toBe(200);
      expect(document?.headers()["content-type"] || "").toMatch(/^text\/plain\b/i);
      expect(await page.evaluate(() => window.location.origin)).toBe(staging.feURL);
      const result = await safety.guard(page.evaluate(async (url) => {
        try {
          const response = await fetch(`${url}/health`, {
            mode: "cors", credentials: "omit", headers: { "Content-Type": "application/json" }, redirect: "error",
          });
          return { ok: response.ok, json: /^application\/json\b/i.test(response.headers.get("content-type") || ""), body: await response.json() };
        } catch { return { ok: false, json: false, body: null }; }
      }, staging.apiURL));
      expect(result.ok, "Browser health fetch, including a real Content-Type preflight, must succeed").toBe(true);
      expect(result.json).toBe(true);
      expect(validHealth(result.body)).toBe(true);
      if (staging.mode === "auth") safety.assertPolicyClean();
      else safety.assertClean();
    });

    test("@cors auth preflight allows the exact FE origin and auth headers", async ({ request }) => {
      const response = await request.fetch(`${staging.apiURL}/auth/session`, {
        method: "OPTIONS", maxRedirects: 0,
        headers: {
          Origin: staging.feURL!, "Access-Control-Request-Method": "POST",
          "Access-Control-Request-Headers": "authorization,content-type",
        },
      });
      expect([200, 204].includes(response.status()), "OPTIONS must succeed without login").toBe(true);
      const headers = response.headers();
      expect(headers["access-control-allow-origin"]).toBe(staging.feURL);
      expect((headers["access-control-allow-methods"] || "").toUpperCase().split(/\s*,\s*/)).toContain("POST");
      const allowed = (headers["access-control-allow-headers"] || "").toLowerCase().split(/\s*,\s*/);
      expect(allowed).toContain("authorization");
      expect(allowed).toContain("content-type");
    });
  }

  if (staging.mode === "auth") {
    test("@auth B2 bearer bootstrap and reload preserve the dedicated account permissions", async ({ page }, info) => {
      const safety = await protectRequests(page, staging, { allowBootstrap: true });
      const outsideB2: Record<string, number> = {};
      page.on("response", (response) => {
        const path = apiPath(staging, response.url());
        if (path !== null && path !== "/auth/session" && path !== "/health") {
          const status = String(response.status());
          outsideB2[status] = (outsideB2[status] || 0) + 1;
        }
      });
      type Check = "bootstrap" | "reload" | "requestPolicy";
      const checks: Record<Check, string> = { bootstrap: "NOT RUN", reload: "NOT RUN", requestPolicy: "NOT RUN" };
      let active: Check = "bootstrap";
      try {
        const first = await safety.guard(test.step("B2 real Bearer, exact CORS origin, AuthSession schema and derived RBAC", async () => {
          const response = waitForApi(page, staging, "/auth/session", "POST");
          await page.goto("/profile", { waitUntil: "domcontentloaded" });
          return bootstrap(await response, staging);
        }));
        checks.bootstrap = "PASS";
        active = "reload";
        await safety.guard(test.step("B2 reload restores the same account with stable role, position and admin flag", async () => {
          const response = waitForApi(page, staging, "/auth/session", "POST");
          await page.reload({ waitUntil: "domcontentloaded" });
          const restored = await bootstrap(await response, staging);
          expect(JSON.stringify(restored) === JSON.stringify(first), "Role, position and derived admin flag must survive reload").toBe(true);
        }));
        checks.reload = "PASS";
        active = "requestPolicy";
        safety.assertPolicyClean();
        checks.requestPolicy = "PASS";
      } catch (error) {
        checks[active] = "FAIL";
        throw error;
      } finally {
        await info.attach("B2-auth-scope", {
          contentType: "application/json",
          body: Buffer.from(JSON.stringify({
            scope: "B2 auth only", checks, outsideB2ResponseCounts: outsideB2,
            unscopedPageErrorCount: safety.pageErrorCount(),
            notRun: ["B3/B4 features", "UI rendering acceptance", "logout/relogin", "expired/revoked session", "locked account", "server admin guard matrix"],
          })),
        });
      }
    });
  }

  if (staging.publicFixtures) {
    test("@public landing uses staging public endpoints without a session", async ({ page }, info) => {
      const safety = await protectRequests(page, staging);
      const stats = waitForApi(page, staging, "/public/stats");
      const partners = waitForApi(page, staging, "/public/partners");
      await page.goto("/");
      await jsonResponse(await stats, ["SiteStat"]);
      await jsonResponse(await partners, ["Partner"]);
      await expect(page.getByRole("button", { name: "Đăng nhập", exact: true }).last()).toBeVisible();
      await expect(page.getByRole("main")).toBeVisible();
      await screenshot(page, info, "landing");
      safety.assertClean();
    });

    for (const state of ["valid", "revoked", "missing"] as const) {
      test(`@public certificate ${state} is verified without login`, async ({ page, request }, info) => {
        const code = staging.publicFixtures![state];
        const status = state === "missing" ? 404 : 200;
        const response = await request.get(`${staging.apiURL}/certificates/${code}`, { maxRedirects: 0 });
        expect(response.status()).toBe(status);
        expect(response.headers()["content-type"] || "").toMatch(/^application\/json\b/i);
        const body = await response.json().catch(() => null);
        if (state === "missing") {
          expect(typeof body?.error?.code === "string").toBe(true);
        } else {
          expect(matchesLearnerSchema("VerifiedCertificate", body), "Public certificate response must match the contract").toBe(true);
          expect(body?.status === state).toBe(true);
          const allowed = ["id", "course_slug", "course_title", "issued_at", "certificate_url", "holder_name", "issuer", "status", "revoked_at"];
          expect(Object.keys(body).every((key) => allowed.includes(key)), "Public verification must not expose email, wallet, user id or other fields").toBe(true);
        }
        const safety = await protectRequests(page, staging);
        let bootstrapped = false;
        page.on("request", (req) => { if (req.url() === `${staging.apiURL}/auth/session`) bootstrapped = true; });
        const lookup = waitForApi(page, staging, `/certificates/${code}`);
        await page.goto(`/verify/${code}`);
        const browserLookup = await lookup;
        expect(browserLookup.status(), "The browser must call the declared remote API with mock disabled").toBe(status);
        if (state !== "missing") await jsonResponse(browserLookup, "VerifiedCertificate");
        const label = state === "valid" ? "Chứng chỉ hợp lệ" : state === "revoked" ? "Chứng chỉ đã bị thu hồi" : "Không tìm thấy chứng chỉ";
        await expect(page.getByText(label, { exact: true })).toBeVisible();
        expect(bootstrapped, "Public verification must not bootstrap an authenticated session").toBe(false);
        await screenshot(page, info, `verify-${state}`);
        safety.assertClean();
      });
    }
  }

  if (staging.learner) {
    test("@learner real session bootstraps HOME, Profile, Members and Academy reads", async ({ page }, info) => {
      const fixture = staging.learner!;
      const safety = await protectRequests(page, staging, { allowBootstrap: true });
      const session = waitForApi(page, staging, "/auth/session", "POST");
      const learning = waitForApi(page, staging, "/me/learning");
      const featured = waitForApi(page, staging, "/members/featured");
      await page.goto("/");
      await bootstrap(await session, staging);
      await jsonResponse(await learning, ["LearningItem"]);
      await jsonResponse(await featured, ["FeaturedMember"]);
      await expect(page.locator("#home-title")).toBeVisible();
      await screenshot(page, info, "home");

      await navigate(page, staging, "/profile", "/me/badges", ["Badge"]);
      await expect(page.locator("#profile-title")).toBeVisible();
      await screenshot(page, info, "profile");

      const directory = waitForApi(page, staging, "/members");
      await navigate(page, staging, membersHref(fixture.department), "/members", "MembersPage");
      expect(new URL((await directory).request().url()).searchParams.get("dept") === fixture.department, "The API query must preserve the exact opaque department key").toBe(true);
      await expect(page.getByRole("heading", { level: 1, name: "Member & Mentor", exact: true })).toBeVisible();
      await expect(page.getByText("Chưa tải được danh bạ", { exact: true })).toHaveCount(0);
      const member = await navigate(page, staging, `/members/${fixture.memberHandle}`, `/members/${fixture.memberHandle}`, "MemberDetail");
      await expect(page.locator("#member-title")).toContainText(String(member.display_name || member.handle));
      await screenshot(page, info, "member");

      await navigate(page, staging, "/academy", "/courses", ["CourseSummary"]);
      await expect(page.locator(`a[href="/academy/${fixture.courseSlug}"], a[href="/academy/${fixture.courseSlug}#chung-chi"]`).first()).toBeVisible();
      await screenshot(page, info, "academy");
      const course = await navigate(page, staging, `/academy/${fixture.courseSlug}`, `/courses/${fixture.courseSlug}`, "CourseDetail");
      await expect(page.getByRole("heading", { level: 1, name: String(course.title), exact: true })).toBeVisible();
      const lesson = await navigate(page, staging, `/academy/${fixture.courseSlug}/${fixture.lessonId}`, `/lessons/${fixture.lessonId}`, "LessonDetail");
      expect(lesson.course_slug === fixture.courseSlug).toBe(true);
      await expect(page.getByRole("heading", { level: 1, name: String(lesson.title), exact: true })).toBeVisible();
      await screenshot(page, info, "lesson");
      const testInfo = await navigate(page, staging, `/academy/${fixture.courseSlug}/test/${fixture.testId}`, `/tests/${fixture.testId}`, "TestInfo");
      expect(testInfo.course_slug === fixture.courseSlug).toBe(true);
      await expect(page.getByRole("heading", { level: 1, name: String(testInfo.title), exact: true })).toBeVisible();
      await screenshot(page, info, "test-intro");
      safety.assertClean();
    });
  }

  if (staging.submit) {
    test("@submit consume one explicitly approved disposable non-final test attempt", async ({ page }, info) => {
      const fixture = staging.learner!;
      const testId = staging.submit!.testId;
      const safety = await protectRequests(page, staging, { allowBootstrap: true, submitTestId: testId });
      const testInfo = await navigate(page, staging, `/academy/${fixture.courseSlug}/test/${testId}`, `/tests/${testId}`, "TestInfo");
      expect(testInfo.is_final === false && testInfo.passed === false && testInfo.open_attempt_id === null, "Use a fresh non-final test without an existing attempt or certificate outcome").toBe(true);
      expect(testInfo.course_slug === fixture.courseSlug).toBe(true);
      expect(Number(testInfo.attempts_used) < Number(testInfo.max_attempts)).toBe(true);
      expect(Number(testInfo.pass_percent) > 0 && Number(testInfo.question_count) > 0).toBe(true);
      const attemptResponse = waitForApi(page, staging, `/tests/${testId}/attempts`, "POST");
      await page.getByRole("button", { name: "Bắt đầu làm bài", exact: true }).click();
      const attempt = await jsonResponse(await attemptResponse, "Attempt");
      expect(typeof attempt.id === "string").toBe(true);
      expect(Date.parse(String(attempt.expires_at)) > Date.now() + 60_000, "A disposable attempt must have at least a minute remaining").toBe(true);
      safety.allowAttempt(String(attempt.id));
      await page.getByRole("button", { name: "Nộp bài", exact: true }).first().click();
      const result = waitForApi(page, staging, `/tests/attempts/${encodeURIComponent(String(attempt.id))}/submit`, "POST");
      await page.getByRole("dialog", { name: "Nộp bài test?" }).getByRole("button", { name: "Nộp bài", exact: true }).click();
      await jsonResponse(await result, "TestResult");
      await expect(page.getByText("Chưa đạt", { exact: true })).toBeVisible();
      await screenshot(page, info, "test-result");
      safety.assertClean();
    });
  }
}
