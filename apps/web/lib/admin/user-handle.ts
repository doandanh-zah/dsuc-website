import { ApiError } from "@/lib/api/errors";

export const HANDLE_HELPER = "3–20 ký tự chữ thường, số hoặc gạch dưới (_).";

export function validateAdminHandle(value: string): string | undefined {
  if (!value) return "Nhập handle cho thành viên.";
  if (!/^[a-z0-9_]{3,20}$/.test(value)) return `Handle gồm ${HANDLE_HELPER.toLowerCase()}`;
}

export function handleSaveError(error: unknown): { field?: string; form?: string } {
  if (error instanceof ApiError) {
    if (error.code === "handle_taken") return { field: "Handle này đã có người dùng." };
    if (error.code === "invalid_handle") return { field: `Handle gồm ${HANDLE_HELPER.toLowerCase()}` };
  }
  return { form: "Không lưu được handle. Vui lòng thử lại." };
}
