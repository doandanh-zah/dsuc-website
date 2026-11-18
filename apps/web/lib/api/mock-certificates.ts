// Sample certificates for mock mode (NEXT_PUBLIC_API_MOCK=1), matching Figma "Verify" (95:124, 95:1100),
// in the public GET /certificates/:code shape (lib/academy/certificate.ts).
// Plain data, no browser APIs: the /verify page's metadata (rendered on the server) reads it too.
// Certificates the mock user earns in the Academy are added in ./mock.ts from the Academy progress.

import { CERTIFICATE_ISSUER } from "@/lib/academy/certificate";

export const MOCK_CERTIFICATES = [
  {
    id: "DSUC-RA-7K2Q9F",
    course_slug: "rust-anchor-co-ban",
    course_title: "Rust & Anchor cho người mới",
    issued_at: "2026-11-12T03:00:00.000Z",
    certificate_url: "https://dsuc.website/verify/DSUC-RA-7K2Q9F",
    holder_name: "Nguyễn Ánh Dương",
    issuer: CERTIFICATE_ISSUER,
    status: "valid",
    revoked_at: null,
  },
  {
    id: "DSUC-S0-4MX81B",
    course_slug: "solana-tu-con-so-0",
    course_title: "Solana từ con số 0",
    issued_at: "2026-09-02T03:00:00.000Z",
    certificate_url: "https://dsuc.website/verify/DSUC-S0-4MX81B",
    holder_name: "Trần Minh Khoa",
    issuer: CERTIFICATE_ISSUER,
    status: "revoked",
    revoked_at: "2026-10-01T03:00:00.000Z",
  },
] as const;

export function mockSampleCertificate(code: string) {
  return MOCK_CERTIFICATES.find((c) => c.id === code) ?? null;
}
