import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/env";

/** Public pages only. /apply, /events and /hackathon are redirects to external sites. */
export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: `${SITE_URL}/`, changeFrequency: "weekly", priority: 1 }];
}
