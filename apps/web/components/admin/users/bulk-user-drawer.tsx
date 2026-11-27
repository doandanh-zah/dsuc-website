"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { CloseIcon } from "@/components/ui/icons";
import { SelectField } from "@/components/ui/select-field";
import { TextareaField } from "@/components/ui/textarea-field";
import {
  buildBulkUserPlan, canRunBulkUserPlan, executeBulkUserPlan, retryBulkUserResult,
  type BulkUserAction, type BulkUserPlan, type BulkUserResult,
} from "@/lib/admin/bulk-users";
import { departmentOptions, type Department } from "@/lib/admin/departments";
import { personName } from "@/lib/admin/parse";
import { POSITION_OPTIONS, type Position } from "@/lib/admin/positions";
import { HANDLE_HELPER } from "@/lib/admin/user-handle";
import { adminUsersApi, type AdminUser } from "@/lib/admin/users";
import { apiFetch } from "@/lib/api/client";
import type { Role } from "@/lib/api/types";

export const BULK_ACTION_OPTIONS = [
  { value: "role", label: "Đổi role / position" },
  { value: "department", label: "Chuyển ban" },
  { value: "handle", label: "Sửa handle" },
  { value: "featured_add", label: "Thêm vào nổi bật" },
  { value: "featured_remove", label: "Gỡ khỏi nổi bật" },
  { value: "lock", label: "Khoá tài khoản" },
  { value: "unlock", label: "Mở khoá tài khoản" },
] as const;
export type BulkActionChoice = (typeof BULK_ACTION_OPTIONS)[number]["value"];
const api = adminUsersApi(apiFetch);
const STATUS_LABELS = { queued: "Chưa thực hiện", running: "Đang lưu…", success: "Đã cập nhật", error: "Lỗi", skipped: "Bỏ qua", unconfirmed: "Chưa xác nhận" } as const;

export function BulkUserDrawer({ users, initialAction, meId, departments, departmentsLoading, departmentsError, onReloadDepartments, sessionKey, getSessionKey, onClose, onBusyChange, onCompleted }: {
  users: readonly AdminUser[];
  initialAction: BulkActionChoice;
  meId: string | null;
  departments: readonly Department[];
  departmentsLoading: boolean;
  departmentsError: string | null;
  onReloadDepartments: () => void;
  sessionKey: string;
  getSessionKey: () => string | null;
  onClose: () => void;
  onBusyChange: (busy: boolean) => void;
  onCompleted: (result: BulkUserResult) => void;
}) {
  const [kind, setKind] = useState(initialAction);
  const [role, setRole] = useState("keep");
  const [position, setPosition] = useState("keep");
  const [department, setDepartment] = useState("choose");
  const [note, setNote] = useState("");
  const [reason, setReason] = useState("");
  const [handles, setHandles] = useState<Record<string, string>>(() => Object.fromEntries(users.map((user) => [user.id, user.handle ?? ""])));
  const [touchedHandles, setTouchedHandles] = useState<Set<string>>(new Set());
  const [confirmation, setConfirmation] = useState<BulkUserPlan | null>(null);
  const [adminAcknowledged, setAdminAcknowledged] = useState(false);
  const [result, setResult] = useState<BulkUserResult | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pending = useRef(false);

  const action: BulkUserAction = kind === "role" ? { kind, role: role === "keep" ? undefined : role as Role, position: position === "keep" ? undefined : position === "" ? null : position as Position, note }
    : kind === "department" ? { kind, department: department || null, note }
      : kind === "handle" ? { kind, handles }
        : kind === "featured_add" || kind === "featured_remove" ? { kind: "featured", featured: kind === "featured_add" }
          : kind === "lock" ? { kind, reason } : { kind: "unlock", note };
  const plan = confirmation ?? (kind === "department" && (department === "choose" || departmentsLoading || departmentsError)
    ? { kind: "department" as const, items: [], errors: [departmentsLoading ? "Đang tải danh sách ban…" : departmentsError ? "Không tải được danh sách ban. Thử lại trước khi chuyển ban." : "Chọn ban muốn chuyển đến hoặc chọn Gỡ khỏi ban."] }
    : buildBulkUserPlan(users, action, { meId, departments }));
  const applicable = plan.items.filter((item) => item.state === "ready");
  const skipped = plan.items.filter((item) => item.state === "skipped");
  const requiresConfirm = applicable.some((item) => item.warnings.length > 0);
  const changesAdmin = applicable.some((item) => item.warnings.some((warning) => warning === "cấp quyền admin" || warning === "gỡ quyền admin"));
  const finished = result?.items.filter((item) => item.status === "success").length ?? 0;
  const failed = result?.items.filter((item) => item.status === "error").length ?? 0;
  const unconfirmed = result?.items.filter((item) => item.status === "unconfirmed").length ?? 0;
  const queued = result?.items.filter((item) => item.status === "queued").length ?? 0;

  const run = async (retry = false) => {
    if (pending.current) return;
    if (!retry && !canRunBulkUserPlan(plan)) return;
    if (!retry && requiresConfirm && !confirmation) { setAdminAcknowledged(false); setConfirmation(plan); return; }
    if (!retry && changesAdmin && !adminAcknowledged) return;
    pending.current = true;
    setSaving(true);
    onBusyChange(true);
    setError(null);
    try {
      const options = { sessionKey, getSessionKey, onChange: setResult };
      const next = retry && result ? await retryBulkUserResult(result, api, options) : await executeBulkUserPlan(plan, api, options);
      setResult(next);
      onCompleted(next);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Không thể cập nhật. Hãy thử lại.");
    } finally {
      pending.current = false;
      setSaving(false);
      onBusyChange(false);
    }
  };

  return (
    <form noValidate onSubmit={(event) => { event.preventDefault(); if (!result) void run(); }} aria-busy={saving}
      className="flex h-[92dvh] min-h-0 flex-col gap-5 overflow-hidden p-5 md:h-full md:p-7">
      <div className="flex shrink-0 items-start justify-between gap-3">
        <h2 className="type-h3 text-fg">{confirmation && !result ? "Xác nhận thay đổi" : "Thao tác nhiều người"}</h2>
        <button type="button" aria-label="Đóng" disabled={saving} onClick={onClose} className="flex min-h-10 min-w-10 items-center justify-center rounded-md text-soft hover:bg-surface-hover hover:text-fg disabled:text-disabled"><CloseIcon size={20} /></button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto pr-1">
        <p className="type-body-s text-soft">Đã chọn {users.length} người trên trang này. Kiểm tra thay đổi trước khi áp dụng.</p>
        {!result && !confirmation && <>
          <SelectField label="Thao tác" options={BULK_ACTION_OPTIONS} value={kind} onChange={(event) => setKind(event.target.value as BulkActionChoice)} />
          {kind === "role" && <>
            <SelectField label="Role" value={role} options={[{ value: "keep", label: "Giữ nguyên" }, { value: "community", label: "Community" }, { value: "member", label: "Member" }, { value: "mentor", label: "Mentor" }]}
              onChange={(event) => { setRole(event.target.value); if (!["keep", "member"].includes(event.target.value)) setPosition(""); }} />
            <SelectField label="Position" value={position} disabled={role !== "keep" && role !== "member"} options={[{ value: "keep", label: "Giữ nguyên" }, ...POSITION_OPTIONS]}
              onChange={(event) => setPosition(event.target.value)} />
            <p className="type-body-s text-dim">Position chỉ áp dụng với Member. Ban Media chỉ có một Media lead.</p>
          </>}
          {kind === "department" && <>
            <SelectField label="Ban" value={department} disabled={departmentsLoading || Boolean(departmentsError)} options={[{ value: "choose", label: "Chọn ban…" }, { value: "", label: "Gỡ khỏi ban (chưa có ban)" }, ...departmentOptions(departments)]} onChange={(event) => setDepartment(event.target.value)} />
            {departmentsError && <Button variant="secondary" onClick={onReloadDepartments}>Thử tải lại ban</Button>}
          </>}
          {kind === "handle" && <div className="flex flex-col gap-5">
            <p className="type-body-s text-dim">Mỗi người dùng một handle riêng. {HANDLE_HELPER}</p>
            {users.map((user) => <Field key={user.id} label={`Handle · ${personName(user)}`} name={`handle-${user.id}`} value={handles[user.id]} required maxLength={20} autoComplete="off" autoCapitalize="none" spellCheck={false}
              error={touchedHandles.has(user.id) ? plan.items.find((item) => item.user.id === user.id && item.state === "invalid")?.message : undefined}
              onBlur={() => setTouchedHandles((current) => new Set(current).add(user.id))}
              onChange={(event) => setHandles((current) => ({ ...current, [user.id]: event.target.value.toLowerCase() }))} />)}
          </div>}
          {kind === "lock" && <TextareaField label="Lý do khoá (bắt buộc, lưu vào audit log)" required value={reason} onChange={(event) => setReason(event.target.value)} />}
          {["role", "department", "unlock"].includes(kind) && <TextareaField label="Ghi chú (lưu vào audit log)" value={note} onChange={(event) => setNote(event.target.value)} />}
        </>}
        {!result ? <>
          {plan.errors.length > 0 && <div role="alert" className="type-body-s rounded-md border border-line bg-bg p-3 text-soft">{plan.errors.map((message) => <p key={message}>{message}</p>)}</div>}
          {confirmation && <p role="alert" className="type-body-s rounded-lg border border-(--warning) bg-(--warning-bg) p-4 text-fg">Thao tác có thể thay đổi quyền hoặc quyền truy cập tài khoản. Xác nhận danh sách và các cảnh báo bên dưới.</p>}
          {confirmation && changesAdmin && <label className="type-body-s flex min-h-11 items-center gap-3 rounded-md border border-line p-3 text-fg">
            <input type="checkbox" checked={adminAcknowledged} onChange={(event) => setAdminAcknowledged(event.target.checked)} className="size-4 accent-(--yellow)" />
            Tôi xác nhận cấp hoặc gỡ quyền Admin cho những người được liệt kê.
          </label>}
          <section aria-label="Người sẽ áp dụng" className="flex flex-col gap-3">
            <h3 className="type-micro text-accent">Sẽ áp dụng · {applicable.length} người</h3>
            {applicable.map((item) => <div key={item.user.id} className="flex flex-col gap-1 border-b border-line-subtle py-3">
              <p className="type-body-s text-fg">{personName(item.user)}</p>
              <p className="type-body-s break-words text-soft">{operationSummary(item.user, item.operation)}</p>
              {item.warnings.map((warning) => <p key={warning} className="type-body-s text-(--warning)">{warning}</p>)}
            </div>)}
          </section>
          {skipped.length > 0 && <section aria-label="Người bỏ qua" className="flex flex-col gap-3">
            <h3 className="type-micro text-dim">Bỏ qua · {skipped.length} người</h3>
            {skipped.map((item) => <p key={item.user.id} className="type-body-s text-soft">{personName(item.user)}{item.user.id === meId ? " (bạn)" : ""} · {item.message}</p>)}
          </section>}
          {plan.items.filter((item) => item.state === "invalid").map((item) => <p key={item.user.id} role="alert" className="type-body-s text-danger">{personName(item.user)} · {item.message}</p>)}
        </> : <>
          <p role="status" aria-live="polite" className="type-body-s text-fg">{saving ? `Đang cập nhật ${finished + failed + unconfirmed}/${applicable.length} người…` : `Đã cập nhật ${finished} · Lỗi ${failed} · Bỏ qua ${skipped.length} · Chưa thực hiện ${queued}${unconfirmed ? ` · Chưa xác nhận ${unconfirmed}` : ""}`}</p>
          {result.stopped && <p role="alert" className="type-body-s rounded-lg border border-danger/50 bg-danger/10 p-4 text-fg">Đã dừng lượt cập nhật. {result.stopReason} Đóng và tải lại danh sách trước khi tiếp tục.</p>}
          {result.items.map((item) => <div key={item.user.id} className="flex flex-col gap-1 border-b border-line-subtle py-3">
            <p className="type-body-s text-fg">{personName(item.result ?? item.user)}</p>
            <p className={`type-body-s ${["error", "unconfirmed"].includes(item.status) ? "text-danger" : "text-soft"}`}>{STATUS_LABELS[item.status]}{item.error || item.message ? ` · ${item.error ?? item.message}` : ""}</p>
          </div>)}
          {unconfirmed > 0 && <p className="type-body-s text-soft">Thay đổi chưa xác nhận sẽ không được gửi lại. Đóng và tải lại danh sách để kiểm tra.</p>}
        </>}
        {error && <p role="alert" className="type-body-s text-danger">{error}</p>}
      </div>
      <div className="flex shrink-0 flex-col gap-3 border-t border-line-subtle pt-4">
        <p className="type-body-s text-soft">Mỗi người được lưu riêng. Nếu có lỗi, những thay đổi đã lưu vẫn được giữ.</p>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {confirmation && !result && <Button variant="ghost" disabled={saving} onClick={() => setConfirmation(null)}>Quay lại</Button>}
          <Button variant="ghost" disabled={saving} onClick={onClose}>{result ? "Đóng" : "Huỷ"}</Button>
          {!result && <Button type="submit" disabled={saving || !canRunBulkUserPlan(plan) || Boolean(confirmation && changesAdmin && !adminAcknowledged)}>Áp dụng cho {applicable.length} người</Button>}
          {result && !result.stopped && failed + queued > 0 && <Button disabled={saving} onClick={() => void run(true)}>{saving ? "Đang cập nhật…" : `Thử lại ${failed + queued} người`}</Button>}
          {saving && <span role="status" className="type-label text-dim">Đang cập nhật…</span>}
        </div>
      </div>
    </form>
  );
}

function operationSummary(user: AdminUser, operation: import("@/lib/admin/bulk-users").BulkUserOperation | undefined): string {
  if (!operation) return "";
  if (operation.kind === "lock") return `Khoá tài khoản · ${operation.reason}`;
  if (operation.kind === "unlock") return "Mở khoá tài khoản";
  const patch = operation.patch;
  if (patch.handle !== undefined) return `${user.handle ? `@${user.handle}` : "Chưa có handle"} → @${patch.handle}`;
  if (patch.featured !== undefined) return patch.featured ? "Thêm vào nổi bật" : "Gỡ khỏi nổi bật";
  if (patch.department !== undefined) return `${user.department ?? "Chưa có ban"} → ${patch.department ?? "Chưa có ban"}`;
  return [patch.role !== undefined ? `${user.role} → ${patch.role}` : null, patch.position !== undefined ? `${user.position ?? "Không có position"} → ${patch.position ?? "Không có position"}` : null].filter(Boolean).join(" · ");
}
