// Public (NEXT_PUBLIC_*) config, inlined at build time. Never put secrets here.

export const PRIVY_APP_ID = (process.env.NEXT_PUBLIC_PRIVY_APP_ID ?? "").trim();
export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "").trim().replace(/\/+$/, "");
export const API_MOCK = process.env.NEXT_PUBLIC_API_MOCK === "1";
