import fs from "node:fs/promises";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { MEMBER_URL } from "../playwright.config";

test("badge award, revoke, public profile, history and CSV", async ({ page }, info) => {
  await page.addInitScript(() => localStorage.setItem("dsuc.mockMe", JSON.stringify({
    role: "member", position: "president", display_name: "Trần Minh Khoa", handle: "minhkhoa", member_number: 2, avatar_url: new URL("/images/act-08.jpg", location.origin).href,
  })));
  await page.goto(`${MEMBER_URL}/admin/badges`);
  await page.getByRole("button", { name: "Trao / thu hồi" }).click();
  const dialog = page.getByRole("dialog", { name: "Trao hoặc thu hồi huy hiệu" });
  await dialog.getByLabel("Huy hiệu", { exact: true }).selectOption("b-speaker");
  await dialog.getByRole("combobox", { name: "Người nhận" }).fill("khanhlinh");
  await dialog.getByRole("option", { name: /Võ Khánh Linh/ }).click();
  await dialog.getByLabel("Ghi chú (bắt buộc)", { exact: true }).fill("=1+1");
  const axe = await new AxeBuilder({ page }).include("dialog[open]").analyze();
  expect(axe.violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
  await page.screenshot({ path: info.outputPath("award.png"), style: "nextjs-portal { display: none; }" });
  await dialog.getByRole("button", { name: "Trao cho 1 người" }).click();
  await expect(dialog).not.toBeVisible();
  await page.goto(`${MEMBER_URL}/members/khanhlinh`);
  await expect(page.getByText("Speaker", { exact: true })).toBeVisible();

  await page.goto(`${MEMBER_URL}/admin/badges`);
  await page.getByRole("button", { name: "Trao / thu hồi" }).click();
  await dialog.getByRole("radio", { name: "Thu hồi", exact: true }).click();
  await dialog.getByLabel("Huy hiệu", { exact: true }).selectOption("b-speaker");
  await dialog.getByRole("combobox", { name: "Người đang có huy hiệu" }).focus();
  await dialog.getByRole("option", { name: /Võ Khánh Linh/ }).click();
  await dialog.getByLabel("Lý do thu hồi (bắt buộc)", { exact: true }).fill("Thu hồi kiểm tra");
  await dialog.getByRole("button", { name: "Thu hồi của 1 người" }).click();
  await expect(dialog).not.toBeVisible();
  await page.goto(`${MEMBER_URL}/members/khanhlinh`);
  await expect(page.locator("#member-title")).toBeVisible();
  await expect(page.getByText("Speaker", { exact: true })).not.toBeVisible();

  await page.goto(`${MEMBER_URL}/admin/badges/history?badge=b-speaker&range=all`);
  await expect(page.locator("td:visible,p:visible").filter({ hasText: /^Thu hồi kiểm tra$/ })).toBeVisible();
  await page.screenshot({ path: info.outputPath("history.png"), fullPage: true, style: "nextjs-portal { display: none; }" });
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Xuất CSV", exact: true }).click();
  const file = await download;
  const text = await fs.readFile((await file.path())!, "utf8");
  expect(text.startsWith("\uFEFF")).toBe(true);
  expect(text).toContain("'=1+1");
  expect(text).toContain("Thu hồi kiểm tra");
  expect(text).toContain("Võ Khánh Linh");
});
