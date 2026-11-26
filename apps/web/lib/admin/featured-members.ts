import { ApiError } from "@/lib/api/errors";
import type { AdminUser } from "./users";

type FeaturedProfile = Pick<AdminUser, "status" | "role" | "handle" | "member_number">;

/** Mirrors the public directory eligibility; the server validates every write. */
export function featuredEligibilityReason(user: FeaturedProfile): string | undefined {
  if (user.status !== "active") return "Tài khoản cần đang hoạt động để xuất hiện trên trang chủ.";
  if (user.role !== "member" && user.role !== "mentor") return "Chỉ Member và Mentor được chọn vào nổi bật.";
  if (!user.handle || !/^[a-z0-9_]{3,20}$/.test(user.handle)) return "Người dùng cần có handle hợp lệ để xuất hiện trên trang chủ.";
  if (typeof user.member_number !== "number" || !Number.isInteger(user.member_number) || user.member_number < 0) return "Người dùng cần có số thành viên để xuất hiện trên trang chủ.";
}

export function featuredActionDisabledReason(user: AdminUser): string | undefined {
  if (user.featured === true) return;
  if (user.featured !== false) return "Chưa tải được trạng thái nổi bật. Hãy tải lại danh sách để thử lại.";
  return featuredEligibilityReason(user);
}

export function featuredSaveError(error: unknown): string {
  if (error instanceof ApiError && error.code === "featured_ineligible") {
    return "Người dùng không còn đủ điều kiện nổi bật. Cần role Member/Mentor, tài khoản đang hoạt động, handle hợp lệ và số thành viên.";
  }
  return error instanceof Error ? error.message : "Không thể lưu lựa chọn nổi bật. Vui lòng thử lại.";
}
