import { describe, expect, it, vi } from "vitest";
import { SAMPLE_IMAGE, handleUpload, type UploadDeps } from "@/lib/upload/handler";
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
