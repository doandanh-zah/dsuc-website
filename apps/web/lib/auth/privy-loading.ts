/**
 * When to load the login SDK (see DeferredPrivyProviders in app/providers.tsx).
 * `storedLogin`: whether this browser holds a stored session; null while hydrating (unknown).
 */
export function privyLoadPlan(pathname: string, storedLogin: boolean | null) {
  // A guest on the landing does not need the SDK until they press "Đăng nhập" (or the page is idle).
  const guestOnLanding = storedLogin === false && pathname === "/";
  return {
    guestOnLanding,
    /** Load right away: any other page (they need the session), or a probable signed-in visitor. */
    eager: storedLogin !== null && !guestOnLanding,
  };
}
