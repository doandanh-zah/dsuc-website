import { DataAdmin } from "@/components/admin/data/data-admin";

// Rendered only after the client-side auth guard resolves, so it cannot be validated as instant.
export const instant = false;

export default function Page() {
  return <DataAdmin />;
}
