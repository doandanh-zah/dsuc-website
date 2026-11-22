"use client";

import { useEffect, useState } from "react";
import { useDepartments } from "@/components/admin/admin-counts";
import { DrawerFrame, saveErrorMessage } from "@/components/admin/content/drawer-frame";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { AlertCircleIcon, PlusIcon, TrashIcon } from "@/components/ui/icons";
import { SelectField } from "@/components/ui/select-field";
import { Sheet } from "@/components/ui/sheet";
import { departmentsApi, MAX_DEPARTMENT_NAME, MEDIA_DEPARTMENT_KEY, validateDepartmentName, type Department } from "@/lib/admin/departments";
import { personName } from "@/lib/admin/parse";
import { adminUsersApi, matchUsers, type AdminUser } from "@/lib/admin/users";
import { apiFetch } from "@/lib/api/client";
import { isAdmin } from "@/lib/auth/roles";

const api = departmentsApi(apiFetch);
const usersApi = adminUsersApi(apiFetch);

/**
 * Figma "Ban" (73:1087): each department with its head count and lead; "Thêm ban" and a click on
 * a card open the department drawer. `onChanged` lets the users table reload (a new lead can
 * change positions, see lib/admin/departments.ts).
 */
export function DepartmentsPanel({ onChanged }: { onChanged: () => void }) {
  const { departments, loading, error, reload } = useDepartments();
  const [editing, setEditing] = useState<{ dept: Department | null } | null>(null);
  // A refresh invalidates cards and their drawers together. Do not keep editing
  // an old department after it has disappeared or the list could not be verified.
  const editingKey = editing?.dept?.key;
  if (editing && (loading || error || (editingKey && !departments.some((d) => d.key === editingKey)))) {
    setEditing(null);
  }

  const saved = () => {
    setEditing(null);
    reload();
    onChanged();
  };

  return (
    <section aria-labelledby="departments-title" className="flex flex-col gap-3 xl:w-[280px] xl:shrink-0">
      <div className="flex items-center justify-between gap-3">
        <h2 id="departments-title" className="type-h4 text-fg">
          Ban
        </h2>
        <Button variant="ghost" size="s" icon={<PlusIcon size={16} />} disabled={loading || !!error} onClick={() => setEditing({ dept: null })}>
          Thêm ban
        </Button>
      </div>
      {loading && <p role="status" className="type-body-s text-soft">Đang tải danh sách ban…</p>}
      {error && (
        <div role="alert" className="flex flex-col items-start gap-3">
          <p className="type-body-s flex items-start gap-2 text-danger">
            <AlertCircleIcon className="mt-0.5 shrink-0" />
            Không tải được danh sách ban. {error}
          </p>
          <Button variant="secondary" size="s" onClick={reload}>Thử lại</Button>
        </div>
      )}
      {!loading && !error && departments.length === 0 && <p role="status" className="type-body-s text-soft">Chưa có ban nào.</p>}
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
        {departments.map((d) => (
          <li key={d.key}>
            <button
              type="button"
              onClick={() => setEditing({ dept: d })}
              aria-label={`Sửa ban ${d.name}`}
              className="flex w-full flex-col gap-[6px] rounded-lg border border-line-subtle bg-surface p-4 text-left transition-colors hover:border-line-strong hover:bg-surface-hover"
            >
              <span className="flex w-full items-start justify-between gap-3">
                <span className="truncate text-[15px] leading-[1.3] font-medium text-fg">{d.name}</span>
                <span className="type-micro shrink-0 text-soft">{d.member_count} người</span>
              </span>
              <span className="type-body-s text-dim">Trưởng ban: {d.lead ? personName(d.lead) : "Chưa có"}</span>
            </button>
          </li>
        ))}
      </ul>

      <Sheet open={editing !== null} onClose={() => setEditing(null)} label={editing?.dept ? "Sửa ban" : "Thêm ban"} variant="responsive">
        {editing && <DepartmentEditor dept={editing.dept} departments={departments} onClose={() => setEditing(null)} onSaved={saved} />}
      </Sheet>
    </section>
  );
}

function DepartmentEditor({
  dept,
  departments,
  onClose,
  onSaved,
}: {
  dept: Department | null;
  departments: Department[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(dept?.name ?? "");
  const [lead, setLead] = useState(dept?.lead_user_id ?? "");
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const members = useDepartmentMembers(dept?.key ?? null);
  const nameError = validateDepartmentName(name, departments, dept?.key ?? null);
  const isMedia = dept?.key === MEDIA_DEPARTMENT_KEY;

  const options = (members ?? []).map((u) => ({
    value: u.id,
    label: `${personName(u)}${isMedia && isAdmin(u) ? " (đang giữ position admin)" : ""}`,
  }));
  const leadIsAdmin = isMedia && members?.some((u) => u.id === lead && isAdmin(u) && lead !== dept?.lead_user_id);

  const submit = async () => {
    setSubmitted(true);
    if (nameError || leadIsAdmin) return;
    setSaving(true);
    setError(null);
    try {
      if (!dept) await api.create(name.trim());
      else {
        const patch: { name?: string; lead_user_id?: string | null } = {};
        if (name.trim() !== dept.name) patch.name = name.trim();
        if ((lead || null) !== dept.lead_user_id) patch.lead_user_id = lead || null;
        if (Object.keys(patch).length > 0) await api.update(dept.key, patch);
      }
      onSaved();
    } catch (e) {
      setError(saveErrorMessage(e));
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!dept) return;
    setSaving(true);
    setError(null);
    try {
      await api.remove(dept.key);
      onSaved();
    } catch (e) {
      setConfirmDelete(false);
      setError(saveErrorMessage(e));
      setSaving(false);
    }
  };

  if (confirmDelete && dept) {
    return (
      <div className="flex h-full flex-col gap-5 overflow-y-auto p-5 md:p-7">
        <h2 className="type-h3 text-fg">Xoá ban {dept.name}?</h2>
        <p className="type-body-s text-soft">Ban sẽ biến mất khỏi danh sách. Thao tác được ghi vào audit log và không hoàn tác được.</p>
        <div className="min-h-2 flex-1" />
        <div className="flex justify-end gap-3">
          <Button variant="ghost" onClick={() => setConfirmDelete(false)}>
            Quay lại
          </Button>
          <Button variant="danger" disabled={saving} onClick={() => void remove()}>
            {saving ? "Đang xoá" : "Xoá ban"}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <DrawerFrame title={dept ? "Sửa ban" : "Thêm ban"} onClose={onClose} onSubmit={() => void submit()} saving={saving} error={error}>
      <Field
        label="Tên ban"
        value={name}
        maxLength={MAX_DEPARTMENT_NAME}
        error={submitted ? nameError : undefined}
        onChange={(e) => setName(e.target.value)}
        data-autofocus
      />
      {dept && (
        <div className="flex flex-col gap-2">
          <SelectField
            label="Trưởng ban"
            options={options}
            placeholder={members === null ? "Đang tải…" : "Chưa có"}
            value={lead}
            disabled={members === null}
            error={submitted && leadIsAdmin ? "Người giữ position admin không thể làm trưởng ban Media (position là một giá trị)." : undefined}
            aria-describedby="lead-helper"
            onChange={(e) => setLead(e.target.value)}
          />
          <p id="lead-helper" className="type-body-s text-link">
            {isMedia
              ? "Trưởng ban Media có position Media lead (duyệt bài Social). Đổi trưởng ban sẽ chuyển position này."
              : "Chỉ member thuộc ban này."}
          </p>
        </div>
      )}
      {dept && (
        <div className="flex flex-col gap-2 border-t border-line-subtle pt-5">
          <Button
            variant="danger"
            size="s"
            className="self-start"
            icon={<TrashIcon size={16} />}
            disabled={dept.member_count > 0}
            aria-describedby="delete-helper"
            onClick={() => setConfirmDelete(true)}
          >
            Xoá ban
          </Button>
          <p id="delete-helper" className="type-body-s text-dim">
            {dept.member_count > 0 ? `Ban còn ${dept.member_count} người: chuyển họ sang ban khác trước khi xoá.` : "Ban không còn ai."}
          </p>
        </div>
      )}
    </DrawerFrame>
  );
}

/** Members (role member) of one department, for the lead picker; null while loading. */
function useDepartmentMembers(key: string | null): AdminUser[] | null {
  const [rows, setRows] = useState<AdminUser[] | null>(null);
  useEffect(() => {
    if (!key) return;
    let alive = true;
    usersApi.list({ q: "", filter: "member", department: key, limit: 100 }).then(
      (page) => alive && setRows(matchUsers(page.items, { q: "", filter: "member", department: key })),
      () => alive && setRows([]),
    );
    return () => {
      alive = false;
    };
  }, [key]);
  return key ? rows : [];
}
