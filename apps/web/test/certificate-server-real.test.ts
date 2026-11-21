import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadCertificate } from "@/lib/academy/certificate-server";

const config = vi.hoisted(() => ({ mock: false, sample: vi.fn(), imported: vi.fn() }));
vi.mock("next/cache", () => ({ cacheLife: vi.fn() }));
vi.mock("@/lib/env", () => ({ get API_MOCK() { return config.mock; }, API_URL: "https://api.example.test" }));
vi.mock("@/lib/api/mock-certificates", () => {
  config.imported();
  return { mockSampleCertificate: config.sample };
});

const certificate = {
  id: "DSUC-RT-ABC123", holder_name: "Người học từ API", course_slug: "published-course",
  course_title: "Khoá học từ API", issued_at: "2026-11-20T08:00:00Z",
  issuer: "DUT Superteam University Club", status: "valid", revoked_at: null,
};
const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => {
  config.mock = false;
  vi.clearAllMocks();
  vi.stubEnv("NODE_ENV", "production");
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("server certificate source", () => {
  it("uses only the API in production, even if a mock flag was supplied", async () => {
    config.mock = true;
    fetchMock.mockResolvedValue(new Response(JSON.stringify(certificate), { status: 200 }));
    expect(await loadCertificate(certificate.id)).toMatchObject({ holder_name: certificate.holder_name });
    expect(fetchMock).toHaveBeenCalledWith(`https://api.example.test/certificates/${certificate.id}`, expect.objectContaining({ headers: { Accept: "application/json" } }));
    expect(config.imported).not.toHaveBeenCalled();
    expect(config.sample).not.toHaveBeenCalled();
  });

  it("does not substitute a known sample for a real API 404", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 404 }));
    expect(await loadCertificate("DSUC-RA-7K2Q9F")).toBeNull();
    expect(config.sample).not.toHaveBeenCalled();
    expect(config.imported).not.toHaveBeenCalled();
  });

  it("returns no certificate for unavailable or malformed API data", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 503 }));
    expect(await loadCertificate(certificate.id)).toBeNull();
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    expect(await loadCertificate(certificate.id)).toBeNull();
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 200 }));
    expect(await loadCertificate(certificate.id)).toBeNull();
    expect(config.sample).not.toHaveBeenCalled();
  });

  it("does not request malformed codes", async () => {
    expect(await loadCertificate("not-a-certificate")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("retains samples only for explicitly selected development mock mode", async () => {
    config.mock = true;
    vi.stubEnv("NODE_ENV", "development");
    config.sample.mockReturnValue(certificate);
    expect(await loadCertificate(certificate.id)).toMatchObject({ holder_name: certificate.holder_name });
    expect(config.sample).toHaveBeenCalledWith(certificate.id);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
