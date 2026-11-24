import type { Metadata } from "next";
import type { ReactNode } from "react";
import { SocialGuard } from "@/components/social/social-guard";
import { SocialShell } from "@/components/social/social-shell";
import { SocialWorkspaceProvider } from "@/components/social/social-workspace-context";

// Waits for GET /me in the browser before deciding between DSUC Social and 403.
export const instant = false;

export const metadata: Metadata = {
  title: "DSUC Social",
  robots: { index: false, follow: false },
};

export default function SocialLayout({ children }: { children: ReactNode }) {
  return (
    <SocialGuard>
      <SocialWorkspaceProvider>
        <SocialShell>{children}</SocialShell>
      </SocialWorkspaceProvider>
    </SocialGuard>
  );
}
