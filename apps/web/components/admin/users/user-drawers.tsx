"use client";

import { useState } from "react";
import { DrawerFrame, saveErrorMessage } from "@/components/admin/content/drawer-frame";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { AlertCircleIcon } from "@/components/ui/icons";
import { SelectField } from "@/components/ui/select-field";
import { TextareaField } from "@/components/ui/textarea-field";
import { personContact, personName } from "@/lib/admin/parse";
import { POSITION_HELPER, POSITION_OPTIONS } from "@/lib/admin/positions";
import {
  departmentPatch,
  initialRoleForm,
  removesOwnAdmin,
  riskyChanges,
  roleFormPatch,
  validateDepartmentForm,
  validateRoleForm,
  type AdminUser,
  type RoleForm,
  type UserPatch,
} from "@/lib/admin/users";
import type { Role } from "@/lib/api/types";
import { DEPARTMENTS } from "@/lib/profile/departments";

const ROLE_OPTIONS = [
  { value: "community", label: "Community" },
  { value: "member", label: "Member" },
  { value: "mentor", label: "Mentor" },
] as const;

const DEPT_OPTIONS = DEPARTMENTS.map((d) => ({ value: d.value, label: d.label }));

type DrawerProps = {
  user: AdminUser;
  meId: string | null;
  onClose: () => void;
  /** Rejects with the server error; the drawer shows it. */
  onSave: (patch: UserPatch) => Promise<void>;
};

function UserHeader({ user }: { user: AdminUser }) {
  const contact = personContact(user);
  return (
    <div className="flex items-center gap-3 rounded-lg border border-line-subtle bg-bg p-4">
      <Avatar name={personName(user)} src={user.avatar_url} size={48} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="truncate text-[15px] leading-[1.3] font-medium text-fg">{personName(user)}</p>
        {contact && <p className="type-code truncate text-soft">{contact}</p>}
      </div>
    </div>
  );
}

/** Runs the save and keeps the error next to the form. */
function useSave(onSave: (patch: UserPatch) => Promise<void>) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (patch: UserPatch) => {
    setSaving(true);
    setError(null);
    try {
      await onSave(patch);
    } catch (e) {
      setError(saveErrorMessage(e));
      setSaving(false);
    }
  };
  return { saving, error, setError, run };
}

/** "Đổi role / position": risky changes (lower role, admin rights) need a second, explicit step. */
export function RoleDrawer({ user, meId, onClose, onSave }: DrawerProps) {
  const [form, setForm] = useState<RoleForm>(() => initialRoleForm(user));
  const [submitted, setSubmitted] = useState(false);
  const [confirming, setConfirming] = useState<string[] | null>(null);
  const { saving, error, setError, run } = useSave(onSave);
  const errors = validateRoleForm(form);
  const shown = submitted ? errors : {};
  const self = meId === user.id;
  const patch = roleFormPatch(user, form);

  const submit = () => {
    setSubmitted(true);
    if (Object.values(errors).some(Boolean)) return;
    if (Object.keys(patch).length === 0) return onClose();
    if (removesOwnAdmin(user, meId, patch)) {
      setError("Bạn không thể tự gỡ quyền admin của chính mình. Nhờ một admin khác làm việc này.");
      return;
    }
    const risks = riskyChanges(user, patch);
    if (risks.length > 0) return setConfirming(risks);
    void run(patch);
  };

  if (confirming) {
    return (
      <div className="flex h-full flex-col gap-5 overflow-y-auto p-5 md:p-7">
        <h2 className="type-h3 text-fg">Xác nhận thay đổi</h2>
        <UserHeader user={user} />
        <div role="alert" className="flex items-start gap-3 rounded-lg border border-(--warning) bg-(--warning-bg) p-4">
          <AlertCircleIcon className="mt-0.5 shrink-0 text-(--warning)" />
          <p className="type-body-s text-fg">
            Thay đổi này sẽ <strong>{confirming.join(", ")}</strong> của {personName(user)}. Thao tác được ghi vào audit log.
          </p>
        </div>
        <div className="min-h-2 flex-1" />
        {error && (
          <p role="alert" className="type-body-s text-danger">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-3">
          <Button variant="ghost" onClick={() => setConfirming(null)}>
            Quay lại
          </Button>
          <Button variant="danger" disabled={saving} onClick={() => void run(patch)}>
            {saving ? "Đang lưu" : "Xác nhận"}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <DrawerFrame title="Đổi role / position" onClose={onClose} onSubmit={submit} saving={saving} error={error}>
      <UserHeader user={user} />
      {self && (
        <p className="type-body-s rounded-lg border border-line-subtle bg-surface p-4 text-soft">
          Đây là tài khoản của bạn. Bạn không thể tự đổi role hay position; nhờ một admin khác.
        </p>
      )}
      <SelectField
        label="Role"
        options={ROLE_OPTIONS}
        value={form.role}
        disabled={self}
        data-autofocus
        onChange={(e) => {
          const next = e.target.value as Role;
          setForm((f) => ({ ...f, role: next, position: next === "member" ? f.position : "" }));
        }}
      />
      <div className="flex flex-col gap-2">
        <SelectField
          label="Position"
          options={POSITION_OPTIONS}
          value={form.position}
          error={shown.position}
          disabled={self || form.role !== "member"}
          aria-describedby={shown.position ? undefined : "user-position-helper"}
          onChange={(e) => setForm((f) => ({ ...f, position: e.target.value }))}
        />
        <p id="user-position-helper" className="type-body-s text-link">
          {form.role === "member" ? POSITION_HELPER : "Chỉ member mới có position."}
        </p>
      </div>
      <TextareaField
        label="Ghi chú (lưu vào audit log)"
        value={form.note}
        error={shown.note}
        disabled={self}
        onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))}
      />
    </DrawerFrame>
  );
}

/** "Chuyển ban". */
export function DepartmentDrawer({ user, onClose, onSave }: DrawerProps) {
  const [form, setForm] = useState({ department: user.department ?? "", note: "" });
  const [submitted, setSubmitted] = useState(false);
  const { saving, error, run } = useSave(onSave);
  const errors = validateDepartmentForm(form);
  const shown = submitted ? errors : {};

  const submit = () => {
    setSubmitted(true);
    if (Object.values(errors).some(Boolean)) return;
    const patch = departmentPatch(user, form);
    if (Object.keys(patch).length === 0) return onClose();
    void run(patch);
  };

  return (
    <DrawerFrame title="Chuyển ban" onClose={onClose} onSubmit={submit} saving={saving} error={error}>
      <UserHeader user={user} />
      <SelectField
        label="Ban"
        options={DEPT_OPTIONS}
        placeholder="Chưa có ban"
        value={form.department}
        error={shown.department}
        data-autofocus
        onChange={(e) => setForm((f) => ({ ...f, department: e.target.value }))}
      />
      <TextareaField
        label="Ghi chú (lưu vào audit log)"
        value={form.note}
        error={shown.note}
        onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))}
      />
    </DrawerFrame>
  );
}
