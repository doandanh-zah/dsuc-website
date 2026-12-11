// Core of POST /api/upload, kept free of Next.js and of the JWT library so it can be tested.
// app/api/upload/route.ts wires in the real token check, fetch and environment.

import { uploadToR2, type R2Config } from "./r2";
import { MAX_UPLOAD_BYTES, UPLOAD_ERRORS, sniffImage } from "./rules";

export const IMGBB_ENDPOINT = "https://api.imgbb.com/1/upload";

/** Shown when no image host key is configured in mock + dev-login mode. */
export const SAMPLE_IMAGE = { url: "/dsuc-mark.png", width: 512, height: 512 };

export type UploadDeps = {
  /** Resolves when the bearer token is a valid access token for this app; rejects otherwise. */
  verifyToken: (token: string) => Promise<unknown>;
  fetch: typeof fetch;
  /** Cloudflare R2 configuration (server-only, preferred when set). */
  r2?: R2Config | undefined;
  /** IMGBB_API_KEY (server-only, legacy fallback when R2 is not configured). */
  apiKey?: string | undefined;
  /** Mock + dev-login in development: no token needed, and a sample image when there is no host config. */
  devBypass: boolean;
  /** Where to report failures; never receives credentials or the image host's raw answer. */
  log?: (message: string) => void;
  /** Optional clock for deterministic tests. */
  now?: () => Date;
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

function bearer(req: Request): string | null {
  const m = /^Bearer\s+(\S+)$/i.exec(req.headers.get("authorization") ?? "");
  return m ? m[1] : null;
}

export async function handleUpload(req: Request, deps: UploadDeps): Promise<Response> {
  if (!deps.devBypass) {
    const token = bearer(req);
    if (!token) return json(401, { error: "Cần đăng nhập để tải ảnh lên." });
    try {
      await deps.verifyToken(token);
    } catch {
      return json(401, { error: "Phiên đăng nhập không hợp lệ hoặc đã hết hạn." });
    }
  }

  // Reject oversized bodies before reading them when the client says how big they are.
  const declared = Number(req.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_UPLOAD_BYTES + 64 * 1024) return json(400, { error: UPLOAD_ERRORS.size });

  let file: FormDataEntryValue | null;
  try {
    file = (await req.formData()).get("file");
  } catch {
    return json(400, { error: "Yêu cầu không hợp lệ: cần multipart/form-data có trường file." });
  }
  if (!file || typeof file === "string" || file.size === 0) return json(400, { error: UPLOAD_ERRORS.empty });
  if (file.size > MAX_UPLOAD_BYTES) return json(400, { error: UPLOAD_ERRORS.size });

  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniffImage(bytes);
  if (!kind) return json(400, { error: UPLOAD_ERRORS.type });

  if (deps.r2) {
    const result = await uploadToR2({
      bytes,
      kind,
      config: deps.r2,
      fetch: deps.fetch,
      now: deps.now?.(),
      log: deps.log,
    });
    if (!result) return json(502, { error: "Tải ảnh lên không thành công. Thử lại sau." });
    return json(200, result);
  }

  if (!deps.apiKey) {
    if (deps.devBypass) return json(200, SAMPLE_IMAGE);
    deps.log?.("upload: neither R2 nor IMGBB_API_KEY is set");
    return json(503, { error: "Chưa cấu hình nơi lưu ảnh. Báo Ban điều hành." });
  }

  const form = new FormData();
  form.append("image", Buffer.from(bytes).toString("base64"));
  let res: Response;
  try {
    res = await deps.fetch(`${IMGBB_ENDPOINT}?key=${encodeURIComponent(deps.apiKey)}`, { method: "POST", body: form });
  } catch {
    deps.log?.("upload: image host unreachable");
    return json(502, { error: "Tải ảnh lên không thành công. Thử lại sau." });
  }

  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    // handled below
  }
  const d = (data as { data?: { url?: unknown; width?: unknown; height?: unknown } } | null)?.data;
  if (!res.ok || !d || typeof d.url !== "string") {
    deps.log?.(`upload: image host answered ${res.status}`);
    return json(502, { error: "Tải ảnh lên không thành công. Thử lại sau." });
  }
  return json(200, { url: d.url, width: Number(d.width) || 0, height: Number(d.height) || 0 });
}
