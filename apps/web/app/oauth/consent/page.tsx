import type { Metadata } from "next";
import { Suspense } from "react";
import { OAuthConsent } from "@/components/agent/oauth-consent";

// admin.dsuc.website/oauth/consent?request=<id>: where the MCP server's authorize endpoint
// sends the browser (contract: Backend PR #169, issue #166). Outside the admin layout on purpose: no
// sidebar, and guests / non-admins get their own states instead of the admin guard. Everything is
// read in the browser (Suspense for useSearchParams); proxy.ts adds no-store and noindex headers.
export const instant = false;

export const metadata: Metadata = {
  title: "Cho phép agent",
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
};

export default function Page() {
  return (
    <Suspense fallback={null}>
      <OAuthConsent />
    </Suspense>
  );
}
