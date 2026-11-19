import { defineConfig } from "@playwright/test";
import { readStagingSettings } from "./e2e/staging/settings.cjs";

const staging = readStagingSettings();
// The default accessibility config discovers e2e files too; only this config enables these tests.
process.env.DSUC_STAGING_ACTIVE_CONFIG = "1";
console.info(`[staging] Scope: ${staging.mode}. B1 health success does not accept B2+. No fixture server is started.`);
if (staging.mode === "auth") console.info("[staging] B2 bootstrap/reload only. B3/B4, logout/relogin and expired/locked cases are NOT RUN.");

const widths = [1440, 390];
export default defineConfig({
  testDir: "./e2e", testMatch: "staging-api.spec.ts", workers: 1, fullyParallel: false,
  timeout: 90_000, expect: { timeout: 20_000 }, retries: 0, repeatEach: 1, forbidOnly: true,
  reporter: "list", outputDir: "test-results/staging-smoke",
  use: {
    baseURL: staging.feURL, trace: "off", video: "off", screenshot: "off",
    actionTimeout: 20_000, navigationTimeout: 45_000, ignoreHTTPSErrors: false,
    serviceWorkers: "block", reducedMotion: "reduce",
  },
  projects: [
    { name: "B1-health", grep: /@health/, use: { storageState: { cookies: [], origins: [] } } },
    ...(staging.feURL ? widths.map((width) => ({
      name: `${staging.mode === "auth" ? "B2-cors" : "public"}-${width}`, grep: /@public|@cors/,
      use: { viewport: { width, height: width === 390 ? 844 : 900 }, storageState: { cookies: [], origins: [] } },
    })) : []),
    ...(staging.mode === "auth" ? widths.map((width) => ({
      name: `B2-auth-${width}`, grep: /@auth/,
      use: { viewport: { width, height: width === 390 ? 844 : 900 }, storageState: staging.auth!.storageState },
    })) : []),
    ...(staging.learner ? widths.map((width) => ({
      name: `learner-${width}`, grep: /@learner/,
      use: { viewport: { width, height: width === 390 ? 844 : 900 }, storageState: staging.auth!.storageState },
    })) : []),
    ...(staging.submit ? [{
      name: "submit-1440", grep: /@submit/,
      use: { viewport: { width: 1440, height: 900 }, storageState: staging.auth!.storageState },
    }] : []),
  ],
});
