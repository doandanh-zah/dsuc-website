// Certificates. Field names follow `Certificate` in contracts/openapi.yaml.
//
//   GET /me/certificates   (signed in, in the contract) → MyCertificate[]
//     { id, course_slug, course_title, issued_at, certificate_url }
//     `id` is the public code (DSUC-XX-XXXXXX); `certificate_url` is null or https://dsuc.website/verify/<id>.
//
//   GET /certificates/:code   (public, no token; NOT in the contract yet, tentative)
//     → the same fields + { holder_name, issuer, status: "valid" | "revoked", revoked_at }
//     404 when no certificate has that code. Only what the public page shows: no email, wallet or user id.

export const CERTIFICATE_ISSUER = "DUT Superteam University Club";

export type CertificateStatus = "valid" | "revoked";

export type Certificate = {
  code: string;
  holder_name: string;
  course: { slug: string; title: string };
  issued_at: string;
  issuer: string;
  status: CertificateStatus;
  revoked_at: string | null;
};

/** DSUC-<2 letters/digits>-<6 letters/digits>, e.g. DSUC-RA-7K2Q9F. */
export const CERTIFICATE_CODE_PATTERN = /^DSUC-[A-Z0-9]{2}-[A-Z0-9]{6}$/;

/** What people type or paste: trimmed, upper case, inner spaces removed. */
export function normalizeCertificateCode(raw: string): string {
  return raw.trim().replace(/\s+/g, "").toUpperCase();
}

export function isCertificateCode(code: string): boolean {
  return CERTIFICATE_CODE_PATTERN.test(code);
}

/** A well-formed code from an API field, or null. */
export function parseCertificateCode(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const code = normalizeCertificateCode(v);
  return isCertificateCode(code) ? code : null;
}

export const certificatePath = (code: string) => `/certificates/${encodeURIComponent(code)}`;
export const verifyHref = (code: string) => `/verify/${encodeURIComponent(code)}`;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

const text = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
const date = (v: unknown): string | null => {
  const s = text(v);
  return s && !Number.isNaN(Date.parse(s)) ? s : null;
};

/** GET /certificates/:code → the public view; null when the response is not usable (treated like "not found"). */
export function parseCertificate(v: unknown): Certificate | null {
  if (!isRecord(v)) return null;
  const code = parseCertificateCode(v.id);
  const holder = text(v.holder_name);
  const slug = text(v.course_slug);
  const title = text(v.course_title);
  const issued = date(v.issued_at);
  if (!code || !holder || !slug || !title || !issued) return null;
  const status: CertificateStatus = v.status === "valid" ? "valid" : "revoked";
  return {
    code,
    holder_name: holder,
    course: { slug, title },
    issued_at: issued,
    issuer: text(v.issuer) ?? CERTIFICATE_ISSUER,
    status,
    revoked_at: status === "revoked" ? date(v.revoked_at) : null,
  };
}

export const MY_CERTIFICATES_PATH = "/me/certificates";

/** One of the signed-in user's certificates, reduced to what links to /verify. */
export type MyCertificate = { code: string; course_slug: string; course_title: string; issued_at: string };

/** GET /me/certificates; rows without a usable code (from `id`, else from `certificate_url`) are dropped. */
export function parseMyCertificates(v: unknown): MyCertificate[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((row) => {
    if (!isRecord(row)) return [];
    const code = parseCertificateCode(row.id) ?? codeFromUrl(row.certificate_url);
    const slug = text(row.course_slug);
    const issued = date(row.issued_at);
    if (!code || !slug || !issued) return [];
    return [{ code, course_slug: slug, course_title: text(row.course_title) ?? slug, issued_at: issued }];
  });
}

function codeFromUrl(v: unknown): string | null {
  const url = text(v);
  const m = url ? /\/verify\/([^/?#]+)/.exec(url) : null;
  if (!m) return null;
  try {
    return parseCertificateCode(decodeURIComponent(m[1]));
  } catch {
    return null;
  }
}

/** The user's certificate for a course, if any. */
export function certificateFor(certs: readonly MyCertificate[] | null, slug: string): MyCertificate | null {
  return certs?.find((c) => c.course_slug === slug) ?? null;
}

/** dd/mm/yyyy in Vietnam time, as on the certificate. */
export function formatCertificateDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Ho_Chi_Minh" });
}
