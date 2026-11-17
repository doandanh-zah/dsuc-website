import type { SocialLinks } from "@/lib/api/types";

export type SocialKey = keyof SocialLinks;

/** Where a bare handle points, per network. */
const HANDLE_BASE: Record<Exclude<SocialKey, "website">, string> = {
  x: "https://x.com/",
  github: "https://github.com/",
  telegram: "https://t.me/",
};

const HANDLE = /^@?[A-Za-z0-9_][A-Za-z0-9_.-]{0,38}$/;

/**
 * Turns what the user typed into a link, or null when it is not one:
 *   "anhduong", "@anhduong" → https://x.com/anhduong (per network)
 *   "x.com/anhduong", "https://x.com/anhduong" → https://x.com/anhduong
 *   website: "anhduong.dev" → https://anhduong.dev/
 * Only http(s) results are returned.
 */
export function socialUrl(key: SocialKey, value: string | null | undefined): string | null {
  const v = value?.trim();
  if (!v) return null;
  if (key !== "website" && HANDLE.test(v) && !v.includes(".")) return HANDLE_BASE[key] + v.replace(/^@/, "");
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(v) ? v : `https://${v}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (!url.hostname.includes(".")) return null;
    return url.toString();
  } catch {
    return null;
  }
}
