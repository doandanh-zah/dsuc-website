export type Locale = "vi" | "en";

export const DEFAULT_LOCALE: Locale = "vi";
export const LOCALE_STORAGE_KEY = "dsuc.locale";

export function isLocale(value: unknown): value is Locale {
  return value === "vi" || value === "en";
}

export function pickLocale<T>(locale: Locale, vi: T, en: T): T {
  return locale === "en" ? en : vi;
}
