"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { DEFAULT_LOCALE, isLocale, LOCALE_STORAGE_KEY, type Locale } from "@/lib/i18n/types";

export type LocaleContextValue = {
  locale: Locale;
  setLocale: (next: Locale) => void;
  toggleLocale: () => void;
};

const LocaleContext = createContext<LocaleContextValue>({
  locale: DEFAULT_LOCALE,
  setLocale: () => {},
  toggleLocale: () => {},
});

const listeners = new Set<() => void>();
let fallbackLocale: Locale = DEFAULT_LOCALE;
let storageUnavailable = false;

function emitLocaleChange() {
  for (const listener of listeners) listener();
}

function readStoredLocale(): Locale {
  if (typeof window === "undefined") return DEFAULT_LOCALE;
  try {
    const raw = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    storageUnavailable = false;
    return isLocale(raw) ? raw : DEFAULT_LOCALE;
  } catch {
    storageUnavailable = true;
    return fallbackLocale;
  }
}

function writeStoredLocale(next: Locale) {
  fallbackLocale = next;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, next);
      storageUnavailable = false;
    } catch {
      storageUnavailable = true;
    }
  }
  emitLocaleChange();
}

function subscribeLocale(onStoreChange: () => void): () => void {
  listeners.add(onStoreChange);
  if (typeof window === "undefined") {
    return () => {
      listeners.delete(onStoreChange);
    };
  }
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === LOCALE_STORAGE_KEY) onStoreChange();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(onStoreChange);
    window.removeEventListener("storage", onStorage);
  };
}

function getClientLocale(): Locale {
  if (storageUnavailable) return fallbackLocale;
  return readStoredLocale();
}

function getServerLocale(): Locale {
  return DEFAULT_LOCALE;
}

/**
 * Provides VI/EN locale state across the app.
 * Defaults to `"vi"` on server and initial hydration to avoid hydration mismatch,
 * then syncs with `localStorage` (`dsuc.locale`) and `document.documentElement.lang`.
 * Pass `initialLocale` for deterministic rendering in unit tests.
 */
export function LocaleProvider({
  children,
  initialLocale,
}: {
  children: ReactNode;
  initialLocale?: Locale;
}) {
  const storedLocale = useSyncExternalStore(subscribeLocale, getClientLocale, getServerLocale);
  const [controlledLocale, setControlledLocale] = useState<Locale>(initialLocale ?? DEFAULT_LOCALE);
  const controlled = initialLocale !== undefined;
  const locale = controlled ? controlledLocale : storedLocale;

  const setLocale = useCallback(
    (next: Locale) => {
      if (controlled) {
        setControlledLocale(next);
        try {
          if (typeof window !== "undefined") window.localStorage.setItem(LOCALE_STORAGE_KEY, next);
        } catch {
          // Ignore storage errors in restricted environments.
        }
      } else {
        writeStoredLocale(next);
      }
    },
    [controlled],
  );

  const toggleLocale = useCallback(() => {
    setLocale(locale === "vi" ? "en" : "vi");
  }, [locale, setLocale]);

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.lang = locale;
    }
  }, [locale]);

  const value = useMemo<LocaleContextValue>(
    () => ({ locale, setLocale, toggleLocale }),
    [locale, setLocale, toggleLocale],
  );

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale(): LocaleContextValue {
  return useContext(LocaleContext);
}
