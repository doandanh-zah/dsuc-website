import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { GUEST_URL, MEMBER_URL } from "../playwright.config";

// Pages scanned with axe. Signed-in pages use the dev login with an admin role (mock data).
const PAGES = [
  { name: "landing", url: `${GUEST_URL}/` },
  { name: "verify (valid, guest)", url: `${GUEST_URL}/verify/DSUC-RA-7K2Q9F` },
  { name: "verify (revoked, guest)", url: `${GUEST_URL}/verify/DSUC-S0-4MX81B` },
  { name: "verify (not found, guest)", url: `${GUEST_URL}/verify/DSUC-RA-0000XX` },
  { name: "home (signed in)", url: `${MEMBER_URL}/` },
  { name: "academy", url: `${MEMBER_URL}/academy` },
  { name: "course", url: `${MEMBER_URL}/academy/rust-anchor-co-ban` },
  { name: "lesson", url: `${MEMBER_URL}/academy/rust-anchor-co-ban/l-2-2` },
  { name: "chapter test", url: `${MEMBER_URL}/academy/rust-anchor-co-ban/test/l-1-t` },
  { name: "members", url: `${MEMBER_URL}/members` },
  { name: "profile", url: `${MEMBER_URL}/profile` },
  { name: "profile edit", url: `${MEMBER_URL}/profile/edit` },
  { name: "playground", url: `${MEMBER_URL}/playground?exercise=counter-full` },
  { name: "admin content", url: `${MEMBER_URL}/admin/content` },
  { name: "admin roles", url: `${MEMBER_URL}/admin/roles` },
  { name: "admin courses", url: `${MEMBER_URL}/admin/courses` },
  { name: "admin course editor", url: `${MEMBER_URL}/admin/courses/c-1` },
  { name: "admin lesson editor (reading)", url: `${MEMBER_URL}/admin/courses/c-1/lessons/l-2-2` },
  { name: "admin lesson editor (video)", url: `${MEMBER_URL}/admin/courses/c-1/lessons/l-2-1` },
  { name: "admin lesson editor (slide)", url: `${MEMBER_URL}/admin/courses/c-1/lessons/l-2-4` },
  { name: "admin lesson editor (quiz questions)", url: `${MEMBER_URL}/admin/courses/c-1/lessons/l-3-3` },
  { name: "admin lesson editor (chapter test)", url: `${MEMBER_URL}/admin/courses/c-1/lessons/l-2-t` },
  { name: "admin playground config", url: `${MEMBER_URL}/admin/courses/c-1/lessons/l-3-3/exercises/ex-counter-limit` },
  { name: "admin users", url: `${MEMBER_URL}/admin/users` },
  { name: "admin data", url: `${MEMBER_URL}/admin/data` },
  { name: "admin badges", url: `${MEMBER_URL}/admin/badges` },
  { name: "admin badge edit", url: `${MEMBER_URL}/admin/badges/edit?id=b-anchor` },
  { name: "admin badge new", url: `${MEMBER_URL}/admin/badges/new` },
  { name: "admin badge history", url: `${MEMBER_URL}/admin/badges/history?range=all` },
  { name: "admin audit", url: `${MEMBER_URL}/admin/audit?range=all` },
  { name: "admin agents", url: `${MEMBER_URL}/admin/agents` },
  { name: "admin exercise approvals", url: `${MEMBER_URL}/admin/exercise-approvals` },
  { name: "admin exercise approval detail", url: `${MEMBER_URL}/admin/exercise-approvals?exercise=ex-counter-limit` },
  // Request ids: MOCK_REQUESTS in lib/api/mock-agent-access.ts.
  { name: "agent consent", url: `${MEMBER_URL}/oauth/consent?request=mock-request-known-000000000000000000000000` },
  { name: "agent consent (unknown origin)", url: `${MEMBER_URL}/oauth/consent?request=mock-request-unknown-0000000000000000000000` },
  { name: "agent consent (expired)", url: `${MEMBER_URL}/oauth/consent?request=mock-request-expired-0000000000000000000000` },
  { name: "agent consent (not ready)", url: `${MEMBER_URL}/oauth/consent?request=mock-request-known-000000000000000000000000` },
  { name: "agent consent (guest)", url: `${GUEST_URL}/oauth/consent?request=mock-request-known-000000000000000000000000` },
];

/**
 * The only colour-contrast result ignored (every other rule still applies to it): the landing
 * chapter words (`.chapter-title`). What is seen is an aria-hidden gradient copy that axe cannot
 * measure; the text underneath is `--ghost` only as the scroll effect's "not lit yet" state, and
 * every word is lit with reduced motion (tested below). Not a disabled control and not a token
 * used for readable text.
 */
const KNOWN_TOKEN_CONTRAST = [".chapter-title"];

/**
 * axe does not count a contenteditable element as focusable, so it flags CodeMirror's scroller.
 * The editor content inside it is focusable and scrolls with the caret (checked in the
 * playground test below), so this result is ignored.
 */
const CONTENTEDITABLE_SCROLLER = ".cm-scroller";

async function signInAsAdmin(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem("dsuc.mockMe", JSON.stringify({ role: "member", position: "president", display_name: "Trần Minh Khoa", handle: "minhkhoa", avatar_url: new URL("/images/act-08.jpg", location.origin).href }));
  });
}

async function seriousViolations(page: Page) {
  await page.evaluate((selectors) => {
    for (const el of document.querySelectorAll(selectors.join(","))) el.setAttribute("data-axe-known", "token-contrast");
  }, KNOWN_TOKEN_CONTRAST);
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"]).analyze();
  return results.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => ({
      ...v,
      nodes:
        v.id === "color-contrast"
          ? v.nodes.filter((n) => !n.html.includes('data-axe-known="token-contrast"'))
          : v.id === "scrollable-region-focusable"
            ? v.nodes.filter((n) => !n.target.join(" ").endsWith(CONTENTEDITABLE_SCROLLER))
            : v.nodes,
    }))
    .filter((v) => v.nodes.length > 0)
    .map((v) => `${v.impact} ${v.id}: ${v.help}\n  ${v.nodes.map((n) => n.target.join(" ")).join("\n  ")}`);
}

test.describe("axe: no serious or critical violations", () => {
  for (const { name, url } of PAGES) {
    test(name, async ({ page }) => {
      await signInAsAdmin(page);
      if (name === "agent consent (not ready)") {
        // The API before the MCP server is deployed: every agent path answers 404.
        await page.addInitScript(() => localStorage.setItem("dsuc.mockAgentApi", "missing"));
      }
      await page.goto(url, { waitUntil: "networkidle" });
      await expect(page.locator("main").first()).toBeVisible();
      await page.waitForTimeout(500);
      if (name === "admin audit") {
        // Open one row so the before/after diff is scanned too.
        const row = page.getByRole("button", { expanded: false }).filter({ hasText: "rust-anchor" }).first();
        await row.click();
        await expect(page.getByRole("group", { name: "Thay đổi trước và sau" })).toBeVisible();
      }
      if (name === "agent consent") {
        await expect(page.getByRole("button", { name: "Cho phép" })).toBeEnabled();
      }
      if (name === "agent consent (unknown origin)") {
        // Unverified return origin: "Cho phép" stays off until the admin confirms the host.
        await expect(page.getByRole("button", { name: "Cho phép" })).toBeDisabled();
        await page.getByRole("checkbox").check();
        await expect(page.getByRole("button", { name: "Cho phép" })).toBeEnabled();
      }
      if (name === "agent consent (not ready)") {
        await expect(page.getByRole("heading", { name: "Chưa sẵn sàng" })).toBeVisible();
      }
      if (name === "admin agents") {
        // The revoke confirmation is scanned too.
        await page.getByRole("button", { name: /^Thu hồi quyền của Agent soạn bài/ }).first().click();
        await expect(page.getByRole("dialog", { name: "Thu hồi quyền agent" })).toBeVisible();
      }
      if (name === "playground") {
        // Read-only files too: the editor stays focusable so keyboard users can scroll and select.
        await expect(page.locator(".cm-content").first()).toHaveAttribute("contenteditable", "true");
      }
      expect(await seriousViolations(page)).toEqual([]);
    });
  }
});

test.describe("keyboard", () => {
  test("skip link is the first stop and moves focus to the content", async ({ page, isMobile }) => {
    test.skip(isMobile, "keyboard flow checked on desktop");
    await page.goto(`${GUEST_URL}/`, { waitUntil: "networkidle" });
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "Bỏ qua tới nội dung" });
    await expect(skip).toBeFocused();
    await expect(skip).toBeInViewport();
    await page.keyboard.press("Enter");
    await expect(page.locator("main")).toBeFocused();
  });

  test("focus ring is visible on keyboard focus", async ({ page, isMobile }) => {
    test.skip(isMobile, "keyboard flow checked on desktop");
    await page.goto(`${GUEST_URL}/`, { waitUntil: "networkidle" });
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    const outline = await page.evaluate(() => {
      const style = getComputedStyle(document.activeElement as Element);
      return { style: style.outlineStyle, width: style.outlineWidth };
    });
    expect(outline.style).toBe("solid");
    expect(outline.width).toBe("2px");
  });

  test("menu dialog closes with Escape and gives focus back", async ({ page }) => {
    await page.goto(`${GUEST_URL}/`, { waitUntil: "networkidle" });
    await page.mouse.wheel(0, 1600);
    const menuButton = page.getByRole("button", { name: "Menu" });
    await expect(menuButton).toBeVisible();
    await expect(menuButton).toBeInViewport();
    await expect(page.locator("header").filter({ has: menuButton })).not.toHaveAttribute("inert", "");
    await menuButton.press("Enter");
    await expect(page.locator("dialog#site-menu")).toHaveAttribute("open", "");
    await page.keyboard.press("Escape");
    await expect(page.locator("dialog#site-menu")).not.toHaveAttribute("open", "");
    await expect(menuButton).toBeFocused();
  });
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("landing keeps the sea still and the chapters lit", async ({ page }) => {
    await page.goto(`${GUEST_URL}/`, { waitUntil: "load" });
    await page.mouse.wheel(0, 900);
    await page.waitForTimeout(1500);
    await expect(page.locator("[data-sea]")).toHaveAttribute("data-sea", "still");
    const opacity = await page.locator(".chapter-title > .text-bright").first().evaluate((el) => getComputedStyle(el).opacity);
    expect(opacity).toBe("1");
  });
});

test.describe("certificate check", () => {
  test("is public, noindex, and shares the holder and course", async ({ page }) => {
    await page.goto(`${GUEST_URL}/verify/dsuc-ra-7k2q9f`, { waitUntil: "networkidle" });
    // Lower case in the link is normalized to the canonical address.
    await expect(page).toHaveURL(/\/verify\/DSUC-RA-7K2Q9F$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Nguyễn Ánh Dương");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", /Rust & Anchor cho người mới/);
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", /\/verify\/.+\/opengraph-image/);
  });

  test("checks the code format before looking it up", async ({ page }, info) => {
    await page.goto(`${GUEST_URL}/verify/DSUC-RA-0000XX`, { waitUntil: "networkidle" });
    await expect(page.getByText("Không tìm thấy chứng chỉ")).toBeVisible();
    const input = page.getByLabel("Mã chứng chỉ");
    await input.fill("abc");
    await page.getByRole("button", { name: "Kiểm tra" }).click();
    await expect(input).toHaveAttribute("aria-invalid", "true");
    await input.fill(" dsuc-ra-7k2q9f ");
    const document = page.waitForResponse((response) => response.request().isNavigationRequest() && response.url() === `${GUEST_URL}/verify/DSUC-RA-7K2Q9F`);
    await page.getByRole("button", { name: "Kiểm tra" }).click();
    expect((await document).status()).toBe(200);
    await expect(page).toHaveURL(/\/verify\/DSUC-RA-7K2Q9F$/);
    await expect(page.getByText("Chứng chỉ hợp lệ")).toBeVisible();
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", /Rust & Anchor cho người mới/);
    await page.screenshot({ path: info.outputPath("verify-submitted.png"), fullPage: true });
  });
});
