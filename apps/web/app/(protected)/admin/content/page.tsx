import { HomeContentAdmin } from "@/components/admin/content/home-content-admin";

// Rendered only after the client-side auth guard resolves, so it cannot be validated as instant.
export const instant = false;

export default function Page() {
  return <HomeContentAdmin />;
}
