export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly field?: string | null;

  constructor(status: number, code: string, message: string, field?: string | null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.field = typeof field === "string" || field === null ? field : undefined;
  }
}


const MESSAGES: Record<string, string> = {
  session_expired: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
  account_locked: "Tài khoản đã bị khoá. Vui lòng liên hệ Ban điều hành.",
  lesson_locked: "Hoàn thành chương trước để mở bài này.",
  members_only: "Khoá học này chỉ dành cho thành viên CLB.",
  handle_taken: "Handle này đã có người dùng. Thử một handle khác.",
  invalid_handle: "Handle cần 3–20 ký tự: chữ thường không dấu, số hoặc dấu gạch dưới.",
  invalid_display_name: "Họ và tên không hợp lệ. Vui lòng kiểm tra lại.",
  bio_too_long: "Giới thiệu tối đa 160 ký tự.",
  skills_too_many: "Tối đa 10 kỹ năng.",
  no_attempts_left: "Bạn đã hết lượt làm bài. Vui lòng liên hệ mentor.",
  cooldown: "Chưa đến giờ làm lại bài. Vui lòng thử lại sau.",
  attempt_closed: "Lượt làm bài này đã đóng. Vui lòng tải lại kết quả.",
};

/** Unrecognised server prose never leaks into the UI. */
export function apiErrorMessage(status: number, code: string): string {
  if (Object.hasOwn(MESSAGES, code)) return MESSAGES[code];
  if (status === 401) return "Vui lòng đăng nhập để tiếp tục.";
  if (status === 403) return "Bạn không đủ quyền thực hiện thao tác này.";
  if (status === 404) return "Không tìm thấy nội dung này.";
  if (status === 409) return "Dữ liệu đã thay đổi hoặc bị trùng. Kiểm tra lại rồi thử lại.";
  if (status === 400 || status === 422) return "Dữ liệu chưa hợp lệ. Vui lòng kiểm tra lại các ô nhập.";
  if (status === 429) return "Bạn thao tác quá nhanh. Vui lòng thử lại sau.";
  return "Máy chủ đang gặp sự cố. Vui lòng thử lại sau.";
}
