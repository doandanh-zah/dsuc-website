import assert from "node:assert/strict";
import fs from "node:fs";
import { chromium, expect as baseExpect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// Isolated mock server only. This runner never starts a server or visits production.
const expect = baseExpect.configure({ timeout: 15000 });
const port = Number(process.env.DSUC_UI_PORT || 3451);
assert(Number.isInteger(port) && port >= 1024 && port <= 65535);
const publicBase = `http://localhost:${port}`;
const adminBase = `http://admin.localhost:${port}`;
const output = new URL("../../../docs/qa/admin-domain-system-pages/", import.meta.url);
fs.mkdirSync(output, { recursive: true });
const results = [];
const browser = await chromium.launch({ headless: true, args: ["--host-resolver-rules=MAP admin.localhost 127.0.0.1, MAP localhost 127.0.0.1"] });
try {
  for (const width of [1440, 390]) {
    const context = await browser.newContext({ viewport: { width, height: width === 1440 ? 900 : 844 }, isMobile: width === 390, hasTouch: width === 390, reducedMotion: "reduce" });
    await context.addInitScript(() => localStorage.setItem("dsuc.mockMe", JSON.stringify({ role: "member", position: "president", display_name: "Nguyễn Ánh Dương", handle: "anhduong" })));
    const page = await context.newPage();
    const errors = [];
    const consoleErrors = [];
    page.on("console", (message) => { if (message.type() === "error") consoleErrors.push(message.text()); });
    page.on("pageerror", (error) => errors.push(error.message));
    async function ready() {
      await page.evaluate(() => document.fonts.ready);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    }
    async function capture(name) {
      await ready();
      await page.screenshot({ path: new URL(`${name}-${width}.png`, output).pathname, fullPage: true, style: "nextjs-portal { display: none; }" });
    }
    const notFound = await page.goto(`${publicBase}/khoa-hoc-cu`);
    assert.equal(notFound.status(), 404);
    await expect(page.getByRole("heading", { level: 1, name: "Không tìm thấy trang này" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Tài khoản: Nguyễn Ánh Dương", exact: true })).toBeVisible();
    await capture("not-found");
    const geometry = await page.locator("main").evaluate((main) => {
      const paragraphs = main.querySelectorAll("p");
      const heading = main.querySelector("h1");
      return { top: paragraphs[0].getBoundingClientRect().top, codeSize: parseFloat(getComputedStyle(paragraphs[0]).fontSize), headingSize: parseFloat(getComputedStyle(heading).fontSize), bodySize: parseFloat(getComputedStyle(paragraphs[1]).fontSize), bodyWidth: paragraphs[1].getBoundingClientRect().width };
    });
    assert.equal(geometry.codeSize, width === 1440 ? 160 : 64);
    assert.equal(geometry.headingSize, width === 1440 ? 40 : 30);
    assert.equal(geometry.bodySize, 18);
    assert.equal(geometry.bodyWidth, width === 1440 ? 600 : 340);
    assert.equal(geometry.top, width === 1440 ? 170 : 150);
    const accessibility = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    assert.deepEqual(accessibility.violations.map((violation) => ({ id: violation.id, nodes: violation.nodes.map((node) => node.target) })), []);
    assert.equal(await page.locator("main").count(), 1);
    const assets = await page.locator('picture img').evaluateAll((images) => images.map((image) => ({ src: new URL(image.currentSrc).pathname, loaded: image.complete && image.naturalWidth > 0, width: image.getBoundingClientRect().width, height: image.getBoundingClientRect().height })));
    assert(assets.every((asset) => asset.loaded && asset.width > 0 && asset.height > 0));
    const home = page.getByRole("link", { name: "Về trang chủ", exact: true });
    await expect(home).toHaveAttribute("href", "/");
    await home.focus(); await expect(home).toBeFocused(); await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Vào Academy", exact: true })).toBeFocused();

    await page.goto(`${adminBase}/`);
    await expect(page.getByRole("heading", { level: 1, name: "Nội dung trang chủ" })).toBeVisible();
    assert.equal(new URL(page.url()).pathname, "/");
    await expect(page.getByRole("link", { name: /Xem trang chủ/ })).toHaveAttribute("href", `${publicBase}/`);
    await page.goto(`${adminBase}/users`);
    await expect(page.getByRole("heading", { level: 1, name: "Người dùng & ban" })).toBeVisible();
    await capture("admin-users");
    if (width === 1440) {
      const active = page.getByRole("navigation", { name: "Quản trị" }).getByRole("link", { name: /Người dùng & ban/ });
      await expect(active).toHaveAttribute("aria-current", "page");
      await expect(active).toHaveAttribute("href", "/users");
    } else {
      await page.getByRole("button", { name: "Menu quản trị", exact: true }).click();
      await expect(page.getByRole("dialog", { name: "Menu quản trị", exact: true }).getByRole("link", { name: /Người dùng & ban/ })).toHaveAttribute("href", "/users");
      await page.keyboard.press("Escape");
    }
    await page.goto(`${adminBase}/courses`);
    await expect(page.getByRole("heading", { level: 1, name: "Khoá học", exact: true })).toBeVisible();
    const edit = page.locator('a[href^="/courses/"]:visible').first();
    await expect(edit).toBeVisible();
    const courseHref = await edit.getAttribute("href");
    await edit.hover();
    await edit.click();
    await expect(page).toHaveURL(`${adminBase}${courseHref}`);
    await expect(page.getByRole("button", { name: "Lưu nháp", exact: true })).toBeVisible();
    await ready();
    await page.reload();
    await expect(page.getByRole("button", { name: "Lưu nháp", exact: true })).toBeVisible();
    await page.goto(`${adminBase}/badges`);
    const badgeEdit = page.locator('a[href^="/badges/edit?id="]:visible').first();
    await expect(badgeEdit).toBeVisible();
    const badgeHref = await badgeEdit.getAttribute("href");
    await page.goto(`${adminBase}${badgeHref}#settings`);
    await expect(page.getByRole("heading", { level: 1, name: /huy hiệu/i })).toBeVisible();
    assert.equal(new URL(page.url()).search, new URL(badgeHref, adminBase).search);
    assert.equal(new URL(page.url()).hash, "#settings");
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: /huy hiệu/i })).toBeVisible();
    await page.goto(`${adminBase}/badges/new`);
    await expect(page.getByRole("heading", { level: 1, name: /huy hiệu/i })).toBeVisible();
    const unknown = await page.goto(`${adminBase}/unknown-admin-route`);
    assert.equal(unknown.status(), 404);
    await expect(page.getByRole("heading", { level: 1, name: "Không tìm thấy trang này" })).toBeVisible();
    await ready();
    assert.equal(await page.locator("main").count(), 1);
    const recovery = `http://localhost:${port}/`;
    await expect(page.getByRole("link", { name: "DSUC, về trang chủ", exact: true })).toHaveAttribute("href", recovery);
    await expect(page.getByRole("link", { name: "Về trang chủ", exact: true })).toHaveAttribute("href", recovery);
    if (width === 390) {
      await page.getByRole("button", { name: "Menu", exact: true }).click();
      const menu = page.getByRole("dialog", { name: "Menu", exact: true });
      await expect(menu.getByRole("link", { name: "DSUC, về trang chủ", exact: true })).toHaveAttribute("href", recovery);
      await expect(menu.locator('a[title="Hồ sơ của bạn"]')).toHaveAttribute("href", `http://localhost:${port}/profile`);
      await page.keyboard.press("Escape");
    }
    await page.getByRole("link", { name: "DSUC, về trang chủ", exact: true }).click();
    await expect(page).toHaveURL(recovery);
    assert.deepEqual(errors, []);
    assert.deepEqual(consoleErrors.filter((text) => /hydration|hydrated|mismatch|Minified React|React error/i.test(text)), []);
    const legacy = await context.request.get(`http://127.0.0.1:${port}/admin/users?page=2`, { headers: { host: `admin.localhost:${port}` }, maxRedirects: 0 });
    assert.equal(legacy.status(), 308);
    assert.equal(legacy.headers().location, `${adminBase}/users?page=2`);
    const canonical = await context.request.get(`http://127.0.0.1:${port}/admin/users?page=2`, { headers: { host: "dsuc.website" }, maxRedirects: 0 });
    assert.equal(canonical.status(), 308);
    assert.equal(canonical.headers().location, "https://admin.dsuc.website/users?page=2");
    results.push({ width, status: "PASS", geometry, assets, courseHref, badgeHref, consoleErrors, accessibilityViolations: accessibility.violations.length, checks: ["public 404 status and recovery keyboard order", "admin root and users rewrite", "clean nav links and current item", "course deep link via hover/click then reload", "badge edit query/hash then reload and create route", "legacy/canonical redirect status and targets", "admin unknown route 404", "no horizontal overflow or page errors"] });
    await context.close();
  }
  const denied = await browser.newContext();
  await denied.addInitScript(() => localStorage.setItem("dsuc.mockMe", JSON.stringify({ role: "member", position: null })));
  const page = await denied.newPage();
  await page.goto(`${adminBase}/users`);
  await expect(page.getByRole("heading", { name: "403", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Người dùng & ban", exact: true })).toHaveCount(0);
  results.push({ role: "member", position: null, status: "PASS", check: "existing AdminGuard denies content" });
  await denied.close();
  fs.writeFileSync(new URL("browser-results.json", output), JSON.stringify({ mode: "isolated local mock/development session; no real authentication or remote persistence", results }, null, 2));
  console.log("Admin routing and System 404 browser checks passed at 1440/390; non-admin denied.");
} finally {
  await browser.close();
}
