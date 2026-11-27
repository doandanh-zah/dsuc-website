import { ApiError } from "@/lib/api/errors";
import type { Role } from "@/lib/api/types";
import { featuredEligibilityReason } from "./featured-members";
import { ledDepartment, MEDIA_DEPARTMENT_KEY, type Department } from "./departments";
import { personName } from "./parse";
import { isPosition, type Position } from "./positions";
import { MAX_NOTE_LENGTH } from "./role-requests";
import { validateAdminHandle } from "./user-handle";
import { riskyChanges, USERS_PAGE_SIZE, validateLockReason, type AdminUser, type UserPatch } from "./users";

export type BulkUserAction =
  | { kind: "role"; role?: Role; position?: Position | null; note?: string }
  | { kind: "department"; department: string | null; note?: string }
  | { kind: "featured"; featured: boolean }
  | { kind: "handle"; handles: Readonly<Record<string, string | undefined>> }
  | { kind: "lock"; reason: string }
  | { kind: "unlock"; note?: string };

export type BulkUserOperation =
  | { kind: "update"; patch: UserPatch }
  | { kind: "lock"; reason: string }
  | { kind: "unlock"; note: string | null };

export type BulkPlanItem = {
  user: AdminUser;
  state: "ready" | "skipped" | "invalid";
  message?: string;
  warnings: string[];
  operation?: BulkUserOperation;
};

export type BulkUserPlan = {
  kind: BulkUserAction["kind"];
  items: BulkPlanItem[];
  errors: string[];
};

const ROLES: readonly Role[] = ["community", "member", "mentor"];

/** Preview only: every write is still checked by the server. */
export function buildBulkUserPlan(
  users: readonly AdminUser[],
  action: BulkUserAction,
  context: { meId: string | null; departments: readonly Department[] },
): BulkUserPlan {
  const errors: string[] = [];
  if (!users.length) errors.push("Chọn ít nhất một người dùng.");
  if (users.length > USERS_PAGE_SIZE) errors.push(`Chỉ chọn tối đa ${USERS_PAGE_SIZE} người trên trang đang xem.`);
  if (new Set(users.map((user) => user.id)).size !== users.length) errors.push("Danh sách lựa chọn có người dùng bị trùng. Hãy chọn lại.");
  if ("note" in action && [...(action.note?.trim() ?? "")].length > MAX_NOTE_LENGTH) errors.push(`Ghi chú tối đa ${MAX_NOTE_LENGTH} ký tự.`);
  if (action.kind === "lock") {
    const reasonError = validateLockReason(action.reason);
    if (reasonError) errors.push(reasonError);
  }
  if (action.kind === "role") {
    if (action.role === undefined && action.position === undefined) errors.push("Chọn role hoặc position cần thay đổi.");
    if (action.role !== undefined && !ROLES.includes(action.role)) errors.push("Chọn một role trong danh sách.");
    if (action.position !== undefined && action.position !== null && !isPosition(action.position)) errors.push("Chọn một position trong danh sách.");
    if (action.role && action.role !== "member" && action.position) errors.push("Chỉ Member mới có position.");
  }
  if (action.kind === "department" && action.department !== null && !context.departments.some((department) => department.key === action.department)) {
    errors.push("Chọn một ban trong danh sách.");
  }

  const note = "note" in action ? action.note?.trim() || null : null;
  const handleValues = action.kind === "handle"
    ? users.map((user) => ({ id: user.id, handle: (action.handles[user.id] ?? "").trim().toLowerCase() }))
    : [];
  const items = users.map((source): BulkPlanItem => {
    const user = { ...source };
    const base = { user, warnings: [] as string[] };
    const skipped = (message: string): BulkPlanItem => ({ ...base, state: "skipped", message });
    const invalid = (message: string): BulkPlanItem => ({ ...base, state: "invalid", message });
    const ready = (operation: BulkUserOperation, warnings: string[] = []): BulkPlanItem => ({ ...base, state: "ready", operation, warnings });

    if (action.kind === "role") {
      const nextRole = action.role ?? user.role;
      const nextPosition = nextRole !== "member" ? null : action.position === undefined ? user.position : action.position;
      if (action.position && nextRole !== "member") return skipped("Chỉ Member mới có position. Hãy đổi role trước.");
      const patch: UserPatch = {};
      if (nextRole !== user.role) patch.role = nextRole;
      if (nextPosition !== user.position) patch.position = nextPosition;
      if (!Object.keys(patch).length) return skipped("Role và position đã đúng lựa chọn.");
      if (user.id === context.meId) return skipped("Bạn không thể tự đổi role hoặc position của mình.");
      if (nextPosition && nextRole !== "member") return invalid("Chỉ Member mới có position.");
      if (nextPosition === "media_lead" && user.department !== MEDIA_DEPARTMENT_KEY) return invalid("Media lead phải là Member thuộc ban Media.");
      patch.note = note;
      return ready({ kind: "update", patch }, riskyChanges(user, patch));
    }
    if (action.kind === "department") {
      if (user.department === action.department) return skipped("Người dùng đã ở ban này.");
      const lead = ledDepartment(context.departments, user.id);
      const warnings = lead ? [`Sẽ gỡ vai trò trưởng ban ${lead.name}${lead.key === MEDIA_DEPARTMENT_KEY ? " và position Media lead" : ""}.`] : [];
      return ready({ kind: "update", patch: { department: action.department, note } }, warnings);
    }
    if (action.kind === "featured") {
      if (user.featured === action.featured) return skipped(action.featured ? "Người dùng đã nằm trong nổi bật." : "Người dùng chưa được chọn nổi bật.");
      if (user.featured === undefined) return skipped("Chưa rõ trạng thái nổi bật. Hãy tải lại danh sách.");
      if (action.featured) {
        const reason = featuredEligibilityReason(user);
        if (reason) return skipped(reason);
      }
      return ready({ kind: "update", patch: { featured: action.featured } });
    }
    if (action.kind === "handle") {
      const handle = handleValues.find((value) => value.id === user.id)?.handle ?? "";
      const handleError = validateAdminHandle(handle);
      if (handleError) return invalid(handleError);
      if (handleValues.some((value) => value.id !== user.id && value.handle === handle)) return invalid("Handle bị trùng trong danh sách đang chọn.");
      if (users.some((other) => other.id !== user.id && other.handle === handle)) return invalid("Handle đang thuộc người khác trong danh sách. Không thể đổi chéo trong cùng lượt.");
      if (handle === user.handle) return skipped("Handle chưa thay đổi.");
      return ready({ kind: "update", patch: { handle } });
    }
    if (action.kind === "lock") {
      if (user.id === context.meId) return skipped("Bạn không thể tự khoá tài khoản của mình.");
      if (user.status === "locked") return skipped("Tài khoản đã bị khoá.");
      return ready({ kind: "lock", reason: action.reason.trim() }, ["Người dùng sẽ không truy cập được các trang yêu cầu đăng nhập."]);
    }
    if (user.status === "active") return skipped("Tài khoản đang hoạt động.");
    return ready({ kind: "unlock", note });
  });

  if (action.kind === "role" && action.position === "media_lead") {
    const targets = items.filter((item) => item.state === "ready" || (item.state === "skipped" && item.user.position === "media_lead"));
    if (targets.length > 1) errors.push("Ban Media chỉ có một Media lead. Chọn đúng một người đủ điều kiện cho position này.");
  }
  return { kind: action.kind, items, errors };
}

export function canRunBulkUserPlan(plan: BulkUserPlan): boolean {
  return plan.errors.length === 0 && !plan.items.some((item) => item.state === "invalid") && plan.items.some((item) => item.state === "ready");
}

export type BulkUserResultItem = BulkPlanItem & {
  status: "queued" | "running" | "success" | "error" | "skipped" | "unconfirmed";
  result?: AdminUser;
  error?: string;
};

export type BulkUserResult = {
  plan: BulkUserPlan;
  sessionKey: string;
  items: BulkUserResultItem[];
  stopped: boolean;
  stopReason?: string;
};

type BulkTransport = {
  update: (id: string, patch: UserPatch) => Promise<AdminUser>;
  lock: (id: string, reason: string) => Promise<AdminUser>;
  unlock: (id: string, note: string | null) => Promise<AdminUser>;
};

export type BulkExecutionOptions = {
  /** Use the authenticated account/session identity, never a token or an email. */
  sessionKey: string;
  getSessionKey: () => string | null;
  onChange?: (result: BulkUserResult) => void;
};

const runningPlans = new WeakSet<BulkUserPlan>();
const LOCAL_FORBIDDEN_CODES = new Set(["self_change", "self_lock"]);
const SESSION_CHANGED = "Phiên đăng nhập đã thay đổi. Tải lại danh sách trước khi tiếp tục.";

function mustStop(error: unknown): boolean {
  return error instanceof ApiError && (
    error.status === 401 || error.status === 429 || error.code === "session_changed" || error.code === "account_locked"
    || (error.status === 403 && !LOCAL_FORBIDDEN_CODES.has(error.code))
  );
}

function confirmed(operation: BulkUserOperation, user: AdminUser, id: string): boolean {
  if (user.id !== id) return false;
  if (operation.kind === "lock") return user.status === "locked";
  if (operation.kind === "unlock") return user.status === "active";
  const patch = operation.patch;
  return (patch.role === undefined || user.role === patch.role)
    && (patch.position === undefined || user.position === patch.position)
    && (patch.department === undefined || user.department === patch.department)
    && (patch.featured === undefined || user.featured === patch.featured)
    && (patch.handle === undefined || user.handle === patch.handle);
}

/** Runs sequentially: homepage ordering and department-lead side effects remain predictable. */
export function executeBulkUserPlan(plan: BulkUserPlan, transport: BulkTransport, options: BulkExecutionOptions): Promise<BulkUserResult> {
  if (!canRunBulkUserPlan(plan)) return Promise.reject(new Error("Kiểm tra lại danh sách và các ô nhập trước khi áp dụng."));
  return runBulkUsers({ plan, sessionKey: options.sessionKey, items: plan.items.map((item) => ({ ...item, status: item.state === "ready" ? "queued" : "skipped" })), stopped: false }, transport, options);
}

/** Never repeats confirmed successes or rows whose response could not be confirmed. */
export function retryBulkUserResult(previous: BulkUserResult, transport: BulkTransport, options: BulkExecutionOptions): Promise<BulkUserResult> {
  if (previous.sessionKey !== options.sessionKey) return Promise.reject(new Error(SESSION_CHANGED));
  const next: BulkUserResult = {
    ...previous,
    stopped: false,
    stopReason: undefined,
    items: previous.items.map((item) => item.status === "error" || item.status === "queued"
      ? { ...item, status: "queued", error: undefined } : { ...item }),
  };
  return runBulkUsers(next, transport, options);
}

async function runBulkUsers(initial: BulkUserResult, transport: BulkTransport, options: BulkExecutionOptions): Promise<BulkUserResult> {
  if (runningPlans.has(initial.plan)) throw new Error("Lượt cập nhật này đang được thực hiện.");
  runningPlans.add(initial.plan);
  let result = initial;
  const emit = () => options.onChange?.({ ...result, items: result.items.map((item) => ({ ...item })) });
  const setItem = (index: number, patch: Partial<BulkUserResultItem>) => {
    result = { ...result, items: result.items.map((item, at) => at === index ? { ...item, ...patch } : item) };
  };
  const stop = (message: string) => { result = { ...result, stopped: true, stopReason: message }; };
  const sameSession = () => Boolean(options.sessionKey) && options.getSessionKey() === options.sessionKey;
  try {
    emit();
    for (let index = 0; index < result.items.length; index += 1) {
      const item = result.items[index];
      if (item.status !== "queued" || !item.operation) continue;
      if (!sameSession()) { stop(SESSION_CHANGED); break; }
      setItem(index, { status: "running", error: undefined });
      emit();
      try {
        const operation = item.operation;
        const updated = operation.kind === "update" ? await transport.update(item.user.id, { ...operation.patch })
          : operation.kind === "lock" ? await transport.lock(item.user.id, operation.reason)
            : await transport.unlock(item.user.id, operation.note);
        if (!sameSession()) {
          setItem(index, { status: "unconfirmed", error: SESSION_CHANGED });
          stop(SESSION_CHANGED);
        } else if (!confirmed(operation, updated, item.user.id)) {
          setItem(index, { status: "unconfirmed", error: `Không xác nhận được thay đổi của ${personName(item.user)}. Tải lại danh sách để kiểm tra.` });
        } else {
          setItem(index, { status: "success", result: updated });
        }
      } catch (error) {
        const message = !sameSession() ? SESSION_CHANGED : error instanceof Error ? error.message : "Không lưu được thay đổi. Hãy thử lại.";
        const unconfirmed = !sameSession() || !(error instanceof ApiError) || error.status >= 500
          || ["timeout", "network_error", "invalid_json", "invalid_response", "session_changed"].includes(error.code);
        setItem(index, { status: unconfirmed ? "unconfirmed" : "error", error: message });
        if (!sameSession() || mustStop(error)) stop(message);
      }
      emit();
      if (result.stopped) break;
    }
    emit();
    return result;
  } finally {
    runningPlans.delete(initial.plan);
  }
}
