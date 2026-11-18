import { afterEach, describe, expect, it, vi } from "vitest";
import {
  formatCertificateDate,
  isCertificateCode,
  normalizeCertificateCode,
  parseCertificate,
  parseCertificateCode,
  verifyHref,
} from "@/lib/academy/certificate";
import { certificateFor, parseMyCertificates } from "@/lib/academy/certificate";
import { mockFetch } from "@/lib/api/mock";
import { MOCK_ACADEMY_COURSES, MOCK_ACADEMY_STORAGE_KEY, mockCertificateCode } from "@/lib/api/mock-academy";

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}

afterEach(() => vi.unstubAllGlobals());

const valid = {
  id: "DSUC-RA-7K2Q9F",
  course_slug: "rust-anchor-co-ban",
  course_title: "Rust & Anchor cho người mới",
  issued_at: "2026-11-12T03:00:00.000Z",
  certificate_url: "https://dsuc.website/verify/DSUC-RA-7K2Q9F",
  holder_name: "Nguyễn Ánh Dương",
  issuer: "DUT Superteam University Club",
  status: "valid",
};
const parsedValid = {
  code: "DSUC-RA-7K2Q9F",
  holder_name: "Nguyễn Ánh Dương",
  course: { slug: "rust-anchor-co-ban", title: "Rust & Anchor cho người mới" },
  issued_at: "2026-11-12T03:00:00.000Z",
  issuer: "DUT Superteam University Club",
  status: "valid",
  revoked_at: null,
};

describe("certificate code", () => {
  it("normalizes what people type", () => {
    expect(normalizeCertificateCode("  dsuc-ra-7k2q9f ")).toBe("DSUC-RA-7K2Q9F");
    expect(normalizeCertificateCode("DSUC - RA - 7K2Q9F")).toBe("DSUC-RA-7K2Q9F");
  });

  it("checks the format before any request", () => {
    expect(isCertificateCode("DSUC-RA-7K2Q9F")).toBe(true);
    expect(isCertificateCode("dsuc-ra-7k2q9f")).toBe(false);
    expect(isCertificateCode("DSUC-RA-")).toBe(false);
    expect(isCertificateCode("DSUC-RAX-7K2Q9F")).toBe(false);
    expect(isCertificateCode("DSUC-RA-7K2Q9F/../x")).toBe(false);
    expect(parseCertificateCode(" dsuc-ra-7k2q9f")).toBe("DSUC-RA-7K2Q9F");
    expect(parseCertificateCode(42)).toBeNull();
  });

  it("builds the public link", () => {
    expect(verifyHref("DSUC-RA-7K2Q9F")).toBe("/verify/DSUC-RA-7K2Q9F");
  });
});

describe("parseCertificate", () => {
  it("keeps only the public fields", () => {
    const cert = parseCertificate({ ...valid, email: "a@b.c", wallet: "xyz" });
    expect(cert).toEqual(parsedValid);
    expect(cert && "email" in cert).toBe(false);
  });

  it("treats anything but status=valid as not valid", () => {
    expect(parseCertificate({ ...valid, status: "revoked", revoked_at: "2026-11-13T00:00:00Z" })?.status).toBe("revoked");
    expect(parseCertificate({ ...valid, status: "weird" })?.status).toBe("revoked");
    expect(parseCertificate({ ...valid, status: undefined })?.status).toBe("revoked");
  });

  it("rejects incomplete rows", () => {
    expect(parseCertificate(null)).toBeNull();
    expect(parseCertificate({ ...valid, holder_name: " " })).toBeNull();
    expect(parseCertificate({ ...valid, course_title: null })).toBeNull();
    expect(parseCertificate({ ...valid, id: "not-a-code" })).toBeNull();
    expect(parseCertificate({ ...valid, issued_at: "not a date" })).toBeNull();
  });

  it("formats the date in Vietnam time", () => {
    expect(formatCertificateDate("2026-11-11T18:00:00.000Z")).toBe("12/11/2026");
  });
});

describe("GET /me/certificates (contract Certificate)", () => {
  const row = { id: "DSUC-RA-7K2Q9F", course_slug: "rust", course_title: "Rust", issued_at: "2026-11-12T03:00:00.000Z", certificate_url: null };

  it("uses `id` as the public code, else the code in certificate_url", () => {
    expect(parseMyCertificates([row])[0].code).toBe("DSUC-RA-7K2Q9F");
    const fromUrl = parseMyCertificates([{ ...row, id: "uuid-1", certificate_url: "https://dsuc.website/verify/dsuc-ra-7k2q9f" }]);
    expect(fromUrl[0].code).toBe("DSUC-RA-7K2Q9F");
    expect(parseMyCertificates([{ ...row, id: "uuid-1" }])).toEqual([]);
    expect(parseMyCertificates(null)).toEqual([]);
  });

  it("finds the certificate of a course", () => {
    const certs = parseMyCertificates([row]);
    expect(certificateFor(certs, "rust")?.code).toBe("DSUC-RA-7K2Q9F");
    expect(certificateFor(certs, "other")).toBeNull();
    expect(certificateFor(null, "rust")).toBeNull();
  });
});

describe("mock GET /certificates/:code", () => {
  it("serves the Figma samples without signing in", async () => {
    vi.stubGlobal("localStorage", memoryStorage());
    const cert = parseCertificate(await mockFetch("/certificates/DSUC-RA-7K2Q9F", undefined, null));
    expect(cert?.status).toBe("valid");
    expect(cert?.holder_name).toBe("Nguyễn Ánh Dương");
    const revoked = parseCertificate(await mockFetch("/certificates/DSUC-S0-4MX81B", undefined, null));
    expect(revoked?.status).toBe("revoked");
  });

  it("is 404 for unknown codes", async () => {
    vi.stubGlobal("localStorage", memoryStorage());
    await expect(mockFetch("/certificates/DSUC-RA-0000XX", undefined, null)).rejects.toMatchObject({ status: 404 });
  });

  it("issues a certificate when the mock user completes a course", async () => {
    const seed = MOCK_ACADEMY_COURSES[0];
    const at = "2026-11-15T10:00:00.000Z";
    const completed = Object.fromEntries(seed.chapters.flatMap((ch) => ch.lessons.map((l) => [l.id, at])));
    vi.stubGlobal(
      "localStorage",
      memoryStorage({
        [MOCK_ACADEMY_STORAGE_KEY]: JSON.stringify({ v: 1, completed, tests: {} }),
        "dsuc.mockMe": JSON.stringify({ display_name: "Lê Văn A" }),
      }),
    );
    const code = mockCertificateCode(seed.slug, at);
    expect(isCertificateCode(code)).toBe(true);

    const mine = parseMyCertificates(await mockFetch("/me/certificates", undefined, { did: "did:privy:test" }));
    expect(certificateFor(mine, seed.slug)?.code).toBe(code);

    const cert = parseCertificate(await mockFetch(`/certificates/${code}`, undefined, null));
    expect(cert).toMatchObject({ code, holder_name: "Lê Văn A", status: "valid", course: { slug: seed.slug } });
  });
});
