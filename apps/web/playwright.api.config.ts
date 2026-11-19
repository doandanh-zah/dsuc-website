import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e", testMatch: "real-api.spec.ts", workers: 1, fullyParallel: false,
  timeout: 90_000, expect: { timeout: 15_000 }, reporter: "list",
  use: { baseURL: "http://127.0.0.1:3411", trace: "off", actionTimeout: 15_000, reducedMotion: "reduce" },
  projects: [
    { name: "desktop", use: { viewport: { width: 1440, height: 900 } } },
    { name: "mobile", use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
  webServer: [
    { command: "node e2e/api-server.mjs", url: "http://127.0.0.1:3410/health", reuseExistingServer: false },
    { command: "pnpm dev --hostname 127.0.0.1 -p 3411", url: "http://127.0.0.1:3411/", timeout: 300_000, reuseExistingServer: false,
      env: { DSUC_TEST_NO_CACHE: "1", NEXT_PUBLIC_API_MOCK: "0", NEXT_PUBLIC_API_URL: "http://127.0.0.1:3410", NEXT_PUBLIC_E2E_AUTH: "1", NEXT_PUBLIC_DEV_LOGIN: "", NEXT_PUBLIC_PRIVY_APP_ID: "cmu6mjv3n02cn0djsqaw1tgw6" } },
  ],
});
