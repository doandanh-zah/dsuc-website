import { cacheLife } from "next/cache";
import { API_MOCK, API_URL } from "@/lib/env";
import { certificatePath, isCertificateCode, normalizeCertificateCode, parseCertificate, type Certificate } from "./certificate";

/**
 * The certificate for the /verify page's metadata and share image, read on the server.
 * null when the code is malformed, unknown, or the API cannot be reached (the page then falls back
 * to a generic card; the page body checks again in the browser).
 * Mock mode knows only the samples: certificates earned in a browser live in its localStorage.
 */
export async function loadCertificate(rawCode: string): Promise<Certificate | null> {
  "use cache";
  cacheLife("minutes");
  const code = normalizeCertificateCode(rawCode);
  if (!isCertificateCode(code)) return null;
  if (process.env.NODE_ENV !== "production" && API_MOCK) {
    const { mockSampleCertificate } = await import("@/lib/api/mock-certificates");
    return parseCertificate(mockSampleCertificate(code));
  }
  if (!API_URL) return null;
  try {
    const res = await fetch(`${API_URL}${certificatePath(code)}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    return parseCertificate(await res.json());
  } catch {
    return null;
  }
}
