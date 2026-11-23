import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/env";

/** Only the landing is public; signed-in areas are also marked noindex in app/(protected)/layout.tsx. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/oauth", "/profile", "/playground", "/api"] },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
