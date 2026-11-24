"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ComponentProps } from "react";
import { socialUiHref } from "@/lib/social-url";

export function useSocialHref() {
  const pathname = usePathname();
  return (href: string) => socialUiHref(href, pathname);
}

/** Internal Social links keep /social/* on localhost/preview and clean paths on social.dsuc.website. */
export function SocialLink({ href, ...props }: ComponentProps<typeof Link>) {
  const toSocial = useSocialHref();
  return <Link {...props} href={typeof href === "string" ? toSocial(href) : href} />;
}
