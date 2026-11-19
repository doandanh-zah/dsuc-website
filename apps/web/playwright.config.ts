import { defineConfig } from "@playwright/test";

// Accessibility checks (axe) and keyboard checks, run with `pnpm --filter web test:a11y`.
// Two servers, both on the mock API: the guest landing on a production build (no dev login),
// and the signed-in pages on `next dev` with the dev login (it only works outside production).
const GUEST_PORT = 3310;
const MEMBER_PORT = 3311;

export default defineConfig({
  testDir: "./e2e",
  testIgnore: "real-api.spec.ts",
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: { trace: "off" },
  projects: [
    { name: "desktop", use: { viewport: { width: 1440, height: 900 } } },
    { name: "mobile", use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
  webServer: [
    {
      command: `pnpm build && pnpm start -p ${GUEST_PORT}`,
      url: `http://localhost:${GUEST_PORT}/`,
      env: { DSUC_TEST_NO_CACHE: "1", NEXT_PUBLIC_API_MOCK: "1", NEXT_PUBLIC_PRIVY_APP_ID: "", NEXT_PUBLIC_DEV_LOGIN: "" },
      timeout: 300_000,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: `pnpm dev -p ${MEMBER_PORT}`,
      url: `http://localhost:${MEMBER_PORT}/academy`,
      env: { DSUC_TEST_NO_CACHE: "1", NEXT_PUBLIC_API_MOCK: "1", NEXT_PUBLIC_DEV_LOGIN: "1" },
      timeout: 300_000,
      reuseExistingServer: !process.env.CI,
    },
  ],
});

export const GUEST_URL = `http://localhost:${GUEST_PORT}`;
export const MEMBER_URL = `http://localhost:${MEMBER_PORT}`;
