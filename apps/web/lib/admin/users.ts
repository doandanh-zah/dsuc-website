// Admin · "Người dùng & ban": TENTATIVE contract (docs/DECISIONS.md, 2026-11-18). Paths, types,
// runtime checks and form rules live here.
//
//   GET   /admin/users?cursor=&limit=  -> { items: AdminUser[], next_cursor }   (contracts/openapi.yaml)
//         Sent too, as optional extras Backend has not adopted yet: q (name, email, handle),
//         role=community|member|mentor, admin=true (member with president / vice_president /
//         corelead), status=locked, department=<key>. Until the server applies them the screen
//         also filters the loaded rows (matchUsers). A `total` in the answer is shown when present.
//   PATCH /admin/users/:id   body: AdminUserPatch (+ optional note) -> AdminUser
//   POST  /admin/users/:id/lock     body: { reason }  -> AdminUser (status "locked")
//   POST  /admin/users/:id/unlock   body: { note }    -> AdminUser (status "active")
//   PATCH featured only selects/removes a curated homepage member (Backend #220).
//         Adding requires an active Member/Mentor with a valid handle and member number;
//         removal remains allowed after eligibility is lost. A caller can curate themselves.
//
// Server rules (the frontend only mirrors them as UX):
// - 401 / 403 as every /admin/* endpoint;
// - position only with role "member" (400 `position_requires_member`); moving a member to another
//   role clears the position;
// - an admin cannot change their own role or position (403 `self_change`), so nobody locks
//   themselves out; the last admin cannot lose admin rights (409 `last_admin`);
// - position `media_lead` only for a member of the Media department; it makes them the Media lead
//   (see lib/admin/departments.ts for the two-way sync); `department` must be an existing key;
// - lock: refused for yourself (403 `self_lock`) and for the last admin (409 `last_admin`); a reason
//   is required. A locked user cannot sign in or call the API (every endpoint answers 403
//   `account_locked`) until unlocked. Locking does not change role, position or department;
// - every write adds one audit row (`user.update` with the changed fields, `user.lock`,
//   `user.unlock`) with the note or reason.

import { apiFetch, type ApiFetch } from "@/lib/api/client";
import { ApiError } from "@/lib/api/errors";
import type { Role } from "@/lib/api/types";
import { isAdmin } from "@/lib/auth/roles";
import { MEDIA_DEPARTMENT_KEY, type Department } from "./departments";
import { isRecord, parseList, parsePerson, role, text, timestamp, type AdminPerson } from "./parse";
import { isPosition, type Position } from "./positions";
import { MAX_NOTE_LENGTH } from "./role-requests";

export const USER_FILTERS = [
  { value: "all", label: "Tất cả" },
  { value: "community", label: "Community" },
  { value: "member", label: "Member" },
  { value: "mentor", label: "Mentor" },
  { value: "admin", label: "Admin" },
  { value: "locked", label: "Đã khoá" },
] as const;

export type UserFilter = (typeof USER_FILTERS)[number]["value"];

export const USER_SORTS = [
  { value: "created_desc", label: "Mới tạo" },
  { value: "last_seen_desc", label: "Online gần nhất" },
] as const;

export type UserSort = (typeof USER_SORTS)[number]["value"];

export const USERS_PAGE_SIZE = 20;

export type UserQuery = {
  q: string;
  filter: UserFilter;
  sort?: UserSort;
  cursor?: string | null;
  limit?: number;
  department?: string | null;
};

export const ADMIN_USER_PATHS = {
  list: ({ q, filter, sort, cursor, limit = USERS_PAGE_SIZE, department }: UserQuery) => {
    const params = new URLSearchParams();
    if (cursor) params.set("cursor", cursor);
    params.set("limit", String(limit));
    if (q.trim()) params.set("q", q.trim());
    if (filter === "community" || filter === "member" || filter === "mentor") params.set("role", filter);
    if (filter === "admin") params.set("admin", "true");
    if (filter === "locked") params.set("status", "locked");
    if (department) params.set("department", department);
    if (sort) params.set("sort", sort);
    return `/admin/users?${params}`;
  },
  user: (userId: string) => `/admin/users/${encodeURIComponent(userId)}`,
  resolveNft: "/admin/nft/resolve",
} as const;

export type UserStatus = "active" | "locked";

export type AdminUser = AdminPerson & {
  /** Null when pre-provisioned by an admin before the person's first Privy sign-in. */
  privy_did: string | null;
  role: Role;
  status: UserStatus;
  /** Why the account was locked (status "locked" only). */
  lock_reason: string | null;
  position: Position | null;
  department: string | null;
  member_number?: number | null;
  /** Missing selection metadata keeps the homepage action unavailable. */
  featured?: boolean;
  nft_avatar_url?: string | null;
  nft_mint?: string | null;
  created_at: string;
  /** ISO 8601 UTC timestamp of the user's most recent authenticated activity; null if never signed in. */
  last_seen_at: string | null;
};

export type AdminUserPage = { items: AdminUser[]; next_cursor: string | null; total: number | null };

export type AdminUserCreate = {
  email: string;
  display_name?: string | null;
  handle?: string | null;
  role?: Role;
  position?: Position | null;
  department?: string | null;
  member_number?: number | null;
  title?: string | null;
  bio?: string | null;
  note?: string | null;
};

export type UserPatch = {
  handle?: string;
  role?: Role;
  position?: Position | null;
  department?: string | null;
  featured?: boolean;
  avatar_url?: string | null;
  nft_avatar_url?: string | null;
  nft_mint?: string | null;
  /** Saved in the audit log. */
  note?: string | null;
};

export type ResolvedNft = {
  mint: string;
  name: string | null;
  image_url: string;
  collection: string | null;
};

/* ---------- runtime checks ---------- */

export function parseAdminUser(v: unknown): AdminUser | null {
  const person = parsePerson(v);
  if (!person || !isRecord(v)) return null;
  const r = role(v.role);
  const created = timestamp(v.created_at);
  if (!r || !created) return null;
  const locked = v.status === "locked";
  return {
    ...person,
    privy_did: text(v.privy_did),
    role: r,
    status: locked ? "locked" : "active",
    lock_reason: locked ? text(v.lock_reason) : null,
    position: r === "member" && isPosition(v.position) ? v.position : null,
    department: text(v.department),
    member_number: v.member_number === null ? null : typeof v.member_number === "number" && Number.isInteger(v.member_number) && v.member_number >= 0 ? v.member_number : undefined,
    featured: v.featured === true ? true : v.featured === false && (v.status === "active" || v.status === "locked") ? false : undefined,
    nft_avatar_url: text(v.nft_avatar_url),
    nft_mint: text(v.nft_mint),
    created_at: created,
    last_seen_at: timestamp(v.last_seen_at),
  };
}

export function parseAdminUserPage(v: unknown): AdminUserPage {
  if (!isRecord(v)) return { items: [], next_cursor: null, total: null };
  const items = parseList(v.items, parseAdminUser);
  const total = typeof v.total === "number" && Number.isFinite(v.total) ? Math.max(items.length, Math.floor(v.total)) : null;
  return { items, next_cursor: text(v.next_cursor), total };
}

/* ---------- client ---------- */

/** Mutation confirmation cannot rely on defaults used for older list responses. */
function parseUserMutation(value: unknown, expected: Readonly<Record<string, unknown>>): AdminUser {
  const row = parseAdminUser(value);
  if (!row || !isRecord(value) || !Object.entries(expected).every(([field, requested]) => Object.hasOwn(value, field) && value[field] === requested)
    || (value.status !== "active" && value.status !== "locked")) {
    throw new ApiError(502, "invalid_response", "Phản hồi từ máy chủ không hợp lệ. Tải lại danh sách để kiểm tra.");
  }
  return row;
}

export function adminUsersApi(fetcher: ApiFetch) {
  return {
    list: async (query: UserQuery) => parseAdminUserPage(await fetcher(ADMIN_USER_PATHS.list(query))),
    create: async (input: AdminUserCreate) => {
      const row = parseAdminUser(await fetcher("/admin/users", { method: "POST", body: JSON.stringify(input) }));
      if (!row) throw new Error("Phản hồi từ máy chủ không hợp lệ.");
      return row;
    },
    update: async (userId: string, patch: UserPatch) => {
      const value = await fetcher(ADMIN_USER_PATHS.user(userId), { method: "PATCH", body: JSON.stringify(patch) });
      return parseUserMutation(value, Object.fromEntries(Object.entries(patch).filter(([field, requested]) => field !== "note" && requested !== undefined)));
    },
    lock: async (userId: string, reason: string) => {
      return parseUserMutation(await fetcher(`${ADMIN_USER_PATHS.user(userId)}/lock`, { method: "POST", body: JSON.stringify({ reason }) }), { status: "locked" });
    },
    unlock: async (userId: string, note: string | null) => {
      return parseUserMutation(await fetcher(`${ADMIN_USER_PATHS.user(userId)}/unlock`, { method: "POST", body: JSON.stringify({ note }) }), { status: "active" });
    },
    resolveNft: async (input: string): Promise<ResolvedNft> => {
      const raw = await fetcher(ADMIN_USER_PATHS.resolveNft, {
        method: "POST",
        body: JSON.stringify({ input: input.trim() }),
      });
      const parsed = parseResolvedNft(raw);
      if (!parsed) throw new ApiError(502, "invalid_response", "Phản hồi NFT từ máy chủ không hợp lệ.");
      return parsed;
    },
  };
}

export function parseResolvedNft(v: unknown): ResolvedNft | null {
  if (!isRecord(v)) return null;
  const mint = text(v.mint);
  const image_url = text(v.image_url);
  if (!mint || !image_url) return null;
  return {
    mint,
    name: text(v.name),
    image_url,
    collection: text(v.collection),
  };
}

export function resolveAdminNft(input: string, fetcher: ApiFetch = apiFetch): Promise<ResolvedNft> {
  return adminUsersApi(fetcher).resolveNft(input);
}

export function createAdminUser(input: AdminUserCreate, fetcher: ApiFetch = apiFetch): Promise<AdminUser> {
  return adminUsersApi(fetcher).create(input);
}

export function mapNftResolveError(error: unknown, locale: "vi" | "en" = "vi"): string {
  const isEn = locale === "en";
  if (error instanceof ApiError) {
    if (error.code === "rate_limited" || error.status === 429) {
      return isEn
        ? "Too many requests. Please wait a moment and try again."
        : "Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.";
    }
    switch (error.code) {
      case "invalid_nft_input":
        return isEn
          ? "Could not extract a valid Solana mint address. Enter a base58 mint address or a Solscan / Tensor / Magic Eden / Solana Explorer link."
          : "Không tách được địa chỉ mint Solana hợp lệ. Hãy nhập địa chỉ mint base58 hoặc link Solscan / Tensor / Magic Eden / Solana Explorer.";
      case "nft_not_found":
        return isEn
          ? "Could not find onchain metadata for this NFT on Solana."
          : "Không tìm thấy metadata onchain cho NFT này trên Solana.";
      case "nft_metadata_unavailable":
        return isEn
          ? "Could not load NFT metadata or image (RPC/source error or invalid image). Try again or upload an image manually."
          : "Không tải được metadata hoặc ảnh NFT (RPC/nguồn ảnh lỗi hoặc ảnh không hợp lệ). Hãy thử lại hoặc tải ảnh lên thủ công.";
      default:
        return error.message || (isEn ? "Could not fetch NFT image onchain." : "Không lấy được ảnh NFT onchain.");
    }
  }
  return error instanceof Error && error.message
    ? error.message
    : isEn
      ? "Could not fetch NFT image onchain."
      : "Không lấy được ảnh NFT onchain.";
}

export function validateHttpsImageUrl(raw: string, locale: "vi" | "en" = "vi"): string | undefined {
  const value = raw.trim();
  if (!value) return undefined;
  const isEn = locale === "en";
  if (value.length > 2048) return isEn ? "Image URL must be at most 2048 characters." : "URL ảnh tối đa 2048 ký tự.";
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return isEn ? "Invalid URL. Only HTTPS URLs are accepted." : "URL không hợp lệ. Chỉ nhận đường dẫn HTTPS.";
  }
  if (parsed.protocol !== "https:") return isEn ? "Only https:// URLs are accepted." : "Chỉ nhận đường dẫn bắt đầu bằng https://.";
  if (parsed.username || parsed.password) return isEn ? "URL must not contain credentials." : "URL không được chứa thông tin đăng nhập.";
  if (/\.svg(?:$|[?#])/i.test(parsed.pathname)) return isEn ? "SVG images are not supported." : "Không hỗ trợ ảnh định dạng SVG.";
  return undefined;
}

export type AvatarFormState = {
  avatar_url: string | null;
  nft_avatar_url: string | null;
  nft_mint: string | null;
  note: string;
};

/** Only includes changed avatar/NFT fields; clears nft_mint when nft_avatar_url is cleared. */
export function avatarFormPatch(user: AdminUser, form: AvatarFormState): UserPatch {
  const patch: UserPatch = {};
  const nextAvatar = form.avatar_url?.trim() || null;
  const nextNftUrl = form.nft_avatar_url?.trim() || null;
  const nextNftMint = nextNftUrl ? (form.nft_mint?.trim() || null) : null;

  const prevAvatar = user.avatar_url ?? null;
  const prevNftUrl = user.nft_avatar_url ?? null;
  const prevNftMint = user.nft_mint ?? null;

  if (nextAvatar !== prevAvatar) patch.avatar_url = nextAvatar;
  if (nextNftUrl !== prevNftUrl) patch.nft_avatar_url = nextNftUrl;
  if (nextNftMint !== prevNftMint) patch.nft_mint = nextNftMint;

  if (Object.keys(patch).length > 0 && form.note.trim()) {
    patch.note = form.note.trim();
  }
  return patch;
}

export function shortMint(mint: string): string {
  return mint.length > 12 ? `${mint.slice(0, 4)}…${mint.slice(-4)}` : mint;
}

export function validateLockReason(reason: string): string | undefined {
  const r = reason.trim();
  if (!r) return "Nhập lý do khoá (lưu vào audit log).";
  return [...r].length > MAX_NOTE_LENGTH ? `Lý do tối đa ${MAX_NOTE_LENGTH} ký tự.` : undefined;
}

/* ---------- helpers ---------- */

const ROLE_RANK: Record<Role, number> = { community: 0, mentor: 1, member: 2 };

/** "1–6 trên 48", or "1–6" when the server sends no total. */
export function rangeText(offset: number, shown: number, total: number | null): string {
  if (shown === 0) return total === null ? "0" : `0 trên ${total}`;
  return `${offset + 1}–${offset + shown}${total === null ? "" : ` trên ${total}`}`;
}

function plain(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();
}

/** The same filters, on rows already loaded (the server may not apply them yet). */
export function matchUsers(rows: readonly AdminUser[], query: Pick<UserQuery, "q" | "filter" | "department">): AdminUser[] {
  const needle = plain(query.q.trim());
  return rows.filter((u) => {
    if (query.filter === "community" || query.filter === "member" || query.filter === "mentor") {
      if (u.role !== query.filter) return false;
    }
    if (query.filter === "admin" && !isAdmin(u)) return false;
    if (query.filter === "locked" && u.status !== "locked") return false;
    if (query.department && u.department !== query.department) return false;
    if (!needle) return true;
    return [u.display_name, u.handle, u.email].some((v) => v && plain(v).includes(needle));
  });
}

export const MEDIA_LEAD_RULE = "Media lead là trưởng ban Media: người này cần thuộc ban Media.";

export function joinedText(iso: string): string {
  const d = new Date(iso);
  const parts = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Ho_Chi_Minh" }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("day")}.${get("month")}.${get("year")}`;
}

/* ---------- role / position form ---------- */

export type RoleForm = { role: Role; position: string; note: string };

export function initialRoleForm(user: AdminUser): RoleForm {
  return { role: user.role, position: user.position ?? "", note: "" };
}

export type RoleFormErrors = Partial<Record<keyof RoleForm, string>>;

/** `department` is the user's department: `media_lead` belongs to the Media lead only. */
export function validateRoleForm(form: RoleForm, department: string | null = null): RoleFormErrors {
  const errors: RoleFormErrors = {};
  if (form.position && !isPosition(form.position)) errors.position = "Chọn một position trong danh sách.";
  else if (form.position && form.role !== "member") errors.position = "Chỉ member mới có position.";
  else if (form.position === "media_lead" && department !== MEDIA_DEPARTMENT_KEY) errors.position = MEDIA_LEAD_RULE;
  if ([...form.note.trim()].length > MAX_NOTE_LENGTH) errors.note = `Ghi chú tối đa ${MAX_NOTE_LENGTH} ký tự.`;
  return errors;
}

/** Only the fields that changed; position is cleared when the role is no longer member. */
export function roleFormPatch(user: AdminUser, form: RoleForm): UserPatch {
  const patch: UserPatch = {};
  const position = form.role === "member" && isPosition(form.position) ? form.position : null;
  if (form.role !== user.role) patch.role = form.role;
  if (position !== user.position) patch.position = position;
  if (Object.keys(patch).length > 0) patch.note = form.note.trim() || null;
  return patch;
}

/** What makes a change risky enough to confirm, in words; empty when it is not. */
export function riskyChanges(user: AdminUser, patch: UserPatch): string[] {
  const reasons: string[] = [];
  const nextRole = patch.role ?? user.role;
  const nextPosition = "position" in patch ? (patch.position ?? null) : user.position;
  if (ROLE_RANK[nextRole] < ROLE_RANK[user.role]) reasons.push("hạ role");
  const wasAdmin = isAdmin(user);
  const willBeAdmin = isAdmin({ role: nextRole, position: nextPosition });
  if (wasAdmin && !willBeAdmin) reasons.push("gỡ quyền admin");
  if (!wasAdmin && willBeAdmin) reasons.push("cấp quyền admin");
  return reasons;
}

/** True when the patch would take admin rights away from `meId` (frontend refuses it; server too). */
export function removesOwnAdmin(user: AdminUser, meId: string | null | undefined, patch: UserPatch): boolean {
  if (!meId || user.id !== meId) return false;
  const nextRole = patch.role ?? user.role;
  const nextPosition = "position" in patch ? (patch.position ?? null) : user.position;
  return isAdmin(user) && !isAdmin({ role: nextRole, position: nextPosition });
}

/* ---------- department form ---------- */

export type DepartmentForm = { department: string; note: string };

export function validateDepartmentForm(form: DepartmentForm, departments: readonly Department[]): Partial<Record<keyof DepartmentForm, string>> {
  const errors: Partial<Record<keyof DepartmentForm, string>> = {};
  if (form.department && !departments.some((d) => d.key === form.department)) errors.department = "Chọn một ban trong danh sách.";
  if ([...form.note.trim()].length > MAX_NOTE_LENGTH) errors.note = `Ghi chú tối đa ${MAX_NOTE_LENGTH} ký tự.`;
  return errors;
}

export function departmentPatch(user: AdminUser, form: DepartmentForm): UserPatch {
  const department = form.department || null;
  return department === user.department ? {} : { department, note: form.note.trim() || null };
}

/* ---------- create pre-provisioned user form ---------- */

export type CreateUserForm = {
  email: string;
  display_name: string;
  handle: string;
  role: Role;
  position: string;
  department: string;
  member_number: string;
  title: string;
  bio: string;
  note: string;
};

export type CreateUserFormErrors = Partial<Record<keyof CreateUserForm, string>>;

export const INITIAL_CREATE_USER_FORM: CreateUserForm = {
  email: "",
  display_name: "",
  handle: "",
  role: "member",
  position: "",
  department: "",
  member_number: "",
  title: "",
  bio: "",
  note: "",
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HANDLE_RE = /^[a-z0-9_]{3,20}$/;
const POSITIVE_INT_RE = /^[1-9]\d*$/;

export function validateCreateUserForm(form: CreateUserForm, departments: readonly Department[] = []): CreateUserFormErrors {
  const errors: CreateUserFormErrors = {};
  const email = form.email.trim();
  if (!email) errors.email = "Nhập email của thành viên.";
  else if (email.length > 254 || !EMAIL_RE.test(email)) errors.email = "Email không hợp lệ.";

  if ([...form.display_name.trim()].length > 60) errors.display_name = "Tên hiển thị tối đa 60 ký tự.";

  const handle = form.handle.trim();
  if (handle && !HANDLE_RE.test(handle)) errors.handle = "Handle gồm 3–20 ký tự chữ thường, số hoặc gạch dưới (_).";

  if (form.department && departments.length > 0 && !departments.some((d) => d.key === form.department)) {
    errors.department = "Chọn một ban trong danh sách.";
  }

  if (form.position && !isPosition(form.position)) errors.position = "Chọn một position trong danh sách.";
  else if (form.position && form.role !== "member") errors.position = "Chỉ member mới có position.";
  else if (form.position === "media_lead" && form.department !== MEDIA_DEPARTMENT_KEY) errors.position = MEDIA_LEAD_RULE;

  const memberNum = form.member_number.trim();
  if (memberNum && !POSITIVE_INT_RE.test(memberNum)) errors.member_number = "Số thành viên phải là số nguyên dương (≥ 1).";

  if ([...form.title.trim()].length > 80) errors.title = "Chức danh tối đa 80 ký tự.";
  if ([...form.bio.trim()].length > 160) errors.bio = "Giới thiệu tối đa 160 ký tự.";
  if ([...form.note.trim()].length > MAX_NOTE_LENGTH) errors.note = `Ghi chú tối đa ${MAX_NOTE_LENGTH} ký tự.`;
  return errors;
}

export function createUserPayload(form: CreateUserForm): AdminUserCreate {
  const payload: AdminUserCreate = {
    email: form.email.trim().toLowerCase(),
    role: form.role,
  };
  const displayName = form.display_name.trim();
  if (displayName) payload.display_name = displayName;
  const handle = form.handle.trim();
  if (handle) payload.handle = handle;
  if (form.role === "member" && isPosition(form.position)) payload.position = form.position;
  if (form.department) payload.department = form.department;
  const memberNum = form.member_number.trim();
  if (memberNum && POSITIVE_INT_RE.test(memberNum)) payload.member_number = Number(memberNum);
  const title = form.title.trim();
  if (title) payload.title = title;
  const bio = form.bio.trim();
  if (bio) payload.bio = bio;
  const note = form.note.trim();
  if (note) payload.note = note;
  return payload;
}

/** Maps POST /admin/users API error codes to inline field errors where possible. */
export function mapCreateUserError(error: unknown): { fieldErrors: CreateUserFormErrors; formError: string | null } {
  if (error instanceof ApiError) {
    switch (error.code) {
      case "email_taken":
        return { fieldErrors: { email: "Email này đã tồn tại trong hệ thống." }, formError: null };
      case "handle_taken":
        return { fieldErrors: { handle: "Handle này đã có người dùng." }, formError: null };
      case "member_number_taken":
        return { fieldErrors: { member_number: "Số thành viên này đã được gán cho người khác." }, formError: null };
      case "position_requires_member":
        return { fieldErrors: { position: "Chỉ member mới có position." }, formError: null };
      case "media_lead_requires_media":
        return { fieldErrors: { position: MEDIA_LEAD_RULE }, formError: null };
      case "invalid_department":
        return { fieldErrors: { department: "Ban không hợp lệ." }, formError: null };
      case "invalid_email":
        return { fieldErrors: { email: "Email không hợp lệ." }, formError: null };
      case "invalid_handle":
        return { fieldErrors: { handle: "Handle gồm 3–20 ký tự chữ thường, số hoặc gạch dưới (_)." }, formError: null };
      case "invalid_member_number":
        return { fieldErrors: { member_number: "Số thành viên phải là số nguyên dương (≥ 1)." }, formError: null };
      default:
        return { fieldErrors: {}, formError: error.message || "Không tạo được thành viên." };
    }
  }
  const detail = error instanceof Error && error.message ? error.message : "lỗi không xác định";
  return { fieldErrors: {}, formError: `Không tạo được: ${detail}` };
}
