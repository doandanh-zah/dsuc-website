import type { Metadata } from "next";
import { AuthGuard } from "@/components/auth/auth-guard";

// Signed-in pages: keep them out of search results (robots.txt also blocks some of them).
export const metadata: Metadata = { robots: { index: false, follow: false } };

// Sign-in state lives in the browser (Privy), so entering this group waits for it.
export const instant = false;

export default function ProtectedLayout({ children }: LayoutProps<"/">) {
  return <AuthGuard>{children}</AuthGuard>;
}
