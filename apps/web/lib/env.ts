import { testAuthEnabled } from "@/lib/auth/test-config";
// Public (NEXT_PUBLIC_*) config, inlined at build time. Never put secrets here.

export const PRIVY_APP_ID = (process.env.NEXT_PUBLIC_PRIVY_APP_ID ?? "").trim();
export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "").trim().replace(/\/+$/, "");
export const API_MOCK = process.env.NEXT_PUBLIC_API_MOCK === "1";

/** Canonical origin, used for absolute Open Graph URLs. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "").trim().replace(/\/+$/, "") || "https://dsuc.website";

/**
 * Development only: pretend a user is signed in, so protected pages can be opened without
 * the login service (e.g. for screenshots in a sandbox). Needs mock mode, and is always
 * off in production builds.
 */
export const DEV_LOGIN =
  API_MOCK && process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_DEV_LOGIN === "1";

export const TEST_AUTH = process.env.NODE_ENV === "development" && testAuthEnabled(process.env.NODE_ENV, process.env.NEXT_PUBLIC_E2E_AUTH, API_MOCK, API_URL);
