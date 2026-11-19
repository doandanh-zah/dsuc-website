import { chmodSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { createInterface } from "node:readline/promises";
import { chromium } from "@playwright/test";
import { permitsApiRequest, readStagingSettings } from "./settings.cjs";

const staging = readStagingSettings(process.env, { requireSession: false });
if (!staging.learner) throw new Error("Use learner mode with an explicitly supplied dedicated test account and session output path.");
if (!process.stdin.isTTY) throw new Error("Manual login requires an interactive operator terminal.");
const browser = await chromium.launch({ headless: false });
const terminal = createInterface({ input: process.stdin, output: process.stdout });
try {
  const context = await browser.newContext({ serviceWorkers: "block" });
  let correctAccount = false;
  const apiBase = new URL(`${staging.apiURL}/`);
  await context.route("**/*", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const apiPath = url.origin === apiBase.origin && url.pathname.startsWith(apiBase.pathname)
      ? `/${url.pathname.slice(apiBase.pathname.length)}` : null;
    const denied = apiPath !== null && !permitsApiRequest(req.method(), apiPath, { allowBootstrap: true });
    const webWrite = url.origin === new URL(staging.feURL).origin && !["GET", "HEAD", "OPTIONS"].includes(req.method());
    if (denied || webWrite) await route.abort("blockedbyclient");
    else await route.continue();
  });
  context.on("response", async (response) => {
    if (response.url() !== `${staging.apiURL}/auth/session` || response.request().method() !== "POST") return;
    try { correctAccount = response.ok() && (await response.json()).user?.id === staging.learner.userId; }
    catch { correctAccount = false; }
  });
  const page = await context.newPage();
  await page.goto(staging.feURL);
  await terminal.question("Sign in manually with the pre-provisioned staging test account. Confirm HOME has loaded, then press Enter here to save this isolated session. ");
  if (!correctAccount || !(await page.locator("#home-title").isVisible())) throw new Error("The declared dedicated test account has not completed a real staging bootstrap. No session was saved.");
  mkdirSync(dirname(staging.learner.storageState), { recursive: true, mode: 0o700 });
  const state = await context.storageState({ indexedDB: true });
  if (existsSync(staging.learner.storageState)) chmodSync(staging.learner.storageState, 0o600);
  writeFileSync(staging.learner.storageState, JSON.stringify(state), { mode: 0o600 });
  chmodSync(staging.learner.storageState, 0o600);
  console.info("Saved the dedicated test session in the ignored staging-auth directory. No account or token was printed.");
} finally {
  terminal.close();
  await browser.close();
}
