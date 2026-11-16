import { AuthGuard } from "@/components/auth/auth-guard";

// Sign-in state lives in the browser (Privy), so entering this group waits for it.
export const instant = false;

export default function ProtectedLayout({ children }: LayoutProps<"/">) {
  return <AuthGuard>{children}</AuthGuard>;
}
