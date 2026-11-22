"use client";

import { useState, type FormEvent } from "react";
import { useDepartments } from "@/components/admin/admin-counts";
import { saveErrorMessage } from "@/components/admin/content/drawer-frame";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { CheckIcon, CloseIcon } from "@/components/ui/icons";
import { SelectField } from "@/components/ui/select-field";
import { TextareaField } from "@/components/ui/textarea-field";
import { personContact, personName } from "@/lib/admin/parse";
import { POSITION_HELPER, POSITION_OPTIONS } from "@/lib/admin/positions";
import {
  approveLabel,
  initialApproveForm,
  toApproveInput,
  validateApprove,
  type ApproveForm,
  type ApproveInput,
  type RequestedRole,
  type RoleRequest,
} from "@/lib/admin/role-requests";
import { ADMIN_POSITIONS } from "@/lib/auth/roles";
import { departmentOptions } from "@/lib/admin/departments";

const ROLE_OPTIONS = [
  { value: "member", label: "Member" },
  { value: "mentor", label: "Mentor" },
] as const;

/** Figma "Drawer · Duyệt yêu cầu" (73:843): role, department, position and a note for the audit log. */
export function ApproveDrawer({
  request,
  onClose,
  onApprove,
}: {
  request: RoleRequest;
  onClose: () => void;
  /** Rejects with the server error; the drawer shows it. */
  onApprove: (input: ApproveInput) => Promise<void>;
}) {
  const { departments, loading, error: departmentsError, reload } = useDepartments();
  const [form, setForm] = useState<ApproveForm>(() => initialApproveForm(request, departments));
  const [departmentEdited, setDepartmentEdited] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmAdmin, setConfirmAdmin] = useState(false);

  // The list can arrive after the drawer opens. Follow the verified request default
  // until the user makes an explicit choice, including choosing no department.
  const draft = { ...form, department: departmentEdited ? form.department : initialApproveForm(request, departments).department };
  const errors = validateApprove(draft, departments);
  const shown = submitted ? errors : {};
  const set = <K extends keyof ApproveForm>(key: K, value: ApproveForm[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setConfirmAdmin(false);
  };
  const name = personName(request.user);
  const contact = personContact(request.user);
  const grantsAdmin = form.role === "member" && (ADMIN_POSITIONS as readonly string[]).includes(form.position);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await onApprove(toApproveInput(draft));
    } catch (e) {
      setError(saveErrorMessage(e));
      setSaving(false);
      setConfirmAdmin(false);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (loading || departmentsError || Object.values(errors).some(Boolean)) return;
    // Giving admin rights is the one approval that needs a second look.
    if (grantsAdmin && !confirmAdmin) {
      setConfirmAdmin(true);
      return;
    }
    void save();
  };

  return (
    <form noValidate onSubmit={submit} className="flex h-full flex-col gap-5 overflow-y-auto p-5 md:p-7">
      <div className="flex items-center justify-between gap-4">
        <h2 className="type-h3 text-fg">Duyệt yêu cầu</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng"
          className="flex rounded-md border border-line-subtle p-2 text-soft transition-colors hover:border-line hover:text-fg"
        >
          <CloseIcon size={18} />
        </button>
      </div>

      <div className="flex items-center gap-3 rounded-lg border border-line-subtle bg-bg p-4">
        <Avatar name={name} src={request.user.avatar_url} size={48} />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <p className="truncate text-[15px] leading-[1.3] font-medium text-fg">{name}</p>
          {contact && <p className="type-code truncate text-soft">{contact}</p>}
        </div>
      </div>

      <SelectField
        label="Role mới"
        options={ROLE_OPTIONS}
        value={form.role}
        error={shown.role}
        data-autofocus
        onChange={(e) => {
          const next = e.target.value as RequestedRole;
          setForm((f) => ({ ...f, role: next, position: next === "member" ? f.position : "" }));
          setConfirmAdmin(false);
        }}
      />
      <SelectField
        label="Ban"
        options={departmentOptions(departments)}
        placeholder={loading ? "Đang tải…" : departmentsError ? "Không tải được ban" : "Chưa có ban"}
        value={draft.department}
        disabled={loading || !!departmentsError}
        error={shown.department}
        onChange={(e) => { setDepartmentEdited(true); set("department", e.target.value); }}
      />
      {departmentsError && (
        <div role="alert" className="flex flex-col items-start gap-3">
          <p className="type-body-s text-danger">Không tải được danh sách ban. {departmentsError}</p>
          <Button type="button" variant="secondary" size="s" onClick={reload}>Thử lại</Button>
        </div>
      )}
      {!loading && !departmentsError && !departmentEdited && request.department && !draft.department && (
        <p className="type-body-s text-soft">Ban được đề nghị không còn trong danh sách. Bạn có thể chọn ban khác hoặc duyệt không chọn ban.</p>
      )}
      <div className="flex flex-col gap-2">
        <SelectField
          label="Position"
          options={POSITION_OPTIONS}
          value={form.position}
          error={shown.position}
          disabled={form.role !== "member"}
          aria-describedby={shown.position ? undefined : "position-helper"}
          onChange={(e) => set("position", e.target.value)}
        />
        <p id="position-helper" className="type-body-s text-link">
          {form.role === "member" ? POSITION_HELPER : "Mentor không có position."}
        </p>
      </div>
      <TextareaField
        label="Ghi chú (lưu vào audit log)"
        value={form.note}
        error={shown.note}
        onChange={(e) => set("note", e.target.value)}
      />

      <div className="min-h-2 flex-1" />

      {confirmAdmin && (
        <div role="alert" className="flex flex-col gap-2 rounded-lg border border-(--warning) bg-(--warning-bg) p-4">
          <p className="type-body-s text-fg">
            {name} sẽ có <strong>quyền admin</strong> (position {form.position}). Bấm “{approveLabel(form.role)}” lần nữa để xác nhận.
          </p>
        </div>
      )}
      {error && (
        <p role="alert" className="type-body-s text-danger">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-3">
        <Button variant="ghost" onClick={onClose}>
          Huỷ
        </Button>
        <Button type="submit" disabled={saving || loading || !!departmentsError} icon={<CheckIcon />}>
          {saving ? "Đang lưu" : approveLabel(form.role)}
        </Button>
      </div>
    </form>
  );
}
