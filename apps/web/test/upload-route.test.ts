import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { SAMPLE_IMAGE, handleUpload, type UploadDeps } from "@/lib/upload/handler";
import { imageDimensions, readR2Config, type R2Config } from "@/lib/upload/r2";
import { sniffImage } from "@/lib/upload/rules";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
const WEBP = new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 ");

function request(bytes: Uint8Array | null, { token = "good", type = "image/png", name = "a.png" } = {}) {
  const form = new FormData();
  if (bytes) form.append("file", new File([new Uint8Array(bytes)], name, { type }));
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  return new Request("http://localhost/api/upload", { method: "POST", body: form, headers });
}

function deps(over: Partial<UploadDeps> = {}): UploadDeps {
  return {
    verifyToken: async (t) => {
      if (t !== "good") throw new Error("bad token");
      return { sub: "did:privy:x" };
    },
    fetch: vi.fn(async () =>
      Response.json({ data: { url: "https://i.ibb.co/x/a.png", width: 64, height: 64 }, success: true }),
    ) as unknown as typeof fetch,
    apiKey: "secret-key",
    devBypass: false,
    ...over,
  };
}

describe("sniffImage", () => {
  it("recognises JPEG, PNG and WebP by their first bytes", () => {
    expect([sniffImage(JPEG), sniffImage(PNG), sniffImage(WEBP)]).toEqual(["jpeg", "png", "webp"]);
    expect(sniffImage(new TextEncoder().encode("GIF89a"))).toBeNull();
  });
});

describe("POST /api/upload", () => {
  it("401 without a token or with an invalid one", async () => {
    expect((await handleUpload(request(PNG, { token: "" }), deps())).status).toBe(401);
    expect((await handleUpload(request(PNG, { token: "forged" }), deps())).status).toBe(401);
  });

  it("400 when the bytes are not an accepted image, whatever the Content-Type says", async () => {
    const gif = new TextEncoder().encode("GIF89a....");
    const res = await handleUpload(request(gif, { type: "image/png" }), deps());
    expect(res.status).toBe(400);
  });

  it("400 when the file is over 2 MB or missing", async () => {
    const big = new Uint8Array(2 * 1024 * 1024 + 1);
    big.set(PNG);
    expect((await handleUpload(request(big), deps())).status).toBe(400);
    expect((await handleUpload(request(null), deps())).status).toBe(400);
  });

  it("200 with the hosted image, sending the key only to the image host", async () => {
    const d = deps();
    const res = await handleUpload(request(JPEG, { type: "image/jpeg", name: "a.jpg" }), d);
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ url: "https://i.ibb.co/x/a.png", width: 64, height: 64 });
    const [url] = (d.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(String(url)).toMatch(/^https:\/\/api\.imgbb\.com\/1\/upload\?key=secret-key$/);
  });

  it("does not pass the image host's error or the key back to the client", async () => {
    const log = vi.fn();
    const failing = vi.fn(async () => Response.json({ error: { message: "Invalid API v1 key secret-key" } }, { status: 400 }));
    const res = await handleUpload(request(PNG), deps({ fetch: failing as unknown as typeof fetch, log }));
    expect(res.status).toBe(502);
    const text = await res.text();
    expect(text).not.toContain("secret-key");
    expect(text).not.toContain("Invalid API");
    expect(log.mock.calls.flat().join(" ")).not.toContain("secret-key");
  });

  it("returns a sample image in dev bypass mode when no key is set", async () => {
    const res = await handleUpload(request(PNG, { token: "" }), deps({ devBypass: true, apiKey: undefined }));
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual(SAMPLE_IMAGE);
  });

  it("503 outside dev mode when no key is set", async () => {
    expect((await handleUpload(request(PNG), deps({ apiKey: "" }))).status).toBe(503);
  });
});

const R2_FIXTURE: R2Config = {
  accountId: "acct123456",
  accessKeyId: "r2-access-key",
  secretAccessKey: "r2-super-secret-key",
  bucket: "dsuc-media",
  publicUrl: "https://media.dsuc.website/",
};

function pngWithSize(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(24);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  bytes.set([0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52], 8);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width, false);
  view.setUint32(20, height, false);
  return bytes;
}

describe("Cloudflare R2 upload", () => {
  it("readR2Config requires all five env vars and strips trailing slashes", () => {
    expect(readR2Config({ R2_ACCOUNT_ID: "a" })).toBeUndefined();
    expect(
      readR2Config({
        R2_ACCOUNT_ID: " acct ",
        R2_ACCESS_KEY_ID: " key ",
        R2_SECRET_ACCESS_KEY: " secret ",
        R2_BUCKET: " bucket ",
        R2_PUBLIC_URL: " https://media.dsuc.website/// ",
      }),
    ).toEqual({
      accountId: "acct",
      accessKeyId: "key",
      secretAccessKey: "secret",
      bucket: "bucket",
      publicUrl: "https://media.dsuc.website",
    });
  });

  it("extracts dimensions from PNG headers and returns 0x0 when unknown", () => {
    expect(imageDimensions(pngWithSize(320, 180), "png")).toEqual({ width: 320, height: 180 });
    expect(imageDimensions(PNG, "png")).toEqual({ width: 0, height: 0 });
  });

  it("signs PUT requests with AWS SigV4 and returns the R2 public URL", async () => {
    const sizedPng = pngWithSize(256, 128);
    const mockFetch = vi.fn(async () => new Response(null, { status: 200 })) as unknown as typeof fetch;
    const fixedNow = () => new Date("2026-12-11T07:30:00.000Z");

    const res = await handleUpload(
      request(sizedPng, { type: "image/png", name: "avatar.png" }),
      deps({ r2: R2_FIXTURE, apiKey: undefined, fetch: mockFetch, now: fixedNow }),
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as { url: string; width: number; height: number };
    expect(body.width).toBe(256);
    expect(body.height).toBe(128);
    expect(body.url).toMatch(/^https:\/\/media\.dsuc\.website\/uploads\/2026\/12\/[0-9a-f-]{36}\.png$/);

    const [endpoint, init] = (mockFetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect(endpoint).toMatch(
      /^https:\/\/acct123456\.r2\.cloudflarestorage\.com\/dsuc-media\/uploads\/2026\/12\/[0-9a-f-]{36}\.png$/,
    );
    expect(init.method).toBe("PUT");

    const headers = init.headers as Record<string, string>;
    const expectedHash = createHash("sha256").update(sizedPng).digest("hex");
    expect(headers["x-amz-content-sha256"]).toBe(expectedHash);
    expect(headers["x-amz-date"]).toBe("20261211T073000Z");
    expect(headers["Content-Type"]).toBe("image/png");
    expect(headers["Cache-Control"]).toBe("public, max-age=31536000, immutable");
    expect(headers.Authorization).toMatch(
      /^AWS4-HMAC-SHA256 Credential=r2-access-key\/20261211\/auto\/s3\/aws4_request, SignedHeaders=cache-control;content-type;host;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/,
    );
  });

  it("prefers R2 over imgbb when both are configured", async () => {
    const mockFetch = vi.fn(async () => new Response(null, { status: 200 })) as unknown as typeof fetch;
    const res = await handleUpload(
      request(JPEG, { type: "image/jpeg", name: "photo.jpg" }),
      deps({ r2: R2_FIXTURE, apiKey: "legacy-imgbb-key", fetch: mockFetch }),
    );

    expect(res.status).toBe(200);
    const [endpoint] = (mockFetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [string];
    expect(endpoint).toContain("r2.cloudflarestorage.com");
    expect(endpoint).not.toContain("imgbb.com");
  });

  it("returns 502 on R2 HTTP failure or network error without leaking credentials", async () => {
    const log = vi.fn();
    const failStatus = vi.fn(async () => new Response("AccessDenied r2-super-secret-key", { status: 403 }));
    const res1 = await handleUpload(
      request(WEBP, { type: "image/webp", name: "a.webp" }),
      deps({ r2: R2_FIXTURE, apiKey: undefined, fetch: failStatus as unknown as typeof fetch, log }),
    );
    expect(res1.status).toBe(502);
    const text1 = await res1.text();
    expect(text1).not.toContain("r2-super-secret-key");
    expect(text1).not.toContain("r2-access-key");
    expect(text1).not.toContain("AccessDenied");

    const failNet = vi.fn(async () => {
      throw new Error("socket hang up r2-super-secret-key");
    });
    const res2 = await handleUpload(
      request(PNG),
      deps({ r2: R2_FIXTURE, apiKey: undefined, fetch: failNet as unknown as typeof fetch, log }),
    );
    expect(res2.status).toBe(502);
    expect(log.mock.calls.flat().join(" ")).not.toContain("r2-super-secret-key");
    expect(log.mock.calls.flat().join(" ")).not.toContain("r2-access-key");
  });
});
