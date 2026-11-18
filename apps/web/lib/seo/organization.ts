import { SITE_URL } from "@/lib/env";
import { DEFAULT_LINKS, SOCIAL_LINKS } from "@/lib/links";

/** schema.org Organization for the landing (JSON-LD). */
export function organizationJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "DUT Superteam University Club",
    alternateName: "DSUC",
    url: SITE_URL,
    logo: `${SITE_URL}/dsuc-mark.png`,
    description:
      "CLB sinh viên Solana của Đại học Bách khoa – Đại học Đà Nẵng. Cùng nhau học, build và ship sản phẩm trên Solana.",
    sameAs: [SOCIAL_LINKS.x, SOCIAL_LINKS.fanpage, DEFAULT_LINKS.events],
  };
}

/** JSON for a <script type="application/ld+json">, with "<" escaped so it cannot close the tag. */
export function jsonLdScript(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
