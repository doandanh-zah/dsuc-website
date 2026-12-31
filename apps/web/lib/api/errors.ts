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
  members_only: "Khoá học này chỉ dành cho Member và Mentor DSUC.",
  handle_taken: "Handle này đã có người dùng. Thử một handle khác.",
  invalid_handle: "Handle cần 3–20 ký tự: chữ thường không dấu, số hoặc dấu gạch dưới.",
  invalid_display_name: "Họ và tên không hợp lệ. Vui lòng kiểm tra lại.",
  bio_too_long: "Giới thiệu tối đa 160 ký tự.",
  skills_too_many: "Tối đa 10 kỹ năng.",
  no_attempts_left: "Bạn đã hết lượt làm bài. Vui lòng liên hệ mentor.",
  cooldown: "Chưa đến giờ làm lại bài. Vui lòng thử lại sau.",
  attempt_closed: "Lượt làm bài này đã đóng. Vui lòng tải lại kết quả.",
  llm_not_configured: "Máy chủ chưa cấu hình khóa API cho Social LLM (SOCIAL_LLM_API_KEY). Liên hệ Ban kỹ thuật để thiết lập.",
  agent_paused: "Agent Social đang tạm dừng. Vui lòng bật lại agent trước khi sử dụng tính năng AI.",
  llm_upstream_error: "Dịch vụ LLM đang gặp sự cố hoặc phản hồi không hợp lệ. Vui lòng thử lại sau ít phút.",
  oauth_not_configured: "Máy chủ chưa cấu hình OAuth cho kênh này. Bạn vẫn có thể dùng chế độ kết nối nhanh hoặc liên hệ Ban kỹ thuật.",
  invalid_oauth_state: "Phiên xác thực OAuth không hợp lệ hoặc không khớp tài khoản. Vui lòng bắt đầu kết nối lại.",
  oauth_state_expired: "Phiên xác thực OAuth đã hết hạn. Vui lòng bắt đầu kết nối lại từ trang Kết nối kênh.",
  oauth_exchange_failed: "Không thể đổi mã xác thực OAuth với nền tảng. Vui lòng thử kết nối lại.",
  encryption_key_missing: "Máy chủ chưa cấu hình khóa mã hóa token OAuth (SOCIAL_TOKEN_ENCRYPTION_KEY). Liên hệ Ban kỹ thuật.",
  encryption_key_invalid: "Khóa mã hóa token OAuth trên máy chủ chưa đúng định dạng. Liên hệ Ban kỹ thuật.",
  credentials_corrupt: "Không thể giải mã thông tin kết nối của kênh. Vui lòng kết nối lại bằng OAuth.",
  invalid_limit: "Giới hạn số bài mỗi lượt đăng phải là số nguyên từ 1 đến 25.",
  approver_only: "Chỉ Chủ nhiệm, Phó Chủ nhiệm hoặc Trưởng ban Media mới có quyền thực hiện thao tác này.",
  post_locked: "Bài đã đăng, đang đăng hoặc đang lỗi không thể chỉnh sửa hoặc đổi lịch.",
  past_time: "Không thể đặt lịch đăng vào thời điểm trong quá khứ.",
  outside_window: "Thời điểm đã chọn nằm ngoài khung giờ đăng của agent.",
  note_required: "Vui lòng nhập ghi chú khi yêu cầu sửa.",
  reason_required: "Vui lòng nhập lý do tạm dừng khẩn cấp.",
  invalid_date_range: "Ngày kết thúc phải sau hoặc trùng ngày bắt đầu.",
  invalid_window: "Giờ kết thúc phải sau giờ bắt đầu.",
  plan_not_found: "Kế hoạch đã chọn không tồn tại.",
  media_not_found: "Một số tệp media đã chọn không tồn tại.",
  files_required: "Vui lòng chọn ít nhất một tệp ảnh hoặc video.",
  plan_required: "Vui lòng chọn kế hoạch hợp lệ.",
  post_not_found: "Bài đăng đã chọn không tồn tại.",
  record_in_use: "Video đang được sử dụng trong bài học. Hãy gỡ liên kết khỏi bài học trước khi xoá.",
  write_conflict: "Phụ đề vừa được chỉnh sửa ở nơi khác. Tải lại phiên bản mới nhất trước khi lưu.",
  base_updated_at_required: "Thiếu mốc cập nhật (base_updated_at). Vui lòng tải lại trang.",
  invalid_lang: "Mã ngôn ngữ không hợp lệ (ví dụ: vi, en, ja, zh-Hans).",
  invalid_cues: "Dữ liệu phụ đề không hợp lệ. Vui lòng kiểm tra mốc thời gian và nội dung cue.",
  invalid_shift: "Không thể dịch mốc thời gian vì sẽ tạo ra thời điểm âm (< 00:00).",
  reference_track_not_found: "Không tìm thấy track ngôn ngữ tham chiếu để căn mốc thời gian.",
  email_not_configured: "Chưa cấu hình Resend trên server.",
  admin_email_missing: "Tài khoản Admin hiện tại chưa có email để nhận mail thử.",
  no_recipients: "Không có người nhận hợp lệ trong nhóm đã chọn.",
  rate_limited: "Bạn vừa gửi email, vui lòng đợi một lát trước khi gửi lại.",
  email_delivery_failed: "Không thể gửi email qua Resend. Vui lòng thử lại sau.",
  invalid_scheduled_at: "Thời gian hẹn lịch phải sau hiện tại ít nhất 1 phút và không quá 90 ngày.",
  broadcast_not_scheduled: "Email này không còn ở trạng thái hẹn lịch nên không thể chỉnh sửa hoặc huỷ.",
  no_votes_available: "Chưa có ai chọn khung giờ rảnh nên chưa thể chốt lịch.",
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
