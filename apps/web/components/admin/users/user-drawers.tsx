"use client";

import { useEffect, useRef, useState } from "react";
import { useDepartments } from "@/components/admin/admin-counts";
import { DrawerFrame, saveErrorMessage } from "@/components/admin/content/drawer-frame";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { AlertCircleIcon, SparkleIcon, UploadIcon } from "@/components/ui/icons";
import { SelectField } from "@/components/ui/select-field";
import { TextareaField } from "@/components/ui/textarea-field";
import { personContact, personName } from "@/lib/admin/parse";
import { formatDateTime, formatLastSeen } from "@/lib/admin/format";
import { POSITION_HELPER, POSITION_OPTIONS } from "@/lib/admin/positions";
import {
  avatarFormPatch,
  createUserPayload,
  departmentPatch,
  INITIAL_CREATE_USER_FORM,
  initialRoleForm,
  mapCreateUserError,
  mapNftResolveError,
  removesOwnAdmin,
  resolveAdminNft,
  riskyChanges,
  roleFormPatch,
  shortMint,
  validateCreateUserForm,
  validateDepartmentForm,
  validateHttpsImageUrl,
  validateLockReason,
  validateRoleForm,
  type AdminUser,
  type AdminUserCreate,
  type CreateUserForm,
  type CreateUserFormErrors,
  type ResolvedNft,
  type RoleForm,
  type UserPatch,
} from "@/lib/admin/users";
import { MAX_NOTE_LENGTH } from "@/lib/admin/role-requests";
import { uploadImage } from "@/lib/api/upload";
import { ACCEPTED_TYPES } from "@/lib/upload/rules";
import type { Role } from "@/lib/api/types";
import { departmentOptions, MEDIA_DEPARTMENT_KEY } from "@/lib/admin/departments";
import { HANDLE_HELPER, handleSaveError, validateAdminHandle } from "@/lib/admin/user-handle";

const ROLE_OPTIONS = [
  { value: "community", label: "Community" },
  { value: "member", label: "Member" },
  { value: "mentor", label: "Mentor" },
] as const;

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
        <p className="type-micro truncate text-dim" title={user.last_seen_at ? formatDateTime(user.last_seen_at) : "Chưa từng đăng nhập"}>
          Online gần nhất: {formatLastSeen(user.last_seen_at)}
        </p>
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

/** Admin may set a missing handle or edit the current one, including their own. */
export function HandleDrawer({ user, onClose, onSave }: { user: AdminUser; onClose: () => void; onSave: (handle: string) => Promise<void> }) {
  const [value, setValue] = useState(user.handle ?? "");
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const fieldRoot = useRef<HTMLDivElement>(null);
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const handle = value.trim();
  const validation = validateAdminHandle(handle);

  useEffect(() => {
    if (!saving && fieldError) fieldRoot.current?.querySelector("input")?.focus();
  }, [fieldError, saving]);

  const submit = async () => {
    if (pending.current) return;
    setTouched(true);
    if (validation || fieldError || handle === user.handle) return;
    pending.current = true;
    setSaving(true);
    setFormError(null);
    try {
      await onSave(handle);
    } catch (error) {
      const message = handleSaveError(error);
      setFieldError(message.field);
      setFormError(message.form ?? null);
    } finally {
      pending.current = false;
      setSaving(false);
    }
  };

  return (
    <DrawerFrame title="Sửa handle" onClose={onClose} onSubmit={() => void submit()} saving={saving} closeDisabled={saving}
      submitDisabled={Boolean(validation || fieldError) || handle === user.handle} submitLabel={formError ? "Thử lại" : "Lưu"} savingLabel="Đang lưu…" error={formError}>
      <UserHeader user={user} />
      <div ref={fieldRoot}>
        <Field label="Handle" name="handle" required autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={20}
          value={value} disabled={saving} helper={HANDLE_HELPER} error={fieldError ?? (touched ? validation : undefined)} data-autofocus
          onBlur={() => setTouched(true)} onChange={(event) => { setValue(event.target.value.toLowerCase()); setFieldError(undefined); setFormError(null); }} />
      </div>
      {!validation && <p className="type-body-s break-all text-dim">Đường dẫn hồ sơ: /members/{handle}</p>}
    </DrawerFrame>
  );
}

/** "Đổi role / position": risky changes (lower role, admin rights) need a second, explicit step. */
export function RoleDrawer({ user, meId, onClose, onSave }: DrawerProps) {
  const [form, setForm] = useState<RoleForm>(() => initialRoleForm(user));
  const [submitted, setSubmitted] = useState(false);
  const [confirming, setConfirming] = useState<string[] | null>(null);
  const { saving, error, setError, run } = useSave(onSave);
  const errors = validateRoleForm(form, user.department);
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
          {form.role !== "member"
            ? "Chỉ member mới có position."
            : `${POSITION_HELPER} Media lead = trưởng ban Media${user.department === MEDIA_DEPARTMENT_KEY ? "" : " (chỉ cho người thuộc ban Media)"}.`}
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
  const { departments, loading, error: departmentsError, reload } = useDepartments();
  const [form, setForm] = useState({ department: user.department ?? "", note: "" });
  const [submitted, setSubmitted] = useState(false);
  const { saving, error, run } = useSave(onSave);
  const errors = validateDepartmentForm(form, departments);
  const leads = departments.find((d) => d.lead_user_id === user.id);
  const shown = submitted ? errors : {};

  const submit = () => {
    setSubmitted(true);
    if (loading || departmentsError || Object.values(errors).some(Boolean)) return;
    const patch = departmentPatch(user, form);
    if (Object.keys(patch).length === 0) return onClose();
    void run(patch);
  };

  if (loading || departmentsError) {
    return (
      <div className="flex h-full flex-col gap-5 overflow-y-auto p-5 md:p-7">
        <h2 className="type-h3 text-fg">Chuyển ban</h2>
        <UserHeader user={user} />
        {loading ? <p role="status" className="type-body-s text-soft">Đang tải danh sách ban…</p> : (
          <div role="alert" className="flex flex-col items-start gap-3">
            <p className="type-body-s text-danger">Không tải được danh sách ban. {departmentsError}</p>
            <Button variant="secondary" size="s" onClick={reload}>Thử lại</Button>
          </div>
        )}
        <div className="min-h-2 flex-1" />
        <div className="flex justify-end"><Button variant="ghost" onClick={onClose}>Huỷ</Button></div>
      </div>
    );
  }

  return (
    <DrawerFrame title="Chuyển ban" onClose={onClose} onSubmit={submit} saving={saving} error={error}>
      <UserHeader user={user} />
      <SelectField
        label="Ban"
        options={departmentOptions(departments)}
        placeholder="Chưa có ban"
        value={form.department}
        error={shown.department}
        data-autofocus
        onChange={(e) => setForm((f) => ({ ...f, department: e.target.value }))}
      />
      {leads && form.department !== leads.key && (
        <p role="note" className="type-body-s rounded-lg border border-(--warning) bg-(--warning-bg) p-4 text-fg">
          {personName(user)} đang là trưởng ban {leads.name}. Chuyển ban sẽ bỏ vai trò này
          {leads.key === MEDIA_DEPARTMENT_KEY ? " và position Media lead" : ""}.
        </p>
      )}
      <TextareaField
        label="Ghi chú (lưu vào audit log)"
        value={form.note}
        error={shown.note}
        onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))}
      />
    </DrawerFrame>
  );
}

/** Confirm box for "Khoá tài khoản" (reason required) and "Mở khoá" (note optional). */
export function LockConfirm({
  user,
  onCancel,
  onConfirm,
}: {
  user: AdminUser;
  onCancel: () => void;
  /** Rejects with the server error; the box shows it. */
  onConfirm: (text: string) => Promise<void>;
}) {
  const locking = user.status !== "locked";
  const [text, setText] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fieldError = locking ? validateLockReason(text) : undefined;

  return (
    <form
      noValidate
      className="flex flex-col gap-3 p-6"
      onSubmit={async (e) => {
        e.preventDefault();
        setSubmitted(true);
        if (fieldError) return;
        setSaving(true);
        setError(null);
        try {
          await onConfirm(text.trim());
        } catch (err) {
          setError(saveErrorMessage(err));
          setSaving(false);
        }
      }}
    >
      <h2 className="type-h3 text-fg">{locking ? "Khoá tài khoản?" : "Mở khoá tài khoản?"}</h2>
      <p className="type-body-s text-soft">
        {locking
          ? `${personName(user)} sẽ không đăng nhập và dùng được trang cho tới khi được mở khoá. Role, position và ban giữ nguyên.`
          : `${personName(user)} sẽ đăng nhập lại được với role và quyền như trước khi khoá.`}
      </p>
      {!locking && user.lock_reason && <p className="type-body-s text-dim">Lý do khoá: “{user.lock_reason}”</p>}
      <TextareaField
        label={locking ? "Lý do (bắt buộc, lưu vào audit log)" : "Ghi chú (lưu vào audit log)"}
        value={text}
        error={submitted ? fieldError : undefined}
        onChange={(e) => setText(e.target.value)}
        required={locking}
        data-autofocus
      />
      {error && (
        <p role="alert" className="type-body-s text-danger">
          {error}
        </p>
      )}
      <div className="mt-3 flex justify-end gap-3">
        <Button variant="ghost" onClick={onCancel}>
          Huỷ
        </Button>
        <Button type="submit" variant={locking ? "danger" : "secondary"} disabled={saving}>
          {saving ? "Đang lưu" : locking ? "Khoá tài khoản" : "Mở khoá"}
        </Button>
      </div>
    </form>
  );
}

/** "Thêm thành viên" — pre-provisions a member by email before their first Privy sign-in. */
export function CreateUserDrawer({
  onClose,
  onCreate,
}: {
  onClose: () => void;
  /** Rejects with the server error; the drawer maps known codes to inline field errors. */
  onCreate: (input: AdminUserCreate) => Promise<void>;
}) {
  const { departments } = useDepartments();
  const [form, setForm] = useState<CreateUserForm>(() => ({ ...INITIAL_CREATE_USER_FORM }));
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [serverErrors, setServerErrors] = useState<CreateUserFormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);

  const clientErrors = validateCreateUserForm(form, departments);
  const shown: CreateUserFormErrors = submitted ? { ...clientErrors, ...serverErrors } : serverErrors;

  const update = <K extends keyof CreateUserForm>(key: K, value: CreateUserForm[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (serverErrors[key]) {
      setServerErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
    if (formError) setFormError(null);
  };

  const submit = async () => {
    setSubmitted(true);
    setServerErrors({});
    setFormError(null);
    if (Object.values(clientErrors).some(Boolean)) return;
    setSaving(true);
    try {
      await onCreate(createUserPayload(form));
    } catch (e) {
      const mapped = mapCreateUserError(e);
      setServerErrors(mapped.fieldErrors);
      setFormError(mapped.formError);
      setSaving(false);
    }
  };

  return (
    <DrawerFrame title="Thêm thành viên" onClose={onClose} onSubmit={() => void submit()} saving={saving} error={formError}>
      <p className="type-body-s rounded-lg border border-line-subtle bg-bg p-4 text-soft">
        Tạo sẵn tài khoản theo email trước khi thành viên đăng nhập Privy lần đầu. Khi họ đăng nhập bằng đúng email đã xác minh, tài khoản sẽ tự động liên kết và giữ nguyên role, ban và hồ sơ.
      </p>

      <Field
        label="Email *"
        type="email"
        required
        placeholder="ten@dut.udn.vn"
        value={form.email}
        error={shown.email}
        helper="Bắt buộc. Tự động khớp không phân biệt hoa thường."
        maxLength={254}
        data-autofocus
        onChange={(e) => update("email", e.target.value)}
      />

      <Field
        label="Tên hiển thị"
        placeholder="vd: Nguyễn Gia Khánh"
        value={form.display_name}
        error={shown.display_name}
        maxLength={60}
        onChange={(e) => update("display_name", e.target.value)}
      />

      <Field
        label="Handle"
        placeholder="vd: giakhanh"
        value={form.handle}
        error={shown.handle}
        helper="3–20 ký tự: chữ thường, số, gạch dưới (_)."
        maxLength={20}
        onChange={(e) => update("handle", e.target.value.toLowerCase())}
      />

      <SelectField
        label="Role"
        options={ROLE_OPTIONS}
        value={form.role}
        onChange={(e) => {
          const next = e.target.value as Role;
          setForm((prev) => ({ ...prev, role: next, position: next === "member" ? prev.position : "" }));
          if (serverErrors.position) {
            setServerErrors((prev) => {
              const copy = { ...prev };
              delete copy.position;
              return copy;
            });
          }
        }}
      />

      <SelectField
        label="Ban"
        options={departmentOptions(departments)}
        placeholder="Chưa có ban"
        value={form.department}
        error={shown.department}
        onChange={(e) => update("department", e.target.value)}
      />

      <div className="flex flex-col gap-2">
        <SelectField
          label="Position"
          options={POSITION_OPTIONS}
          value={form.position}
          error={shown.position}
          disabled={form.role !== "member"}
          aria-describedby={shown.position ? undefined : "create-user-position-helper"}
          onChange={(e) => update("position", e.target.value)}
        />
        <p id="create-user-position-helper" className="type-body-s text-link">
          {form.role !== "member"
            ? "Chỉ member mới có position."
            : `${POSITION_HELPER} Media lead = trưởng ban Media${form.department === MEDIA_DEPARTMENT_KEY ? "" : " (chỉ cho người thuộc ban Media)"}.`}
        </p>
      </div>

      <Field
        label="Số thành viên"
        inputMode="numeric"
        placeholder="vd: 42"
        value={form.member_number}
        error={shown.member_number}
        helper="Số nguyên dương (≥ 1), không trùng với thành viên khác."
        onChange={(e) => update("member_number", e.target.value)}
      />

      <Field
        label="Chức danh"
        placeholder="vd: Solana Builder"
        value={form.title}
        error={shown.title}
        maxLength={80}
        onChange={(e) => update("title", e.target.value)}
      />

      <TextareaField
        label="Giới thiệu ngắn"
        value={form.bio}
        error={shown.bio}
        maxLength={160}
        onChange={(e) => update("bio", e.target.value)}
      />

      <TextareaField
        label="Ghi chú (lưu vào audit log)"
        value={form.note}
        error={shown.note}
        maxLength={300}
        onChange={(e) => update("note", e.target.value)}
      />
    </DrawerFrame>
  );
}

function SquarePreview({
  name,
  src,
  badge,
  emptyLabel,
}: {
  name: string;
  src: string | null;
  badge?: string;
  emptyLabel?: string;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const cleanSrc = src?.trim() || null;
  const showPhoto = Boolean(cleanSrc && failedSrc !== cleanSrc);

  return (
    <div className="relative flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-line bg-skeleton">
      {showPhoto && cleanSrc ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={cleanSrc}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setFailedSrc(cleanSrc)}
          className="h-full w-full object-cover"
        />
      ) : emptyLabel ? (
        <span className="type-micro px-2 text-center text-dim">{emptyLabel}</span>
      ) : (
        <Avatar name={name} src={null} size={56} />
      )}
      {showPhoto && badge && (
        <span
          aria-hidden="true"
          className="type-micro pointer-events-none absolute right-1 bottom-1 rounded-sm border border-line bg-bg/75 px-1.5 py-0.5 text-fg backdrop-blur-sm"
        >
          {badge}
        </span>
      )}
    </div>
  );
}

/** "Sửa avatar / NFT": manages normal avatar_url and Solana/uploaded NFT avatar. */
export function AvatarDrawer({
  user,
  onClose,
  onSave,
  onResolveNft = resolveAdminNft,
}: {
  user: AdminUser;
  onClose: () => void;
  onSave: (patch: UserPatch) => Promise<void>;
  onResolveNft?: (input: string) => Promise<ResolvedNft>;
}) {
  const [avatarUrl, setAvatarUrl] = useState(user.avatar_url ?? "");
  const [nftAvatarUrl, setNftAvatarUrl] = useState(user.nft_avatar_url ?? "");
  const [nftMint, setNftMint] = useState<string | null>(user.nft_mint ?? null);
  const [nftTab, setNftTab] = useState<"onchain" | "upload">(() => (user.nft_avatar_url && !user.nft_mint ? "upload" : "onchain"));
  const [nftInput, setNftInput] = useState(user.nft_mint ?? "");
  const [resolvedMeta, setResolvedMeta] = useState<{ name: string | null; collection: string | null } | null>(null);
  const [note, setNote] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const [avatarUploading, setAvatarUploading] = useState(false);
  const [avatarUploadError, setAvatarUploadError] = useState<string | null>(null);
  const [nftUploading, setNftUploading] = useState(false);
  const [nftUploadError, setNftUploadError] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);
  const [resolveError, setResolveError] = useState<string | null>(null);

  const avatarFileRef = useRef<HTMLInputElement>(null);
  const nftFileRef = useRef<HTMLInputElement>(null);
  const { saving, error, run } = useSave(onSave);

  const avatarUrlError = validateHttpsImageUrl(avatarUrl);
  const nftUrlError = validateHttpsImageUrl(nftAvatarUrl);
  const noteError = [...note.trim()].length > MAX_NOTE_LENGTH ? `Ghi chú tối đa ${MAX_NOTE_LENGTH} ký tự.` : undefined;

  const busy = saving || avatarUploading || nftUploading || resolving;
  const patch = avatarFormPatch(user, {
    avatar_url: avatarUrl.trim() || null,
    nft_avatar_url: nftAvatarUrl.trim() || null,
    nft_mint: nftMint,
    note,
  });

  const handleAvatarUpload = async (file: File | undefined) => {
    if (!file || busy) return;
    setAvatarUploading(true);
    setAvatarUploadError(null);
    try {
      const uploaded = await uploadImage(file);
      setAvatarUrl(uploaded.url);
    } catch (e) {
      setAvatarUploadError(e instanceof Error ? e.message : "Tải ảnh lên không thành công.");
    } finally {
      setAvatarUploading(false);
      if (avatarFileRef.current) avatarFileRef.current.value = "";
    }
  };

  const handleNftUpload = async (file: File | undefined) => {
    if (!file || busy) return;
    setNftUploading(true);
    setNftUploadError(null);
    try {
      const uploaded = await uploadImage(file);
      setNftAvatarUrl(uploaded.url);
      setNftMint(null);
      setResolvedMeta(null);
    } catch (e) {
      setNftUploadError(e instanceof Error ? e.message : "Tải ảnh NFT không thành công.");
    } finally {
      setNftUploading(false);
      if (nftFileRef.current) nftFileRef.current.value = "";
    }
  };

  const handleResolveNft = async () => {
    const trimmed = nftInput.trim();
    if (!trimmed) {
      setResolveError("Nhập địa chỉ mint Solana hoặc link Solscan / Tensor / Magic Eden.");
      return;
    }
    setResolving(true);
    setResolveError(null);
    try {
      const resolved = await onResolveNft(trimmed);
      setNftAvatarUrl(resolved.image_url);
      setNftMint(resolved.mint);
      setResolvedMeta({ name: resolved.name, collection: resolved.collection });
    } catch (e) {
      setResolveError(mapNftResolveError(e));
    } finally {
      setResolving(false);
    }
  };

  const submit = () => {
    setSubmitted(true);
    if (busy || avatarUrlError || nftUrlError || noteError) return;
    if (Object.keys(patch).length === 0) return onClose();
    void run(patch);
  };

  const displayName = personName(user);

  return (
    <DrawerFrame
      title="Sửa avatar / NFT"
      onClose={onClose}
      onSubmit={submit}
      saving={saving}
      closeDisabled={busy}
      submitDisabled={busy || Boolean(avatarUrlError || nftUrlError || noteError)}
      error={error}
    >
      <UserHeader user={user} />

      <section className="flex flex-col gap-4 rounded-lg border border-line-subtle bg-bg p-4">
        <div className="flex flex-col gap-0.5">
          <h3 className="type-label-s text-fg">Avatar thường</h3>
          <p className="type-micro text-dim">Ảnh mặt trước của thẻ thành viên và trang hồ sơ.</p>
        </div>

        <div className="flex items-center gap-4">
          <SquarePreview name={displayName} src={avatarUrl || null} />
          <div className="flex min-w-0 flex-1 flex-col items-start gap-2">
            <input
              ref={avatarFileRef}
              type="file"
              accept={ACCEPTED_TYPES}
              disabled={busy}
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(e) => void handleAvatarUpload(e.target.files?.[0])}
            />
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                size="s"
                disabled={busy}
                aria-busy={avatarUploading || undefined}
                icon={<UploadIcon size={16} />}
                onClick={() => avatarFileRef.current?.click()}
              >
                {avatarUploading ? "Đang tải…" : "Tải ảnh lên"}
              </Button>
              {avatarUrl.trim() && (
                <Button
                  variant="ghost"
                  size="s"
                  disabled={busy}
                  onClick={() => {
                    setAvatarUrl("");
                    setAvatarUploadError(null);
                  }}
                >
                  Xoá ảnh
                </Button>
              )}
            </div>
            {avatarUploadError && (
              <p role="alert" className="type-body-s text-danger">
                {avatarUploadError}
              </p>
            )}
          </div>
        </div>

        <Field
          label="Hoặc dán URL HTTPS"
          name="avatar_url"
          type="url"
          placeholder="https://…"
          value={avatarUrl}
          disabled={busy}
          error={submitted || avatarUrl ? avatarUrlError : undefined}
          onChange={(e) => {
            setAvatarUrl(e.target.value);
            setAvatarUploadError(null);
          }}
        />
      </section>

      <section className="flex flex-col gap-4 rounded-lg border border-line-subtle bg-bg p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <h3 className="type-label-s text-fg">Avatar NFT</h3>
            <p className="type-micro text-dim">Tự động lật 3D mỗi 10 giây và khi rê chuột vào thẻ thành viên.</p>
          </div>
          {nftAvatarUrl.trim() && (
            <Button
              variant="ghost"
              size="s"
              disabled={busy}
              onClick={() => {
                setNftAvatarUrl("");
                setNftMint(null);
                setResolvedMeta(null);
                setResolveError(null);
                setNftUploadError(null);
              }}
            >
              Xoá NFT
            </Button>
          )}
        </div>

        <div className="flex items-center gap-4">
          <SquarePreview name={displayName} src={nftAvatarUrl || null} badge="NFT" emptyLabel="Chưa có NFT" />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            {resolvedMeta?.name && <p className="type-label-s truncate text-fg">{resolvedMeta.name}</p>}
            {resolvedMeta?.collection && <p className="type-micro truncate text-soft">{resolvedMeta.collection}</p>}
            {nftMint ? (
              <p className="type-code truncate text-dim" title={nftMint}>
                Mint: {shortMint(nftMint)}
              </p>
            ) : nftAvatarUrl.trim() ? (
              <p className="type-micro text-dim">Ảnh NFT tải lên thủ công</p>
            ) : (
              <p className="type-body-s text-dim">Chưa gắn ảnh NFT. Thẻ thành viên sẽ hiển thị avatar thường cố định.</p>
            )}
          </div>
        </div>

        <div role="tablist" aria-label="Nguồn avatar NFT" className="grid grid-cols-2 gap-1 rounded-md border border-line-subtle bg-surface p-1">
          <button
            type="button"
            role="tab"
            aria-selected={nftTab === "onchain"}
            disabled={busy}
            onClick={() => setNftTab("onchain")}
            className={`type-label-s rounded px-3 py-1.5 transition-colors ${
              nftTab === "onchain" ? "bg-raised text-fg" : "text-soft hover:text-fg"
            }`}
          >
            Onchain (Solana)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={nftTab === "upload"}
            disabled={busy}
            onClick={() => setNftTab("upload")}
            className={`type-label-s rounded px-3 py-1.5 transition-colors ${
              nftTab === "upload" ? "bg-raised text-fg" : "text-soft hover:text-fg"
            }`}
          >
            Tải ảnh lên
          </button>
        </div>

        {nftTab === "onchain" ? (
          <div className="flex flex-col gap-3">
            <Field
              label="Địa chỉ Mint hoặc link NFT"
              name="nft_input"
              placeholder="Mint base58 hoặc link Solscan / Tensor / Magic Eden…"
              value={nftInput}
              disabled={busy}
              error={resolveError ?? undefined}
              onChange={(e) => {
                setNftInput(e.target.value);
                if (resolveError) setResolveError(null);
              }}
            />
            <div>
              <Button
                variant="secondary"
                size="s"
                disabled={busy}
                aria-busy={resolving || undefined}
                icon={<SparkleIcon size={16} />}
                onClick={() => void handleResolveNft()}
              >
                {resolving ? "Đang lấy…" : "Lấy ảnh onchain"}
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <input
              ref={nftFileRef}
              type="file"
              accept={ACCEPTED_TYPES}
              disabled={busy}
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(e) => void handleNftUpload(e.target.files?.[0])}
            />
            <div className="flex flex-col items-start gap-2">
              <Button
                variant="secondary"
                size="s"
                disabled={busy}
                aria-busy={nftUploading || undefined}
                icon={<UploadIcon size={16} />}
                onClick={() => nftFileRef.current?.click()}
              >
                {nftUploading ? "Đang tải…" : "Tải ảnh NFT lên"}
              </Button>
              {nftUploadError && (
                <p role="alert" className="type-body-s text-danger">
                  {nftUploadError}
                </p>
              )}
            </div>
            <Field
              label="Hoặc dán URL HTTPS"
              name="nft_avatar_url"
              type="url"
              placeholder="https://…"
              value={nftAvatarUrl}
              disabled={busy}
              error={submitted || nftAvatarUrl ? nftUrlError : undefined}
              onChange={(e) => {
                setNftAvatarUrl(e.target.value);
                setNftMint(null);
                setResolvedMeta(null);
                setNftUploadError(null);
              }}
            />
          </div>
        )}
      </section>

      <TextareaField
        label="Ghi chú (lưu vào audit log)"
        value={note}
        error={submitted ? noteError : undefined}
        maxLength={MAX_NOTE_LENGTH}
        disabled={busy}
        onChange={(e) => setNote(e.target.value)}
      />
    </DrawerFrame>
  );
}
