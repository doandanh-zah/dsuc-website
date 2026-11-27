import { expect, test, type Page } from "@playwright/test";
import { MEMBER_URL } from "../playwright.config";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem("dsuc.mockMe")) localStorage.setItem("dsuc.mockMe", JSON.stringify({ role: "member", position: null, display_name: "Trần Minh Khoa", handle: "flowtester", avatar_url: new URL("/images/act-08.jpg", location.origin).href }));
    if (!localStorage.getItem("dsuc.mockProjects")) localStorage.setItem("dsuc.mockProjects", "[]");
  });
});

async function navigate(page: Page, name: string) {
  if (page.viewportSize()!.width < 1024) {
    await page.getByRole("button", { name: "Menu", exact: true }).click();
    await page.getByRole("dialog", { name: "Menu", exact: true }).getByRole("link", { name, exact: true }).click();
  } else {
    await page.locator("header").getByRole("link", { name, exact: true }).click();
  }
}

test("HOME links open Academy, lessons and Members; completion survives reload", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`${MEMBER_URL}/`);
  await expect(page.locator("#home-title")).toContainText("Trần Minh Khoa");
  if (page.viewportSize()!.width < 1024) {
    await page.locator("#home-academy-title").scrollIntoViewIfNeeded();
    await navigate(page, "Academy");
  } else {
    await page.locator("#home").getByRole("link", { name: "Academy", exact: true }).click();
  }
  await expect(page).toHaveURL(`${MEMBER_URL}/academy`);
  await expect(page.getByRole("heading", { name: "Tất cả khoá học", exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath("academy.png"), fullPage: true, style: "nextjs-portal { display: none; }" });
  await page.locator('a[href="/academy/rust-anchor-co-ban"]').first().click();
  await expect(page.getByRole("heading", { name: "Rust & Anchor cho người mới", exact: true })).toBeVisible();
  await page.getByRole("link", { name: /^Học tiếp bài/ }).click();
  await expect(page.getByRole("heading", { name: "Tạo token SPL đầu tiên", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Đánh dấu đã học", exact: true }).click();
  await expect(page.getByRole("button", { name: "Đã học", exact: true })).toBeDisabled();
  await page.reload();
  await expect(page.getByRole("button", { name: "Đã học", exact: true })).toBeDisabled();
  await navigate(page, "Members");
  await page.getByRole("searchbox", { name: "Tìm member" }).fill("minh khoa");
  await expect(page).toHaveURL(/\/members\?q=minh\+khoa$/);
  await page.getByRole("link", { name: /Trần Minh Khoa/ }).first().click();
  await expect(page.locator("#member-title")).toHaveText("Trần Minh Khoa");
  await page.screenshot({ path: info.outputPath("member.png"), fullPage: true, style: "nextjs-portal { display: none; }" });
  expect(errors).toEqual([]);
});

test("profile controls save changes and create, edit and delete a project", async ({ page }, info) => {
  await page.goto(`${MEMBER_URL}/profile`);
  await page.getByRole("link", { name: "Sửa hồ sơ", exact: true }).click();
  await page.getByRole("button", { name: "Thêm dự án đầu tiên", exact: true }).click();
  let drawer = page.getByRole("dialog", { name: "Thêm dự án", exact: true });
  await drawer.getByLabel("Tên dự án", { exact: true }).fill("Dự án kiểm tra flow");
  await drawer.getByLabel("Tag", { exact: true }).fill("Next.js");
  await drawer.getByRole("button", { name: "Lưu dự án", exact: true }).click();
  await expect(drawer).not.toBeVisible();
  await page.getByRole("button", { name: "Sửa Dự án kiểm tra flow", exact: true }).click();
  drawer = page.getByRole("dialog", { name: "Sửa dự án", exact: true });
  await drawer.getByLabel("Tên dự án", { exact: true }).fill("Dự án đã cập nhật");
  await drawer.getByRole("button", { name: "Lưu dự án", exact: true }).click();
  await expect(drawer).not.toBeVisible();
  await page.getByLabel("Họ và tên", { exact: true }).fill("Trần Minh Khoa đã cập nhật");
  await page.getByRole("button", { name: "Lưu thay đổi", exact: true }).click();
  await expect(page).toHaveURL(/\/profile\?saved=1$/);
  await expect(page.locator("#profile-title")).toContainText("Trần Minh Khoa đã cập nhật");
  await expect(page.getByRole("heading", { name: "Dự án đã cập nhật", exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath("profile-saved.png"), fullPage: true, style: "nextjs-portal { display: none; }" });
  await page.getByRole("link", { name: "Sửa hồ sơ", exact: true }).click();
  await page.getByRole("button", { name: "Xoá Dự án đã cập nhật", exact: true }).click();
  await page.getByRole("dialog", { name: "Xoá dự án", exact: true }).getByRole("button", { name: "Xoá dự án", exact: true }).click();
  await expect(page.getByText("Chưa có dự án nào", { exact: true })).toBeVisible();
});
