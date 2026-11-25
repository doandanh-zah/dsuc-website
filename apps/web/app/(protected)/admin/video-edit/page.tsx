import type { Metadata } from "next";
import { SubtitleEditor } from "@/components/admin/videos/subtitle-editor";

// Served at /admin/videos/<id> (and /videos/<id> on the admin host) through a rewrite in
// next.config.ts and proxy.ts so Cache Components stays compatible with the client-side auth guard.
export const instant = false;

export const metadata: Metadata = {
  title: "Subtitle Editor · Admin · DSUC",
};

export default function AdminVideoEditPage() {
  return <SubtitleEditor />;
}
