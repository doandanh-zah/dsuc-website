import { expect, test, type Page } from "@playwright/test";

const API = "http://127.0.0.1:3410";
async function login(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).last().click();
  await expect(page.locator("#home-title")).toContainText("Trần Minh Khoa");
}
test.beforeEach(async ({ request }) => { await request.post(`${API}/__test/reset`, { data: {} }); });

test("landing, token login, HOME, profile, members and Academy use HTTP", async ({ page, request }, testInfo) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await login(page);
  await page.goto("/profile");
  await expect(page.locator("#profile-title")).toContainText("Trần Minh Khoa");
  await page.screenshot({ path: testInfo.outputPath(`profile-${testInfo.project.name}.png`), fullPage: true, style: "nextjs-portal { display: none; }" });
  await page.goto("/members");
  await expect(page.getByRole("link", { name: /Trần Minh Khoa/ }).first()).toBeVisible();
  await page.goto("/members/minhkhoa");
  await expect(page.getByRole("heading", { name: "Trần Minh Khoa", exact: true, level: 1 })).toBeVisible();
  await page.goto("/academy");
  await expect(page.getByRole("heading", { name: "Solana qua HTTP", exact: true })).toBeVisible();
  await page.goto("/academy/http-solana");
  await expect(page.getByRole("heading", { name: "Solana qua HTTP", exact: true })).toBeVisible();
  await page.goto("/academy/http-solana/http-lesson");
  await expect(page.getByRole("heading", { name: "Đọc qua API", exact: true })).toBeVisible();
  await page.goto("/academy/http-solana/test/http-test");
  await page.getByRole("button", { name: "Bắt đầu làm bài" }).click();
  await expect(page.getByText("Mạng thực hành của Playground?", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Nộp bài", exact: true }).first().click();
  await page.getByRole("dialog", { name: "Nộp bài test?" }).getByRole("button", { name: "Nộp bài", exact: true }).click();
  await expect(page.getByText("Chưa đạt", { exact: true })).toBeVisible();
  const calls = await (await request.get(`${API}/__test/calls`)).json() as { path: string; method: string; authorized: boolean; sessionReady: boolean }[];
  for (const path of ["/auth/session", "/me/badges", "/members", "/tracks", "/courses", "/courses/http-solana", "/lessons/http-lesson", "/tests/http-test", "/tests/http-test/attempts", "/tests/attempts/http-attempt/submit"]) {
    expect(calls.some((call) => call.path === path && call.authorized), path).toBe(true);
  }
  expect(calls.some((call) => call.path === "/public/stats" && !call.authorized)).toBe(true);
  expect(calls.filter((call) => !call.path.startsWith("/public/") && call.path !== "/auth/session").every((call) => call.sessionReady)).toBe(true);
  expect(errors).toEqual([]);
});

test("verify stays public with the frontend API mock disabled", async ({ page, request }) => {
  await page.goto("/verify/DSUC-RA-7K2Q9F");
  await expect(page.getByText("Chứng chỉ hợp lệ", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Trần Minh Khoa", exact: true, level: 1 })).toBeVisible();
  const calls = await (await request.get(`${API}/__test/calls`)).json() as { path: string }[];
  expect(calls.some((call) => call.path.startsWith("/certificates/"))).toBe(true);
  expect(calls.some((call) => call.path === "/auth/session")).toBe(false);
});

test("401 retries once, then expires the test session", async ({ page, request }) => {
  await login(page);
  await request.post(`${API}/__test/reset`, { data: { failures: [{ path: "/auth/session", method: "POST", status: 401, code: "invalid_token", remaining: -1 }] } });
  await page.goto("/profile");
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("dsuc.e2e.token"))).toBeNull();
  await expect(page.getByRole("button", { name: "Đăng nhập", exact: true }).last()).toBeVisible();
  const calls = await (await request.get(`${API}/__test/calls`)).json() as { path: string }[];
  expect(calls.filter((call) => call.path === "/auth/session")).toHaveLength(2);
});

test("403 shows the existing inline permission notice", async ({ page, request }) => {
  await login(page);
  await request.post(`${API}/__test/reset`, { data: { failures: [{ path: "/auth/session", method: "POST", status: 403, code: "account_locked", remaining: -1 }] } });
  await page.goto("/profile");
  await expect(page.getByRole("alert").filter({ hasText: "Tài khoản đã bị khoá" })).toBeVisible();
});

test("an endpoint-level 403 keeps the session and explains the denied course", async ({ page, request }) => {
  await login(page);
  await request.post(`${API}/__test/reset`, { data: { failures: [{ path: "/courses/http-solana", method: "GET", status: 403, code: "members_only", remaining: -1 }] } });
  await page.goto("/academy/http-solana");
  await expect(page.getByRole("heading", { name: "Không đủ quyền" })).toBeVisible();
  await expect(page.getByText("Khoá học này chỉ dành cho thành viên CLB.")).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("dsuc.e2e.token"))).toBe("dsuc-e2e-token");
});

test("409 and 422 mark the handle field; a corrected save refreshes /me and survives reload", async ({ page, request }) => {
  await login(page);
  await page.goto("/profile/edit");
  const handle = page.getByLabel("Handle", { exact: true });
  await handle.fill("takenhandle");
  await page.getByRole("button", { name: "Lưu thay đổi" }).click();
  await expect(handle).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText("Handle này đã có người dùng. Thử một handle khác.", { exact: true })).toBeVisible();
  await handle.fill("invalidhandle");
  await page.getByRole("button", { name: "Lưu thay đổi" }).click();
  await expect(handle).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText(/Handle cần 3–20 ký tự/)).toBeVisible();
  const sessionCount = async () => {
    const calls = await (await request.get(`${API}/__test/calls`)).json() as { path: string }[];
    return calls.filter((call) => call.path === "/auth/session").length;
  };
  const beforeSave = await sessionCount();
  await handle.fill("validhandle");
  await page.getByRole("button", { name: "Lưu thay đổi" }).click();
  await expect(page).toHaveURL(/\/profile\?saved=1$/);
  await expect(page.locator("#profile-title")).toContainText("Trần Minh Khoa");
  await expect(page.getByText("@validhandle", { exact: true })).toBeVisible();
  expect(await sessionCount()).toBe(beforeSave);
  await page.reload();
  await expect(page.getByText("@validhandle", { exact: true })).toBeVisible();
  expect(await sessionCount()).toBe(beforeSave + 1);
});
