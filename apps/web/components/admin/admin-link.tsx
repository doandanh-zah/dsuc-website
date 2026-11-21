"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ComponentProps } from "react";
import { adminUiHref } from "@/lib/admin-url";

export function useAdminHref() {
  const pathname = usePathname();
  return (href: string) => adminUiHref(href, pathname);
}

/** Internal page links use the current host's address format, without a canonical redirect hop. */
export function AdminLink({ href, ...props }: ComponentProps<typeof Link>) {
  const adminHref = useAdminHref();
  return <Link {...props} href={typeof href === "string" ? adminHref(href) : href} />;
}
