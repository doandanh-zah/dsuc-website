import { redirect } from "next/navigation";

// Rendered only after the client-side auth guard resolves, so it cannot be validated as instant.
export const instant = false;

// No dashboard yet: the first built admin screen is the entry point.
export default function Page() {
  redirect("/admin/content");
}
