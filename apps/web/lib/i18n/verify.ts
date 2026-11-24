import type { Locale } from "@/lib/i18n/types";

export type VerifyCopy = {
  eyebrow: string;
  validPill: string;
  revokedPill: string;
  notFoundPill: string;
  certHeading: string;
  completedCourse: string;
  issuedDate: string;
  certCode: string;
  issuedBy: string;
  copyLink: string;
  copiedToast: string;
  copyErrorToast: string;
  viewCourse: string;
  publicNote: string;
  revokedTitle: (code: string) => string;
  badFormatTitle: (code: string) => string;
  missingCodeTitle: string;
  notFoundTitle: (code: string) => string;
  revokedBody: (date: string | null) => string;
  badFormatBody: string;
  notFoundBody: string;
  revokedWarning: string;
  formatError: string;
  codeLabel: string;
  codeHelper: string;
  checkBtn: string;
  loadingAria: string;
  errorTitle: string;
  errorBody: string;
  retry: string;
};

const VI: VerifyCopy = {
  eyebrow: "Xác minh chứng chỉ",
  validPill: "Chứng chỉ hợp lệ",
  revokedPill: "Chứng chỉ đã bị thu hồi",
  notFoundPill: "Không tìm thấy chứng chỉ",
  certHeading: "Chứng nhận hoàn thành",
  completedCourse: "đã hoàn thành khoá học",
  issuedDate: "Ngày cấp",
  certCode: "Mã chứng chỉ",
  issuedBy: "Cấp bởi",
  copyLink: "Sao chép liên kết",
  copiedToast: "Đã sao chép liên kết",
  copyErrorToast: "Không sao chép được. Hãy sao chép địa chỉ trên thanh trình duyệt.",
  viewCourse: "Xem khoá học",
  publicNote: "Trang này công khai. Ai có liên kết đều xem được tên, khoá học, ngày cấp và mã.",
  revokedTitle: (code) => `Chứng chỉ ${code} đã bị thu hồi`,
  badFormatTitle: (code) => `“${code}” không phải mã chứng chỉ`,
  missingCodeTitle: "Chưa có mã chứng chỉ",
  notFoundTitle: (code) => `Mã ${code} không khớp chứng chỉ nào`,
  revokedBody: (date) =>
    `${date ? `Chứng chỉ này bị thu hồi ngày ${date} và không còn hiệu lực.` : "Chứng chỉ này không còn hiệu lực."} Kiểm tra lại mã, hoặc nhập mã khác bên dưới.`,
  badFormatBody: "Mã chứng chỉ có dạng DSUC-XX-XXXXXX. Kiểm tra lại mã trên chứng chỉ, hoặc nhập lại bên dưới.",
  notFoundBody: "Mã có thể bị gõ sai, hoặc chứng chỉ đã bị thu hồi. Kiểm tra lại mã trên chứng chỉ, hoặc nhập lại bên dưới.",
  revokedWarning: "Chứng chỉ bị thu hồi cũng hiện là không hợp lệ. Cần hỏi thêm, liên hệ ban chủ nhiệm DSUC.",
  formatError: "Mã chưa đúng dạng DSUC-XX-XXXXXX (chữ và số).",
  codeLabel: "Mã chứng chỉ",
  codeHelper: "Dạng DSUC-XX-XXXXXX, không phân biệt hoa thường.",
  checkBtn: "Kiểm tra",
  loadingAria: "Đang kiểm tra chứng chỉ",
  errorTitle: "Chưa kiểm tra được chứng chỉ",
  errorBody: "Máy chủ chưa phản hồi. Kiểm tra kết nối mạng rồi thử lại.",
  retry: "Thử lại",
};

const EN: VerifyCopy = {
  eyebrow: "Certificate Verification",
  validPill: "Valid certificate",
  revokedPill: "Certificate revoked",
  notFoundPill: "Certificate not found",
  certHeading: "Certificate of Completion",
  completedCourse: "has completed the course",
  issuedDate: "Issued",
  certCode: "Certificate ID",
  issuedBy: "Issued by",
  copyLink: "Copy link",
  copiedToast: "Link copied",
  copyErrorToast: "Could not copy. Please copy the URL from your browser address bar.",
  viewCourse: "View course",
  publicNote: "This page is public. Anyone with the link can verify the holder, course, issue date, and ID.",
  revokedTitle: (code) => `Certificate ${code} has been revoked`,
  badFormatTitle: (code) => `“${code}” is not a valid certificate ID`,
  missingCodeTitle: "No certificate ID provided",
  notFoundTitle: (code) => `ID ${code} does not match any certificate`,
  revokedBody: (date) =>
    `${date ? `This certificate was revoked on ${date} and is no longer valid.` : "This certificate is no longer valid."} Double-check the ID or try another below.`,
  badFormatBody: "Certificate IDs follow the format DSUC-XX-XXXXXX. Check your certificate or enter another ID below.",
  notFoundBody: "The ID may be mistyped or the certificate may have been revoked. Double-check or enter another ID below.",
  revokedWarning: "Revoked certificates also display as invalid. Contact the DSUC Executive Board for inquiries.",
  formatError: "Invalid format. Expected DSUC-XX-XXXXXX (letters and digits).",
  codeLabel: "Certificate ID",
  codeHelper: "Format DSUC-XX-XXXXXX, case-insensitive.",
  checkBtn: "Verify",
  loadingAria: "Verifying certificate",
  errorTitle: "Could not verify certificate",
  errorBody: "The server did not respond. Check your connection and try again.",
  retry: "Retry",
};

export function getVerifyCopy(locale: Locale): VerifyCopy {
  return locale === "en" ? EN : VI;
}
