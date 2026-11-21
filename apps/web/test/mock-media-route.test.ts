import fs from "node:fs";
import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/images/mock/[...path]/route";

const files = vi.hoisted(() => ({ imported: vi.fn(), read: vi.fn() }));
vi.mock("node:fs/promises", async () => {
  const actual = await vi.importActual<typeof import("node:fs/promises")>("node:fs/promises");
  files.imported();
  return { readFile: (path: string) => { files.read(path); return actual.readFile(path); } };
});
const request = (path: string) => GET(new Request(`http://localhost/images/mock/${path}`), { params: Promise.resolve({ path: path.split("/") }) });
const assets = ["course-1.jpg", "course-2.jpg", "course-3.jpg", "project-1.jpg", "slides/token-account.pdf",
  ...[1, 2, 3, 4, 5, 6].map((n) => `slides/token-account-0${n}.png`)];
beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.unstubAllEnvs());

describe("development-only media route", () => {
  it.each(["0", "1", ""])("returns 404 without reading files in production with mock=%s", async (flag) => {
    vi.stubEnv("NODE_ENV", "production"); vi.stubEnv("NEXT_PUBLIC_API_MOCK", flag);
    for (const path of assets) expect((await request(path)).status).toBe(404);
    expect(files.imported).not.toHaveBeenCalled(); expect(files.read).not.toHaveBeenCalled();
  });

  it("keeps media unavailable in real API development mode", async () => {
    vi.stubEnv("NODE_ENV", "development"); vi.stubEnv("NEXT_PUBLIC_API_MOCK", "0");
    expect((await request("slides/token-account.pdf")).status).toBe(404);
    expect(files.imported).not.toHaveBeenCalled(); expect(files.read).not.toHaveBeenCalled();
  });

  it("rejects traversal, unknown files and prototype names before filesystem access", async () => {
    vi.stubEnv("NODE_ENV", "development"); vi.stubEnv("NEXT_PUBLIC_API_MOCK", "1");
    for (const path of ["../.env.local", "slides/../../.env.local", "%2e%2e/.env.local", "unknown.png", "toString", "__proto__"])
      expect((await request(path)).status).toBe(404);
    expect(files.imported).not.toHaveBeenCalled(); expect(files.read).not.toHaveBeenCalled();
  });

  it("serves all eleven unchanged fixtures only in explicit development mock mode", async () => {
    vi.stubEnv("NODE_ENV", "development"); vi.stubEnv("NEXT_PUBLIC_API_MOCK", "1");
    for (const path of assets) {
      const response = await request(path);
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toBe(path.endsWith(".pdf") ? "application/pdf" : path.endsWith(".png") ? "image/png" : "image/jpeg");
      expect(response.headers.get("x-content-type-options")).toBe("nosniff");
      const bytes = Buffer.from(await response.arrayBuffer());
      expect(bytes).toEqual(fs.readFileSync(`test/fixtures/media/mock/${path}`));
      if (path.endsWith(".pdf")) expect(createHash("sha256").update(bytes).digest("hex"))
        .toBe("6b5ae84ab0f8694838c9059b6d7be6c23089ba1176e554e7df039bff455634fc");
    }
    expect(files.read).toHaveBeenCalledTimes(11);
  });
});
