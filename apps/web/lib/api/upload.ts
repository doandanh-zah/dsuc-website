import { ApiError } from "./errors";
import { currentAccessToken } from "./client";
import { MAX_UPLOAD_BYTES, UPLOAD_ERRORS, sniffImage } from "@/lib/upload/rules";

export type UploadedImage = { url: string; width: number; height: number };

/**
 * Sends an image to the web app's own POST /api/upload (which stores it on the image host)
 * with the user's access token. Checks type and size first so the user gets a quick answer.
 */
export async function uploadImage(file: File, fetchImpl: typeof fetch = fetch): Promise<UploadedImage> {
  if (file.size === 0) throw new ApiError(400, "empty", UPLOAD_ERRORS.empty);
  if (file.size > MAX_UPLOAD_BYTES) throw new ApiError(400, "too_large", UPLOAD_ERRORS.size);
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  if (!sniffImage(head)) throw new ApiError(400, "bad_type", UPLOAD_ERRORS.type);

  const body = new FormData();
  body.append("file", file);
  const token = await currentAccessToken();
  const res = await fetchImpl("/api/upload", {
    method: "POST",
    body,
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });

  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    // fall through to the generic error
  }
  if (!res.ok) {
    const message =
      typeof data === "object" && data !== null && "error" in data && typeof (data as { error: unknown }).error === "string"
        ? (data as { error: string }).error
        : "Tải ảnh lên không thành công. Thử lại sau.";
    throw new ApiError(res.status, res.status === 401 ? "unauthorized" : "upload_failed", message);
  }
  const d = data as Partial<UploadedImage> | null;
  if (!d || typeof d.url !== "string") throw new ApiError(502, "upload_failed", "Tải ảnh lên không thành công. Thử lại sau.");
  return { url: d.url, width: Number(d.width) || 0, height: Number(d.height) || 0 };
}
