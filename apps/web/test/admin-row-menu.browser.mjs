import assert from "node:assert/strict";
import fs from "node:fs";
import { chromium, expect as baseExpect } from "@playwright/test";

const expect = baseExpect.configure({ timeout: 15000 });
const port = Number(process.env.DSUC_UI_PORT || 3451);
assert(Number.isInteger(port) && port >= 1024 && port <= 65535);
const adminBase = `http://admin.localhost:${port}`;
const publicBase = `http://localhost:${port}`;
const browser = await chromium.launch({ headless: true, args: ["--host-resolver-rules=MAP admin.localhost 127.0.0.1, MAP localhost 127.0.0.1"] });
const results = [];
try {
  for (const width of [1440, 390]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, isMobile: width === 390, hasTouch: width === 390, reducedMotion: "reduce" });
    await context.addInitScript(() => localStorage.setItem("dsuc.mockMe", JSON.stringify({ role: "member", position: "president" })));
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`${adminBase}/users`);
    await page.getByRole("button", { name: "Member", exact: true }).click();
    const menuButton = () => page.locator('button[aria-label^="Thao tác cho"]:visible').first();
    await menuButton().click();
    const profile = page.getByRole("link", { name: "Xem hồ sơ", exact: true });
    await expect(profile).toHaveAttribute("href", new RegExp(`^${publicBase}/members/`));
    const profileHref = await profile.getAttribute("href");
    await profile.click();
    await expect(page).toHaveURL(profileHref);
    assert.equal(new URL(page.url()).hostname, "localhost");

    await page.goto(`${adminBase}/courses`);
    await menuButton().click();
    const course = page.getByRole("link", { name: "Sửa khoá", exact: true });
    await expect(course).toHaveAttribute("href", /^\/courses\/[^/]+$/);
    const courseHref = await course.getAttribute("href");
    await course.click(); await expect(page).toHaveURL(`${adminBase}${courseHref}`);

    await page.goto(`${adminBase}/badges`);
    // Existing mobile cards hide their action menu; inspect its link and use the visible card.
    if (width === 1440) await menuButton().click();
    const badgeMenu = page.locator("a").filter({ hasText: /^Sửa$/ }).first();
    await expect(badgeMenu).toHaveAttribute("href", /^\/badges\/edit\?id=/);
    const badge = width === 1440 ? badgeMenu : page.locator('a[href^="/badges/edit?id="]:visible').first();
    const badgeHref = await badge.getAttribute("href");
    await badge.click(); await expect(page).toHaveURL(`${adminBase}${badgeHref}`);
    assert.equal(new URL(page.url()).hostname, "admin.localhost");
    assert.deepEqual(errors, []);
    results.push({ width, status: "PASS", profileHref, courseHref, badgeHref, badgeMenu: width === 1440 ? "visible action menu" : "hidden action menu link checked; visible card used", profileNavigationHost: "localhost", adminEditNavigationHost: "admin.localhost" });
    await context.close();
  }
  fs.writeFileSync(new URL("../../../docs/qa/admin-domain-system-pages/row-menu-link-results.json", import.meta.url), JSON.stringify({ mode: "isolated local mock; link destinations and navigation only; no business mutations or screenshots", results }, null, 2));
  console.log(JSON.stringify(results));
} finally {
  await browser.close();
}
