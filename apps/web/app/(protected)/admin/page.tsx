import { redirect } from "next/navigation";

// No dashboard yet: the first built admin screen is the entry point.
export default function Page() {
  redirect("/admin/content");
}
