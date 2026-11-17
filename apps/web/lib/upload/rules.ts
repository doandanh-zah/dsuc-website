// Shared by the browser (early feedback) and the /api/upload route (the real check).

export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;

export type ImageKind = "jpeg" | "png" | "webp";

export const ACCEPTED_TYPES = "image/jpeg,image/png,image/webp";

/** Detects the format from the first bytes; never trusts the declared Content-Type. */
export function sniffImage(bytes: Uint8Array): ImageKind | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpeg";
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length >= 8 && png.every((b, i) => bytes[i] === b)) return "png";
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.slice(from, to));
  if (bytes.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "webp";
  return null;
}

export const UPLOAD_ERRORS = {
  type: "Chỉ nhận ảnh JPG, PNG hoặc WebP.",
  size: "Ảnh tối đa 2 MB.",
  empty: "Chưa chọn ảnh.",
} as const;
