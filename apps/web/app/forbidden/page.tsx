import type { Metadata } from "next";
import { ForbiddenScreen } from "@/components/system/forbidden-screen";

export const metadata: Metadata = {
  title: "403 — Không có quyền truy cập",
  robots: { index: false, follow: false },
};

export default function ForbiddenPage() {
  return <ForbiddenScreen />;
}
