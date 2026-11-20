"use client";

import { AdminLink as Link, useAdminHref } from "@/components/admin/admin-link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { AlertCircleIcon, CheckIcon, ChevronDownIcon, ChevronRightIcon, PlusIcon, SparkleIcon, TrashIcon, UploadIcon, UserIcon, UsersIcon } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { TextareaField } from "@/components/ui/textarea-field";
import { Toast } from "@/components/ui/toast";
import { Toggle } from "@/components/ui/toggle";
import { formatBadgeDate } from "@/lib/profile/badges";
import { relativeTime } from "@/lib/admin/format";
import {
  BADGE_ICONS,
  BADGE_LIMITS,
  BADGE_TONE_LABELS,
  BADGE_TONES,
  CONDITION_LABELS,
  CONDITION_TYPES,
  badgesApi,
  draftFromBadge,
  emptyCondition,
  emptyDraft,
  hasErrors,
  iconSizeError,
  toBadgeInput,
  validateBadge,
  type AdminBadge,
  type BadgeDraft,
  type BadgeErrors,
  type BadgeMode,
  type ConditionDraft,
  type ConditionType,
} from "@/lib/admin/badges";
import { parseCourseSummaries, type CourseSummary } from "@/lib/academy/catalog";
import { apiFetch } from "@/lib/api/client";
import { ApiError } from "@/lib/api/errors";
import { uploadImage } from "@/lib/api/upload";
import { ACCEPTED_TYPES } from "@/lib/upload/rules";
import { BADGE_ICON_COMPONENTS, BadgeMedallion, TONE_BACKGROUND } from "./badge-medallion";
import { editHref, errorMessage } from "./badges-admin";

const api = badgesApi(apiFetch);

const ICON_LABELS = { award: "Huy chương", sparkle: "Ngôi sao lấp lánh", users: "Nhóm người", code: "Code", star: "Ngôi sao" } as const;

/** /admin/badges/edit?id=… : loads the badge, then the form. */
export function BadgeEditPage() {
  const params = useSearchParams();
  const badgeId = params.get("id") ?? "";
  const created = params.get("created") === "1";
  const [state, setState] = useState<{ key: string; badge: AdminBadge | null; error: string | null; missing: boolean } | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!badgeId) return;
    let alive = true;
    api.get(badgeId).then(
      (badge) => alive && setState({ key: badgeId, badge, error: null, missing: false }),
      (e: unknown) =>
        alive &&
        setState({ key: badgeId, badge: null, error: errorMessage(e), missing: e instanceof ApiError && e.status === 404 }),
    );
    return () => {
      alive = false;
    };
  }, [badgeId, nonce]);

  const current = state?.key === badgeId ? state : null;
  if (!badgeId || current?.missing) {
    return (
      <EditorShell crumb="Không tìm thấy" title="Không tìm thấy huy hiệu">
        <div className="flex flex-col items-start gap-3 rounded-lg border border-line-subtle bg-raised p-6">
          <p className="type-body-s text-soft">Huy hiệu này không có hoặc đã bị xoá.</p>
          <Link href="/admin/badges" className={buttonClass("secondary", "s")}>
            Về danh sách huy hiệu
          </Link>
        </div>
      </EditorShell>
    );
  }
  if (current?.error) {
    return (
      <EditorShell crumb="Lỗi" title="Sửa huy hiệu">
        <div role="alert" className="flex flex-col items-start gap-3 rounded-lg border border-danger/50 bg-danger/10 p-5">
          <p className="type-body-s text-fg">Không tải được huy hiệu: {current.error}</p>
          <Button variant="secondary" size="s" onClick={() => setNonce((n) => n + 1)}>
            Thử lại
          </Button>
        </div>
      </EditorShell>
    );
  }
  if (!current?.badge) {
    return (
      <EditorShell crumb="…" title="Sửa huy hiệu">
        <div aria-busy="true" aria-label="Đang tải huy hiệu" className="flex flex-col gap-4">
          <div className="h-[96px] animate-pulse rounded-lg bg-skeleton" />
          <div className="h-[46px] animate-pulse rounded-md bg-skeleton" />
          <div className="h-[112px] animate-pulse rounded-md bg-skeleton" />
        </div>
      </EditorShell>
    );
  }
  return <BadgeEditor key={current.badge.id} badge={current.badge} createdToast={created} />;
}

/** /admin/badges/new?mode=manual|auto */
export function BadgeCreatePage() {
  const params = useSearchParams();
  const mode: BadgeMode = params.get("mode") === "auto" ? "auto" : "manual";
  return <BadgeEditor key={mode} badge={null} initialMode={mode} />;
}

function EditorShell({ crumb, title, actions, children }: { crumb: string; title: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <>
      <nav aria-label="Vị trí" className="type-micro hidden items-center gap-2 text-dim lg:flex">
        <span>Admin</span>
        <ChevronRightIcon size={14} />
        <Link href="/admin/badges" className="transition-colors hover:text-fg">
          Huy hiệu
        </Link>
        <ChevronRightIcon size={14} />
        <span aria-current="page" className="max-w-[320px] truncate text-soft">
          {crumb}
        </span>
      </nav>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="type-h2 text-fg">{title}</h1>
        {actions && <div className="flex items-center gap-3 max-lg:hidden">{actions}</div>}
      </div>
      {children}
    </>
  );
}

function BadgeEditor({ badge, initialMode = "manual", createdToast = false }: { badge: AdminBadge | null; initialMode?: BadgeMode; createdToast?: boolean }) {
  const adminHref = useAdminHref();
  const router = useRouter();
  const [saved, setSaved] = useState<AdminBadge | null>(badge);
  const [draft, setDraft] = useState<BadgeDraft>(() => (badge ? draftFromBadge(badge) : emptyDraft(initialMode)));
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [toast, setToast] = useState<string | null>(createdToast ? "Đã tạo huy hiệu." : null);
  const [courses, setCourses] = useState<CourseSummary[] | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  // Unique per editor: Next keeps the previous route mounted (hidden), so a fixed id could clash.
  const formId = useId();

  // Drop "&created=1" so a reload does not repeat the toast.
  useEffect(() => {
    if (createdToast && badge) window.history.replaceState(window.history.state, "", editHref(badge));
  }, [createdToast, badge]);

  useEffect(() => {
    let alive = true;
    apiFetch<unknown>("/courses").then(
      (rows) => alive && setCourses(parseCourseSummaries(rows)),
      () => alive && setCourses([]),
    );
    return () => {
      alive = false;
    };
  }, []);

  const errors = validateBadge(draft);
  const shownErrors: BadgeErrors = submitted ? errors : {};
  const set = <K extends keyof BadgeDraft>(key: K, value: BadgeDraft[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const isNew = saved === null;

  const save = async () => {
    setSubmitted(true);
    setSaveError(null);
    if (hasErrors(errors)) {
      // Next frame: the error messages are in the DOM, focus the first invalid control.
      requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    setSaving(true);
    try {
      if (isNew) {
        const created = await api.create(toBadgeInput(draft));
        router.push(adminHref(`${editHref(created)}&created=1`));
        return;
      }
      const next = await api.update(saved.id, toBadgeInput(draft));
      setSaved(next);
      setDraft(draftFromBadge(next));
      setSubmitted(false);
      setToast("Đã lưu huy hiệu.");
    } catch (e) {
      setSaveError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!saved) return;
    setConfirmDelete(false);
    setSaveError(null);
    try {
      await api.remove(saved.id);
      router.push(adminHref("/admin/badges"));
    } catch (e) {
      setSaveError(
        e instanceof ApiError && e.code === "badge_has_holders" ? "Huy hiệu đã có người nhận: không xoá được. Bật “Ẩn huy hiệu” thay vì xoá." : errorMessage(e),
      );
    }
  };

  const canDelete = saved !== null && saved.holders_count === 0;
  const actions = (
    <>
      {isNew ? (
        <Link href="/admin/badges" className={buttonClass("ghost", "s")}>
          Huỷ
        </Link>
      ) : (
        <Button
          variant="danger"
          size="s"
          icon={<TrashIcon size={16} />}
          disabled={!canDelete}
          title={canDelete ? undefined : "Đã có người nhận: chỉ ẩn được"}
          onClick={() => setConfirmDelete(true)}
        >
          Xoá
        </Button>
      )}
      <Button type="submit" form={formId} size="s" icon={<CheckIcon size={16} />} disabled={saving} aria-busy={saving || undefined}>
        {saving ? "Đang lưu…" : isNew ? "Tạo huy hiệu" : "Lưu"}
      </Button>
    </>
  );

  return (
    <EditorShell crumb={isNew ? "Mới" : saved.name} title={isNew ? "Tạo huy hiệu" : "Sửa huy hiệu"} actions={actions}>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px] xl:items-start">
        <form
          id={formId}
          ref={formRef}
          noValidate
          className="flex min-w-0 flex-col gap-5 max-lg:pb-24"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          {saveError && (
            <div role="alert" className="flex items-start gap-3 rounded-lg border border-danger/50 bg-danger/10 p-4">
              <AlertCircleIcon className="mt-0.5 shrink-0 text-danger" />
              <p className="type-body-s flex-1 text-fg">Không lưu được: {saveError}</p>
            </div>
          )}
          {!isNew && saved.hidden && (
            <p className="type-body-s rounded-lg border border-line bg-raised p-4 text-soft">
              Huy hiệu đang ẩn: không ai được trao thêm, người đã có vẫn giữ.
            </p>
          )}

          <IconPicker draft={draft} set={set} />

          <Field
            label="Tên huy hiệu"
            value={draft.name}
            maxLength={BADGE_LIMITS.name + 10}
            error={shownErrors.name}
            onChange={(e) => set("name", e.target.value)}
            placeholder="VD: Anchor Rookie"
          />
          <TextareaField
            label="Mô tả (hiện trên hồ sơ)"
            value={draft.description}
            maxLength={BADGE_LIMITS.description + 20}
            error={shownErrors.description}
            helper={`${[...draft.description.trim()].length} / ${BADGE_LIMITS.description}`}
            onChange={(e) => set("description", e.target.value)}
          />

          <Panel title="Cách nhận">
            <ModeSwitch value={draft.mode} onChange={(mode) => setDraft((d) => ({ ...d, mode, conditions: mode === "auto" && d.conditions.length === 0 ? [emptyCondition()] : d.conditions }))} />
            {draft.mode === "auto" ? (
              <AutoConditions draft={draft} setDraft={setDraft} errors={shownErrors} courses={courses} eligible={saved?.eligible_count ?? null} />
            ) : (
              <>
                <p className="type-body-s text-soft">Chỉ admin trao hoặc thu hồi. Mỗi lần trao cần ghi chú lý do, lưu trong lịch sử.</p>
                <Field
                  label="Gợi ý ghi chú mặc định"
                  value={draft.default_note}
                  maxLength={BADGE_LIMITS.note + 10}
                  error={shownErrors.default_note}
                  onChange={(e) => set("default_note", e.target.value)}
                  placeholder="VD: Vào chung kết hackathon …"
                />
              </>
            )}
          </Panel>

          <div className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-5">
            <Toggle className="w-full flex-row-reverse justify-between" checked={draft.public} onChange={(v) => set("public", v)} label="Hiện huy hiệu trên trang công khai của thành viên" />
            <Toggle className="w-full flex-row-reverse justify-between" checked={draft.notify} onChange={(v) => set("notify", v)} label="Thông báo khi được trao" />
            <Toggle className="w-full flex-row-reverse justify-between" checked={draft.hidden} onChange={(v) => set("hidden", v)} label="Ẩn huy hiệu (không trao thêm, giữ của người đã có)" />
          </div>
        </form>

        <Preview draft={draft} saved={saved} />
      </div>

      {/* Mobile: actions stay reachable at the bottom (Figma 116:4350). */}
      <div className="fixed inset-x-0 bottom-0 z-20 flex items-center justify-between gap-3 border-t border-line-subtle bg-raised px-4 py-3 lg:hidden">
        {actions}
      </div>

      <Sheet open={confirmDelete} onClose={() => setConfirmDelete(false)} label="Xoá huy hiệu" variant="confirm">
        {confirmDelete && saved && (
          <div className="flex flex-col gap-3 p-6">
            <h2 className="type-h3 text-fg">Xoá “{saved.name}”?</h2>
            <p className="type-body-s text-soft">Chưa ai có huy hiệu này. Xoá xong không khôi phục được; thao tác được ghi vào audit log.</p>
            <div className="mt-3 flex justify-end gap-3">
              <Button variant="ghost" onClick={() => setConfirmDelete(false)} data-autofocus>
                Huỷ
              </Button>
              <Button variant="danger" icon={<TrashIcon size={16} />} onClick={() => void remove()}>
                Xoá
              </Button>
            </div>
          </div>
        )}
      </Sheet>
      <Toast message={toast} onDone={() => setToast(null)} />
    </EditorShell>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-4 rounded-lg border border-line bg-surface p-5">
      <legend className="sr-only">{title}</legend>
      <p aria-hidden="true" className="type-h4 text-fg">
        {title}
      </p>
      {children}
    </fieldset>
  );
}

function ModeSwitch({ value, onChange }: { value: BadgeMode; onChange: (m: BadgeMode) => void }) {
  const options: { mode: BadgeMode; label: string; short: string; icon: ReactNode }[] = [
    { mode: "auto", label: "Tự động theo điều kiện", short: "Tự động", icon: <SparkleIcon size={16} /> },
    { mode: "manual", label: "Admin trao thủ công", short: "Thủ công", icon: <UserIcon size={16} /> },
  ];
  return (
    <div role="radiogroup" aria-label="Cách nhận" className="grid grid-cols-2 gap-1 rounded-md border border-line-subtle bg-bg p-1">
      {options.map((o) => {
        const active = value === o.mode;
        return (
          <button
            key={o.mode}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.mode)}
            onKeyDown={(e) => {
              if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) {
                e.preventDefault();
                const next = o.mode === "auto" ? "manual" : "auto";
                onChange(next);
                (e.currentTarget.parentElement?.querySelector(`[data-mode="${next}"]`) as HTMLElement | null)?.focus();
              }
            }}
            data-mode={o.mode}
            tabIndex={active ? 0 : -1}
            className={`type-label-s flex items-center justify-center gap-2 rounded-sm px-3 py-2 transition-colors ${
              active ? "bg-surface-selected text-fg shadow-[inset_0_0_0_1px_var(--line)]" : "text-soft hover:text-fg"
            }`}
          >
            <span className={active ? "text-accent" : ""}>{o.icon}</span>
            <span className="md:hidden">{o.short}</span>
            <span className="max-md:hidden">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

function AutoConditions({
  draft,
  setDraft,
  errors,
  courses,
  eligible,
}: {
  draft: BadgeDraft;
  setDraft: React.Dispatch<React.SetStateAction<BadgeDraft>>;
  errors: BadgeErrors;
  courses: CourseSummary[] | null;
  eligible: number | null;
}) {
  const update = (i: number, next: ConditionDraft) => setDraft((d) => ({ ...d, conditions: d.conditions.map((c, j) => (j === i ? next : c)) }));
  const removeAt = (i: number) => setDraft((d) => ({ ...d, conditions: d.conditions.filter((_, j) => j !== i) }));
  const add = () => setDraft((d) => ({ ...d, conditions: [...d.conditions, emptyCondition("lessons_completed")] }));
  const full = draft.conditions.length >= BADGE_LIMITS.conditions;
  return (
    <>
      <ol className="flex flex-col gap-3">
        {draft.conditions.map((c, i) => (
          <ConditionRow
            key={i}
            index={i}
            condition={c}
            courses={courses}
            error={errors.condition?.[i]}
            onChange={(next) => update(i, next)}
            onRemove={draft.conditions.length > 1 ? () => removeAt(i) : undefined}
          />
        ))}
      </ol>
      {errors.conditions && (
        <p role="alert" className="type-body-s text-danger">
          {errors.conditions}
        </p>
      )}
      <button
        type="button"
        disabled={full}
        onClick={add}
        className="type-label-s flex items-center gap-2 rounded-md border border-dashed border-line px-3 py-[10px] text-soft transition-colors hover:border-accent hover:text-fg disabled:cursor-not-allowed disabled:text-disabled disabled:hover:border-line"
      >
        <PlusIcon size={16} />
        {full ? `Tối đa ${BADGE_LIMITS.conditions} điều kiện` : "Thêm điều kiện"}
      </button>
      <p className="type-micro text-dim">
        Điều kiện có: hoàn thành khoá, đạt test ≥ x%, hoàn thành N bài, tham gia được N ngày, có role. Hệ thống tự trao khi mọi điều kiện đúng.
      </p>
      <Toggle
        className="w-full flex-row-reverse justify-between"
        checked={draft.award_existing}
        onChange={(v) => setDraft((d) => ({ ...d, award_existing: v }))}
        label={`Trao cho cả người đã đủ điều kiện trước đây${eligible !== null ? ` (${eligible} người)` : ""}`}
      />
    </>
  );
}

const controlClass =
  "type-body-s h-10 w-full appearance-none rounded-md border bg-raised pr-9 pl-3 text-fg outline-none focus-visible:border-accent focus-visible:shadow-[0_0_0_2px_#02040b,0_0_0_4px_var(--yellow)]";

function ConditionRow({
  index,
  condition: c,
  courses,
  error,
  onChange,
  onRemove,
}: {
  index: number;
  condition: ConditionDraft;
  courses: CourseSummary[] | null;
  error?: string;
  onChange: (c: ConditionDraft) => void;
  onRemove?: () => void;
}) {
  const id = useId();
  const word = index === 0 ? "Khi" : "Và";
  const needsCourse = c.type === "course_completed" || c.type === "final_test_score";
  const invalid = error ? true : undefined;
  const describedBy = error ? `${id}-err` : undefined;
  const unit = c.type === "final_test_score" ? "%" : c.type === "lessons_completed" ? "bài" : "ngày";
  return (
    <li className="flex flex-col gap-2 rounded-md border border-line-subtle bg-bg p-3">
      <div className="flex flex-col gap-2 md:flex-row md:items-center">
        <span aria-hidden="true" className="type-label-s w-6 shrink-0 text-(--accent-text)">
          {word}
        </span>
        <Select
          label={`Điều kiện ${index + 1}`}
          value={c.type}
          className="md:w-[220px] md:shrink-0"
          onChange={(v) => onChange({ ...emptyCondition(v as ConditionType, c.course), role: c.role })}
        >
          {CONDITION_TYPES.map((t) => (
            <option key={t} value={t}>
              {CONDITION_LABELS[t]}
            </option>
          ))}
        </Select>
        {needsCourse && (
          <Select
            label={`Khoá học của điều kiện ${index + 1}`}
            value={c.course}
            invalid={invalid && !c.course}
            describedBy={describedBy}
            className="min-w-0 flex-1"
            onChange={(v) => onChange({ ...c, course: v })}
          >
            <option value="">{courses === null ? "Đang tải khoá học…" : "Chọn khoá học"}</option>
            {/* A course removed since the badge was made still shows as its slug. */}
            {c.course && courses && !courses.some((x) => x.slug === c.course) && <option value={c.course}>{c.course}</option>}
            {(courses ?? []).map((x) => (
              <option key={x.slug} value={x.slug}>
                {x.title}
              </option>
            ))}
          </Select>
        )}
        {c.type !== "course_completed" && c.type !== "has_role" && (
          <label className={`relative ${c.type === "final_test_score" ? "md:w-[110px]" : "min-w-0 flex-1"}`}>
            <span className="sr-only">
              {c.type === "final_test_score" ? "Điểm tối thiểu (%)" : c.type === "lessons_completed" ? "Số bài" : "Số ngày"} của điều kiện {index + 1}
            </span>
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={c.type === "final_test_score" ? 100 : c.type === "lessons_completed" ? BADGE_LIMITS.count : BADGE_LIMITS.days}
              step={1}
              value={c.value}
              aria-invalid={invalid}
              aria-describedby={describedBy}
              onChange={(e) => onChange({ ...c, value: e.target.value })}
              className={`${controlClass} pr-12 ${error ? "border-danger" : "border-line"}`}
            />
            <span aria-hidden="true" className="type-body-s pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-dim">
              {unit}
            </span>
          </label>
        )}
        {c.type === "has_role" && (
          <Select label={`Role của điều kiện ${index + 1}`} value={c.role} className="min-w-0 flex-1" onChange={(v) => onChange({ ...c, role: v === "mentor" ? "mentor" : "member" })}>
            <option value="member">Member</option>
            <option value="mentor">Mentor</option>
          </Select>
        )}
        {onRemove && (
          <button
            type="button"
            onClick={onRemove}
            aria-label={`Xoá điều kiện ${index + 1}`}
            className="flex self-end rounded-md p-2 text-soft transition-colors hover:bg-surface-hover hover:text-danger md:self-auto"
          >
            <TrashIcon size={16} />
          </button>
        )}
      </div>
      {error && (
        <p id={`${id}-err`} className="type-body-s text-danger md:pl-8">
          {error}
        </p>
      )}
    </li>
  );
}

function Select({
  label,
  value,
  onChange,
  invalid,
  describedBy,
  className = "",
  children,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  invalid?: boolean;
  describedBy?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <label className={`relative ${className}`}>
      <span className="sr-only">{label}</span>
      <select
        value={value}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        onChange={(e) => onChange(e.target.value)}
        className={`${controlClass} ${invalid ? "border-danger" : "border-line"}`}
      >
        {children}
      </select>
      <ChevronDownIcon size={16} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-soft" />
    </label>
  );
}

/** Upload zone, tone swatches and built-in icons (Figma "Tải icon lên"). */
function IconPicker({ draft, set }: { draft: BadgeDraft; set: <K extends keyof BadgeDraft>(key: K, value: BadgeDraft[K]) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      const size = await imageSize(file);
      const sizeError = size ? iconSizeError(size.width, size.height) : null;
      if (sizeError) throw new Error(sizeError);
      const uploaded = await uploadImage(file);
      set("icon_url", uploaded.url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Tải icon lên không thành công.");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <div className="flex flex-col gap-4 md:flex-row md:items-stretch md:gap-4">
      <span className={`self-center ${busy ? "animate-pulse" : ""}`}>
        <BadgeMedallion icon={draft.icon} iconUrl={draft.icon_url} tone={draft.tone} size={88} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-line px-4 py-4">
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPTED_TYPES}
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => void pick(e.target.files?.[0])}
        />
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            disabled={busy}
            aria-busy={busy || undefined}
            onClick={() => inputRef.current?.click()}
            className="type-micro flex items-center gap-2 rounded-sm px-2 py-1 text-soft transition-colors hover:text-fg"
          >
            <UploadIcon size={16} />
            {busy ? "Đang tải lên…" : "Tải icon lên · PNG/WebP vuông ≥ 256px"}
          </button>
          {draft.icon_url && !busy && (
            <Button variant="ghost" size="s" onClick={() => set("icon_url", null)}>
              Bỏ ảnh
            </Button>
          )}
        </div>
        {error && (
          <p role="alert" className="type-body-s text-danger">
            {error}
          </p>
        )}
        <div role="radiogroup" aria-label="Tông màu" className="flex items-center gap-2">
          {BADGE_TONES.map((t) => (
            <Swatch key={t} checked={draft.tone === t} label={BADGE_TONE_LABELS[t]} onSelect={() => set("tone", t)} background={TONE_BACKGROUND[t]} />
          ))}
        </div>
        {!draft.icon_url && (
          <div role="radiogroup" aria-label="Icon có sẵn" className="flex items-center gap-1">
            {BADGE_ICONS.map((icon) => {
              const Icon = BADGE_ICON_COMPONENTS[icon];
              const checked = draft.icon === icon;
              return (
                <button
                  key={icon}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  aria-label={ICON_LABELS[icon]}
                  onClick={() => set("icon", icon)}
                  className={`flex rounded-md border p-[6px] transition-colors ${checked ? "border-accent text-accent" : "border-transparent text-soft hover:text-fg"}`}
                >
                  <Icon size={16} />
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function Swatch({ checked, label, onSelect, background }: { checked: boolean; label: string; onSelect: () => void; background: string }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      aria-label={label}
      onClick={onSelect}
      className={`flex size-[22px] items-center justify-center rounded-full border-2 transition-colors ${checked ? "border-accent" : "border-transparent hover:border-line-strong"}`}
    >
      <span aria-hidden="true" style={{ background }} className="size-[16px] rounded-full" />
    </button>
  );
}

/** Natural size of an image file; null when the browser cannot decode it (the server decides). */
async function imageSize(file: File): Promise<{ width: number; height: number } | null> {
  if (typeof createImageBitmap !== "function") return null;
  try {
    const bitmap = await createImageBitmap(file);
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return size;
  } catch {
    return null;
  }
}

/** Figma "Xem trước trên hồ sơ": the profile tile as it will look, plus holder stats. */
function Preview({ draft, saved }: { draft: BadgeDraft; saved: AdminBadge | null }) {
  const today = useMemo(() => formatBadgeDate(new Date().toISOString()), []);
  return (
    <aside aria-label="Xem trước trên hồ sơ" className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-5 max-xl:hidden">
      <p className="type-h4 text-fg">Xem trước trên hồ sơ</p>
      <div className="flex flex-col items-center gap-3 rounded-lg border border-line-subtle bg-bg px-4 py-5 text-center">
        <BadgeMedallion icon={draft.icon} iconUrl={draft.icon_url} tone={draft.tone} size={72} />
        <p className="type-body-m font-medium text-fg">{draft.name.trim() || "Tên huy hiệu"}</p>
        {draft.description.trim() && <p className="type-body-s text-soft">{draft.description.trim()}</p>}
        <p className="type-micro text-dim">Nhận ngày {today}</p>
      </div>
      {saved ? (
        <p className="type-micro flex items-start gap-2 text-dim">
          <UsersIcon size={14} className="mt-[2px] shrink-0" />
          <span>
            {saved.holders_count} người đã có
            {saved.last_awarded_at && ` · gần nhất ${relativeTime(saved.last_awarded_at).toLowerCase()}`}
          </span>
        </p>
      ) : (
        <p className="type-micro text-dim">Chưa ai có huy hiệu này.</p>
      )}
      {!draft.public && <p className="type-body-s text-soft">Không hiện trên trang công khai; chỉ chủ hồ sơ thấy.</p>}
      {saved && (
        <Link href={`/admin/badges/history?badge=${encodeURIComponent(saved.id)}&range=all`} className={buttonClass("ghost", "s", "self-start")}>
          Xem lịch sử trao
          <UsersIcon size={16} />
        </Link>
      )}
    </aside>
  );
}
