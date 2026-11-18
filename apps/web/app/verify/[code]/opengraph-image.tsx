import { formatCertificateDate } from "@/lib/academy/certificate";
import { loadCertificate } from "@/lib/academy/certificate-server";
import { OG_SIZE, renderCertificateOgImage } from "@/lib/seo/og";

// Share card for /verify/<code>: holder + course of a valid certificate, otherwise a generic card.
export const alt = "Chứng chỉ khoá học DSUC";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  let raw = code;
  try {
    raw = decodeURIComponent(code);
  } catch {
    // keep as is
  }
  const cert = await loadCertificate(raw);
  return renderCertificateOgImage(
    cert?.status === "valid"
      ? { holder_name: cert.holder_name, course_title: cert.course.title, issued: formatCertificateDate(cert.issued_at), code: cert.code }
      : null,
  );
}
