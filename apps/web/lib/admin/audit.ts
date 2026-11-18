// Audit log rows written by every admin write (tentative contract, docs/DECISIONS.md 2026-11-18).
// The read endpoint and the screen come with "Audit log"; the shape is fixed here so the mock can
// write rows from every admin action already.

import type { AdminPerson } from "./parse";

export type AuditTarget = { type: string; id: string; label: string };

/** One changed field: values as shown to people ("Member", "Technical"), null = empty. */
export type AuditChange = { field: string; before: string | null; after: string | null };

export type AuditEntry = {
  id: string;
  at: string;
  actor: AdminPerson;
  /** Dotted action key, e.g. "role_request.approve". */
  action: string;
  target: AuditTarget;
  note: string | null;
  changes: AuditChange[];
};

/** Actions written so far, with the label the Audit log screen shows. */
export const AUDIT_ACTIONS = {
  "role_request.approve": "Duyệt role",
  "role_request.reject": "Từ chối role",
  "user.update": "Sửa người dùng",
  "user.lock": "Khoá tài khoản",
  "user.unlock": "Mở khoá tài khoản",
  "department.create": "Thêm ban",
  "department.update": "Sửa ban",
  "department.delete": "Xoá ban",
  "course.create": "Tạo khoá học",
  "course.save_draft": "Lưu nháp khoá học",
  "course.publish": "Xuất bản khoá học",
  "course.unpublish": "Ẩn khoá học",
  "course.delete": "Xoá khoá học",
  "track.create": "Thêm track",
  "track.update": "Sửa track",
  "track.reorder": "Đổi thứ tự track",
  "track.delete": "Xoá track",
  "badge.create": "Tạo huy hiệu",
  "badge.update": "Sửa huy hiệu",
  "badge.delete": "Xoá huy hiệu",
} as const satisfies Record<string, string>;
