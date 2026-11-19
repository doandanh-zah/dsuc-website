"use client";

import { useEffect, type ReactNode } from "react";
import { AuthGuard } from "@/components/auth/auth-guard";
import { SignedInHome } from "@/components/home/signed-in-home";
import { useSession } from "@/lib/auth/session";

/** Id of the element that wraps the guest landing on "/". */
export const GUEST_LANDING_ID = "guest-landing";

/**
 * Runs before the landing is painted (inline, first thing inside its wrapper): when the login
 * service has a stored session, hide the landing until we know whether the visitor is signed in,
 * so a signed-in user never sees it flash. Shown again after 4s whatever happens.
 */
export const AUTH_HINT_SCRIPT = `(function(){var el=document.currentScript&&document.currentScript.parentElement;if(!el)return;try{if(localStorage.getItem("privy:token")||localStorage.getItem("privy:refresh_token")){el.setAttribute("data-auth-hint","1");setTimeout(function(){el.removeAttribute("data-auth-hint")},4000)}}catch(e){}})();`;

/**
 * "/" shows the guest landing (`guest`) or, once the session is ready and signed in, the member home.
 * The landing stays in the server HTML for guests and search engines.
 */
export function HomeGate({ guest }: { guest: ReactNode }) {
  const { ready, authenticated } = useSession();
  const signedIn = ready && authenticated;

  useEffect(() => {
    if (ready) document.getElementById(GUEST_LANDING_ID)?.removeAttribute("data-auth-hint");
  }, [ready, signedIn]);

  return signedIn ? <AuthGuard><SignedInHome /></AuthGuard> : guest;
}
