import fs from "node:fs";
import { createHash } from "node:crypto";
import { chromium, expect } from "@playwright/test";

// Run from apps/web against the local mock API and development session.
const WEB = "http://127.0.0.1:3511";
const output = new URL("../../../docs/qa/academy-media-integrity/", import.meta.url);
const results = [];
const expectedPdf = fs.readFileSync("test/fixtures/media/mock/slides/token-account.pdf");
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
fs.mkdirSync(output, { recursive: true });

const browser = await chromium.launch();
try {
  for (const width of [1440, 390]) {
    const context = await browser.newContext({
      viewport: { width, height: width === 1440 ? 900 : 844 }, reducedMotion: "reduce",
    });
    // Only local learner progress is seeded to open the Product chapter. No catalog edits.
    await context.addInitScript(() => {
      localStorage.setItem("dsuc.mockAcademy", JSON.stringify({
        v: 1, completed: { "l-1-t": "2026-11-16T14:20:00.000Z", "pd-1-t": "2026-11-16T14:20:00.000Z" },
        tests: Object.fromEntries(["l-1-t", "pd-1-t"].map((id) => [id, [{ score: 4, total: 4, passed: true, at: "2026-11-16T14:20:00.000Z" }]])),
      }));
    });
    const page = await context.newPage();
    const errors = [], mediaRequests = [], blockedExternal = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("request", (request) => {
      if (/youtube|youtu\.be|vimeo|M7lc1UVf-VE|\.mp4(?:\?|$)/i.test(request.url())) mediaRequests.push(request.url());
    });
    await context.route(/^https?:\/\//, (route) => {
      if (new URL(route.request().url()).origin === WEB) return route.continue();
      blockedExternal.push(route.request().url());
      return route.abort();
    });
    const screenshot = async (name) => {
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: new URL(`${name}-${width}.png`, output).pathname, fullPage: true, style: "nextjs-portal { display: none; }" });
    };

    await page.goto(`${WEB}/academy/rust-anchor-co-ban/l-2-3`);
    await expect(page.getByRole("heading", { name: "Tạo token SPL đầu tiên", exact: true })).toBeVisible();
    await expect(page.getByRole("status").filter({ hasText: "Chưa có video bài học được duyệt." })).toBeVisible();
    await expect(page.locator("iframe,video")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Phát video/ })).toHaveCount(0);
    await expect(page.getByRole("link", { name: /^Mở video/ })).toHaveCount(0);
    await expect(page.getByRole("tabpanel")).toContainText("nội dung video vẫn còn thiếu");
    await page.getByRole("tab", { name: "Tài liệu · 3", exact: true }).click();
    const pdfLink = page.locator('a[href$="/images/mock/slides/token-account.pdf"]');
    await expect(pdfLink).toBeVisible();
    const pdfUrl = await pdfLink.getAttribute("href");
    expect(new URL(pdfUrl, WEB).origin).toBe(WEB);
    const pdfResponse = await context.request.get(new URL(pdfUrl, WEB).href);
    expect(pdfResponse.status()).toBe(200);
    expect(pdfResponse.headers()["content-type"]).toContain("application/pdf");
    const pdfBytes = await pdfResponse.body();
    expect(hash(pdfBytes)).toBe(hash(expectedPdf));
    await screenshot("missing-video");
    results.push({ width, scenario: "affected-video", missingState: true, playbackControls: false,
      pdf: { status: 200, bytes: pdfBytes.length, sha256: hash(pdfBytes), pages: 6 }, status: "passed" });

    await page.goto(`${WEB}/academy/rust-anchor-co-ban/l-1-1`);
    await expect(page.getByRole("status").filter({ hasText: "Chưa có video bài học được duyệt." })).toBeVisible();
    await expect(page.locator("iframe,video")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Phát video/ })).toHaveCount(0);
    results.push({ width, scenario: "generic-video", missingState: true, status: "passed" });

    await page.goto(`${WEB}/academy/rust-anchor-co-ban/l-2-4`);
    await expect(page.getByText("Trang 1 / 6", { exact: true })).toBeVisible();
    await expect(page.locator('img[alt="Token account và ATA"]')).toBeVisible();
    await page.getByRole("button", { name: "Trang sau", exact: true }).click();
    await expect(page.getByText("Trang 2 / 6", { exact: true })).toBeVisible();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByText("Trang 3 / 6", { exact: true })).toBeVisible();
    await page.keyboard.press("ArrowLeft");
    await expect(page.getByText("Trang 2 / 6", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Trang trước", exact: true }).click();
    await expect(page.getByText("Trang 1 / 6", { exact: true })).toBeVisible();
    await expect(page.locator('a[download][href$="/images/mock/slides/token-account.pdf"]').last()).toBeAttached();
    await expect.poll(() => page.locator('img[alt="Token account và ATA"]').evaluate((img) => img.complete && img.naturalWidth > 0)).toBe(true);
    await screenshot("token-slides");
    results.push({ width, scenario: "specific-slides", pages: 6, navigation: "buttons and arrows", pdf: "retained", status: "passed" });

    await page.goto(`${WEB}/academy/thiet-ke-san-pham-web3/pd-2-1`);
    await expect(page.getByRole("heading", { name: "Chọn chỉ số", exact: true })).toBeVisible();
    await expect(page.getByRole("status").filter({ hasText: "Chưa có slide bài học được duyệt." })).toBeVisible();
    await expect(page.locator('a[href$="token-account.pdf"],img[src*="token-account-"]')).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^(Trang sau|Trang trước|Toàn màn hình)/ })).toHaveCount(0);
    for (const key of ["ArrowRight", "ArrowLeft", "f"]) await page.keyboard.press(key);
    await screenshot("missing-slides");
    results.push({ width, scenario: "generic-slides", missingState: true, unrelatedPdf: false, status: "passed" });

    expect(errors).toEqual([]);
    expect(mediaRequests).toEqual([]);
    expect(blockedExternal).toEqual([]);
    results.push({ width, scenario: "browser-health", pageErrors: errors, mediaRequests, blockedExternal, overflow: false, status: "passed" });
    await context.close();
  }
} finally {
  await browser.close();
}
fs.writeFileSync(new URL("browser-results.json", output), JSON.stringify({ mode: "local mock API with development session", results }, null, 2) + "\n");
console.log(JSON.stringify(results, null, 2));
