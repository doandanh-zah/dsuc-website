// Public (NEXT_PUBLIC_*) config, inlined at build time. Never put secrets here.

export const PRIVY_APP_ID = (process.env.NEXT_PUBLIC_PRIVY_APP_ID ?? "").trim();
export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "").trim().replace(/\/+$/, "");
export const API_MOCK = process.env.NEXT_PUBLIC_API_MOCK === "1";

/** Canonical origin, used for absolute Open Graph URLs. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "").trim().replace(/\/+$/, "") || "https://dsuc.website";
