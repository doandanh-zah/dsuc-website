const PRIVY_OAUTH_PARAMS = ["privy_oauth_code", "privy_oauth_state", "privy_oauth_provider"] as const;

/** True when a URL query string carries a Privy OAuth redirect callback. */
export function hasPrivyOAuthCallback(search: string): boolean {
  if (!search) return false;
  const params = new URLSearchParams(search);
  return PRIVY_OAUTH_PARAMS.some((key) => params.has(key));
}

/**
 * When to load the login SDK (see DeferredPrivyProviders in app/providers.tsx).
 * `storedLogin`: whether this browser holds a stored session; null while hydrating (unknown).
 * `search`: current URL query string, used to detect OAuth redirect callbacks on the landing page.
 */
export function privyLoadPlan(pathname: string, storedLogin: boolean | null, search = "") {
  const oauthCallback = hasPrivyOAuthCallback(search);
  // A guest on the landing does not need the SDK until they press "Đăng nhập",
  // unless they are returning from an OAuth redirect callback.
  const guestOnLanding = storedLogin === false && pathname === "/" && !oauthCallback;
  return {
    guestOnLanding,
    /** Load right away: any other page, a probable signed-in visitor, or an OAuth redirect callback. */
    eager: storedLogin !== null && !guestOnLanding,
  };
}
