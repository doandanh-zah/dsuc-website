import type { Metadata } from "next";
import { VideosAdmin } from "@/components/admin/videos/videos-admin";

export const metadata: Metadata = {
  title: "Video & Phụ đề · Admin · DSUC",
};

export default function AdminVideosPage() {
  return <VideosAdmin />;
}
