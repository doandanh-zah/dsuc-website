import { redirectTo } from "@/lib/links";

export function GET() {
  return redirectTo("events");
}
