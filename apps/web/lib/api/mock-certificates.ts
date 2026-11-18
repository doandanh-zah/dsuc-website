// Sample certificates for mock mode (NEXT_PUBLIC_API_MOCK=1), matching Figma "Verify" (95:124, 95:1100).
// Plain data, no browser APIs: the /verify page's metadata (rendered on the server) reads it too.
// Certificates the mock user earns in the Academy are added in ./mock.ts from the Academy progress.

import { CERTIFICATE_ISSUER, type Certificate } from "@/lib/academy/certificate";

export const MOCK_CERTIFICATES: Certificate[] = [
  {
    code: "DSUC-RA-7K2Q9F",
    holder_name: "Nguyễn Ánh Dương",
    course: { slug: "rust-anchor-co-ban", title: "Rust & Anchor cho người mới" },
    issued_at: "2026-11-12T03:00:00.000Z",
    issuer: CERTIFICATE_ISSUER,
    status: "valid",
    revoked_at: null,
  },
  {
    code: "DSUC-S0-4MX81B",
    holder_name: "Trần Minh Khoa",
    course: { slug: "solana-tu-con-so-0", title: "Solana từ con số 0" },
    issued_at: "2026-09-02T03:00:00.000Z",
    issuer: CERTIFICATE_ISSUER,
    status: "revoked",
    revoked_at: "2026-10-01T03:00:00.000Z",
  },
];

export function mockSampleCertificate(code: string): Certificate | null {
  return MOCK_CERTIFICATES.find((c) => c.code === code) ?? null;
}
