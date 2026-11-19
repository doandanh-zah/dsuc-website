import { chmodSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { createInterface } from "node:readline/promises";
import { chromium } from "@playwright/test";
import { consistentBootstrap, permitsApiRequest, readStagingSettings } from "./settings.cjs";

const staging = readStagingSettings(process.env, { requireSession: false });
if (!staging.auth) throw new Error("Use auth or learner mode with an explicitly supplied dedicated test account and session output path.");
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
    try { correctAccount = response.ok() && consistentBootstrap(await response.json(), staging.auth.userId); }
    catch { correctAccount = false; }
  });
  const page = await context.newPage();
  await page.goto(`${staging.feURL}/profile`);
  await terminal.question("Sign in manually with the pre-provisioned staging test account. Confirm /auth/session returned 200 for that account, then press Enter here. B3/B4 content need not load. ");
  if (!correctAccount) throw new Error("The declared dedicated test account has not completed a real staging bootstrap. No session was saved.");
  mkdirSync(dirname(staging.auth.storageState), { recursive: true, mode: 0o700 });
  const state = await context.storageState({ indexedDB: true });
  if (existsSync(staging.auth.storageState)) chmodSync(staging.auth.storageState, 0o600);
  writeFileSync(staging.auth.storageState, JSON.stringify(state), { mode: 0o600 });
  chmodSync(staging.auth.storageState, 0o600);
  console.info("Saved the dedicated test session in the ignored staging-auth directory. No account or token was printed.");
} finally {
  terminal.close();
  await browser.close();
}
