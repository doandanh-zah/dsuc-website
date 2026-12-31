"use client";

import { Fragment, useCallback, useEffect, useState, type ReactNode } from "react";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import {
  AlertCircleIcon,
  ClockIcon,
  CloseIcon,
  MailIcon,
  PencilIcon,
  TrashIcon,
} from "@/components/ui/icons";
import { SelectField } from "@/components/ui/select-field";
import { Sheet } from "@/components/ui/sheet";
import { TextareaField } from "@/components/ui/textarea-field";
import { Toast } from "@/components/ui/toast";
import {
  EMAIL_AUDIENCES,
  EMAIL_AUDIENCE_LABELS,
  EMAIL_BROADCAST_KIND_LABELS,
  EMAIL_STATUS_LABELS,
  MAX_EMAIL_BODY,
  MAX_EMAIL_CTA_LABEL,
  MAX_EMAIL_CTA_URL,
  MAX_EMAIL_SUBJECT,
  adminEmailsApi,
  defaultScheduledDateTimeLocal,
  emailErrorMessage,
  formatScheduledAt,
  formatScheduledShort,
  fromDateTimeLocalValue,
  schedulePresetDateTimeLocal,
  toDateTimeLocalValue,
  validateScheduledAt,
  type EmailAudience,
  type EmailBroadcast,
  type EmailBroadcastStatus,
  type SchedulePreset,
} from "@/lib/admin/emails";
import { departmentName, departmentOptions, departmentsApi, type Department } from "@/lib/admin/departments";
import { formatDateTime } from "@/lib/admin/format";
import { apiFetch } from "@/lib/api/client";

const emailsApi = adminEmailsApi(apiFetch);
const deptsApi = departmentsApi(apiFetch);

const STATUS_BADGE_STYLES: Record<EmailBroadcastStatus, string> = {
  scheduled: "bg-accent/15 text-accent",
  queued: "bg-warning/15 text-(--warning-text)",
  processing: "bg-warning/15 text-(--warning-text)",
  accepted: "bg-success/12 text-(--success-text)",
  sent: "bg-success/12 text-(--success-text)",
  partial: "bg-warning/15 text-(--warning-text)",
  failed: "bg-danger/15 text-danger",
  cancelled: "border border-line-subtle bg-surface text-dim",
};

const HISTORY_STATUS_FILTER_OPTIONS: { value: "" | EmailBroadcastStatus; label: string }[] = [
  { value: "", label: "Tất cả trạng thái" },
  { value: "scheduled", label: "Đã hẹn lịch" },
  { value: "queued", label: "Đang chờ gửi" },
  { value: "processing", label: "Đang gửi" },
  { value: "sent", label: "Đã gửi" },
  { value: "partial", label: "Gửi một phần" },
  { value: "failed", label: "Thất bại" },
  { value: "cancelled", label: "Đã huỷ" },
];

const SCHEDULE_PRESETS: { key: SchedulePreset; label: string }[] = [
  { key: "plus_1h", label: "+1 giờ" },
  { key: "tonight_20", label: "Tối nay 20:00" },
  { key: "tomorrow_09", label: "Sáng mai 09:00" },
];

type FormErrors = {
  subject?: string;
  body_markdown?: string;
  cta_label?: string;
  cta_url?: string;
  department_key?: string;
  scheduled_at?: string;
};

type DeliveryMode = "now" | "schedule";

/** Safe pure-React inline markdown renderer (bold, italic, https links). No raw HTML. */
function renderInlineMarkdown(line: string): ReactNode[] {
  const tokens: ReactNode[] = [];
  const pattern = /(\*\*[^*\n]+\*\*|\*[^*\n]+\*|\[[^\]\n]+\]\(https:\/\/[^\s)]+\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = pattern.exec(line)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(line.slice(lastIndex, match.index));
    }
    const raw = match[0];
    if (raw.startsWith("**") && raw.endsWith("**")) {
      tokens.push(
        <strong key={key++} className="font-semibold text-fg">
          {raw.slice(2, -2)}
        </strong>,
      );
    } else if (raw.startsWith("*") && raw.endsWith("*")) {
      tokens.push(
        <em key={key++} className="italic">
          {raw.slice(1, -1)}
        </em>,
      );
    } else {
      const linkMatch = /^\[([^\]\n]+)\]\((https:\/\/[^\s)]+)\)$/.exec(raw);
      if (linkMatch) {
        tokens.push(
          <a
            key={key++}
            href={linkMatch[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="text-link underline underline-offset-4 hover:text-accent"
          >
            {linkMatch[1]}
          </a>,
        );
      } else {
        tokens.push(raw);
      }
    }
    lastIndex = pattern.lastIndex;
  }
  if (lastIndex < line.length) {
    tokens.push(line.slice(lastIndex));
  }
  return tokens;
}

function MarkdownPreview({ source, ctaLabel, ctaUrl }: { source: string; ctaLabel: string; ctaUrl: string }) {
  const trimmed = source.trim();
  if (!trimmed) {
    return <p className="type-body-s text-dim">Nhập nội dung Markdown để xem trước.</p>;
  }

  const blocks = trimmed.split(/\n{2,}/);
  const safeCtaUrl = /^https:\/\//i.test(ctaUrl.trim()) ? ctaUrl.trim() : null;

  return (
    <div className="flex flex-col gap-3 rounded-md border border-line-subtle bg-surface p-4 text-soft">
      {blocks.map((block, bi) => {
        const lines = block.split("\n").map((l) => l.trimEnd());
        const isList = lines.every((l) => /^[-*]\s+/.test(l.trim()));
        if (isList) {
          return (
            <ul key={bi} className="type-body-m list-disc space-y-1 pl-5">
              {lines.map((l, li) => (
                <li key={li}>{renderInlineMarkdown(l.trim().replace(/^[-*]\s+/, ""))}</li>
              ))}
            </ul>
          );
        }
        return (
          <p key={bi} className="type-body-m whitespace-pre-wrap">
            {lines.map((l, li) => (
              <Fragment key={li}>
                {li > 0 && <br />}
                {renderInlineMarkdown(l)}
              </Fragment>
            ))}
          </p>
        );
      })}
      {ctaLabel.trim() && safeCtaUrl && (
        <div className="pt-2">
          <a
            href={safeCtaUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="type-label-s inline-flex items-center rounded-sm bg-accent px-4 py-2 text-on-accent"
          >
            {ctaLabel.trim()}
          </a>
        </div>
      )}
    </div>
  );
}

function StatusPill({ status }: { status: EmailBroadcastStatus }) {
  return (
    <span className={`type-micro inline-flex items-center rounded-sm px-2 py-0.5 ${STATUS_BADGE_STYLES[status]}`}>
      {EMAIL_STATUS_LABELS[status]}
    </span>
  );
}

function audienceSummary(audience: EmailAudience, deptKey: string | null, departments: readonly Department[]): string {
  if (audience === "department") {
    const name = departmentName(departments, deptKey);
    return name ? `Ban ${name}` : EMAIL_AUDIENCE_LABELS.department;
  }
  return EMAIL_AUDIENCE_LABELS[audience];
}

function validateEmailFields(input: {
  subject: string;
  bodyMarkdown: string;
  ctaLabel: string;
  ctaUrl: string;
  audience: EmailAudience;
  departmentKey: string;
  requireSchedule: boolean;
  scheduledLocal: string;
}): FormErrors {
  const next: FormErrors = {};
  const subj = input.subject.trim();
  const body = input.bodyMarkdown.trim();
  const label = input.ctaLabel.trim();
  const url = input.ctaUrl.trim();

  if (!subj) next.subject = "Nhập tiêu đề email.";
  else if (subj.length > MAX_EMAIL_SUBJECT) next.subject = `Tiêu đề tối đa ${MAX_EMAIL_SUBJECT} ký tự.`;

  if (!body) next.body_markdown = "Nhập nội dung email.";
  else if (body.length > MAX_EMAIL_BODY) next.body_markdown = `Nội dung tối đa ${MAX_EMAIL_BODY} ký tự.`;

  if (label && !url) next.cta_url = "Nhập link CTA khi đã điền nhãn nút.";
  if (url && !label) next.cta_label = "Nhập nhãn nút CTA khi đã điền link.";
  if (label.length > MAX_EMAIL_CTA_LABEL) next.cta_label = `Nhãn nút tối đa ${MAX_EMAIL_CTA_LABEL} ký tự.`;
  if (url) {
    if (url.length > MAX_EMAIL_CTA_URL) next.cta_url = `Link CTA tối đa ${MAX_EMAIL_CTA_URL} ký tự.`;
    else if (!/^https:\/\//i.test(url)) next.cta_url = "Link CTA phải bắt đầu bằng https://";
  }

  if (input.audience === "department" && !input.departmentKey) {
    next.department_key = "Chọn ban nhận email.";
  }

  if (input.requireSchedule) {
    const scheduleErr = validateScheduledAt(input.scheduledLocal);
    if (scheduleErr) next.scheduled_at = scheduleErr;
  }

  return next;
}

export function EmailsAdmin() {
  const [configured, setConfigured] = useState<boolean>(true);
  const [fromEmail, setFromEmail] = useState<string>("");
  const [items, setItems] = useState<EmailBroadcast[]>([]);
  const [scheduledItems, setScheduledItems] = useState<EmailBroadcast[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<"" | EmailBroadcastStatus>("");
  const [departments, setDepartments] = useState<Department[]>([]);

  const [loading, setLoading] = useState(true);
  const [filtering, setFiltering] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  // Compose form state
  const [subject, setSubject] = useState("");
  const [bodyMarkdown, setBodyMarkdown] = useState("");
  const [showPreview, setShowPreview] = useState(false);
  const [ctaLabel, setCtaLabel] = useState("");
  const [ctaUrl, setCtaUrl] = useState("");
  const [audience, setAudience] = useState<EmailAudience>("all");
  const [departmentKey, setDepartmentKey] = useState("");
  const [deliveryMode, setDeliveryMode] = useState<DeliveryMode>("now");
  const [scheduledLocal, setScheduledLocal] = useState("");
  const [errors, setErrors] = useState<FormErrors>({});
  const [actionError, setActionError] = useState<string | null>(null);

  // Audience preview state keyed by request target so loading is derived without synchronous setState in useEffect
  const [previewState, setPreviewState] = useState<{
    key: string;
    count: number | null;
    error: string | null;
  } | null>(null);

  // Submission & confirmation state
  const [busy, setBusy] = useState<"test" | "broadcast" | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Edit scheduled broadcast state
  const [editing, setEditing] = useState<EmailBroadcast | null>(null);
  const [editSubject, setEditSubject] = useState("");
  const [editBody, setEditBody] = useState("");
  const [editCtaLabel, setEditCtaLabel] = useState("");
  const [editCtaUrl, setEditCtaUrl] = useState("");
  const [editAudience, setEditAudience] = useState<EmailAudience>("all");
  const [editDepartmentKey, setEditDepartmentKey] = useState("");
  const [editScheduledLocal, setEditScheduledLocal] = useState("");
  const [editErrors, setEditErrors] = useState<FormErrors>({});
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // Cancel scheduled broadcast state
  const [cancelling, setCancelling] = useState<EmailBroadcast | null>(null);
  const [cancellingBusy, setCancellingBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      emailsApi.list({ signal: controller.signal }),
      emailsApi.list({ status: "scheduled", limit: 50, signal: controller.signal }).catch(() => null),
      deptsApi.list(controller.signal).catch(() => [] as Department[]),
    ]).then(
      ([page, scheduledPage, depts]) => {
        if (controller.signal.aborted) return;
        setConfigured(page.configured);
        setFromEmail(page.from_email);
        setItems(page.items);
        setNextCursor(page.next_cursor);
        setScheduledItems(
          scheduledPage ? scheduledPage.items : page.items.filter((row) => row.status === "scheduled"),
        );
        setDepartments(depts);
        setLoadError(null);
        setLoading(false);
      },
      (err: unknown) => {
        if (controller.signal.aborted) return;
        setLoadError(emailErrorMessage(err));
        setLoading(false);
      },
    );
    return () => controller.abort();
  }, [reloadNonce]);

  const onRetryLoad = useCallback(() => {
    setLoading(true);
    setLoadError(null);
    setReloadNonce((n) => n + 1);
  }, []);

  const previewKey =
    audience === "department"
      ? departmentKey
        ? `department:${departmentKey}`
        : null
      : audience;

  // Refresh audience recipient count whenever audience or department_key changes
  useEffect(() => {
    if (!previewKey) return;
    const controller = new AbortController();
    emailsApi
      .preview(
        { audience, department_key: audience === "department" ? departmentKey : null },
        controller.signal,
      )
      .then(
        (res) => {
          if (controller.signal.aborted) return;
          setPreviewState({ key: previewKey, count: res.recipient_count, error: null });
          setConfigured(res.configured);
        },
        (err: unknown) => {
          if (controller.signal.aborted) return;
          setPreviewState({ key: previewKey, count: null, error: emailErrorMessage(err) });
        },
      );
    return () => controller.abort();
  }, [previewKey, audience, departmentKey]);

  const previewLoading = previewKey !== null && previewState?.key !== previewKey;
  const previewCount = previewKey !== null && previewState?.key === previewKey ? previewState.count : null;
  const previewError = previewKey !== null && previewState?.key === previewKey ? previewState.error : null;

  const refreshLists = useCallback(async (activeFilter: "" | EmailBroadcastStatus) => {
    try {
      const [page, scheduledPage] = await Promise.all([
        emailsApi.list(activeFilter ? { status: activeFilter } : undefined),
        emailsApi.list({ status: "scheduled", limit: 50 }).catch(() => null),
      ]);
      setConfigured(page.configured);
      setFromEmail(page.from_email);
      setItems(page.items);
      setNextCursor(page.next_cursor);
      setScheduledItems(
        scheduledPage ? scheduledPage.items : page.items.filter((row) => row.status === "scheduled"),
      );
    } catch {
      // Keep current lists if background refresh fails
    }
  }, []);

  const onStatusFilterChange = async (nextStatus: "" | EmailBroadcastStatus) => {
    setStatusFilter(nextStatus);
    setFiltering(true);
    setActionError(null);
    try {
      const page = await emailsApi.list(nextStatus ? { status: nextStatus } : undefined);
      setItems(page.items);
      setNextCursor(page.next_cursor);
    } catch (err) {
      setActionError(emailErrorMessage(err));
    } finally {
      setFiltering(false);
    }
  };

  const onLoadMore = async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    setActionError(null);
    try {
      const page = await emailsApi.list({
        cursor: nextCursor,
        ...(statusFilter ? { status: statusFilter } : {}),
      });
      setItems((prev) => {
        const seen = new Set(prev.map((row) => row.id));
        return [...prev, ...page.items.filter((row) => !seen.has(row.id))];
      });
      setNextCursor(page.next_cursor);
    } catch (err) {
      setActionError(emailErrorMessage(err));
    } finally {
      setLoadingMore(false);
    }
  };

  const onSwitchDeliveryMode = (mode: DeliveryMode) => {
    setDeliveryMode(mode);
    setErrors((prev) => ({ ...prev, scheduled_at: undefined }));
    if (mode === "schedule" && !scheduledLocal) {
      setScheduledLocal(defaultScheduledDateTimeLocal());
    }
  };

  const onTestSend = async () => {
    setActionError(null);
    const found = validateEmailFields({
      subject,
      bodyMarkdown,
      ctaLabel,
      ctaUrl,
      audience,
      departmentKey,
      requireSchedule: false,
      scheduledLocal,
    });
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setBusy("test");
    try {
      const res = await emailsApi.send({
        subject,
        body_markdown: bodyMarkdown,
        cta_label: ctaLabel || null,
        cta_url: ctaUrl || null,
        audience,
        department_key: audience === "department" ? departmentKey : null,
        test_only: true,
      });
      setToast(res.sent_to ? `Đã gửi email thử tới ${res.sent_to}` : "Đã gửi email thử.");
    } catch (err) {
      setActionError(emailErrorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const onRequestBroadcast = () => {
    setActionError(null);
    const found = validateEmailFields({
      subject,
      bodyMarkdown,
      ctaLabel,
      ctaUrl,
      audience,
      departmentKey,
      requireSchedule: deliveryMode === "schedule",
      scheduledLocal,
    });
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setConfirmOpen(true);
  };

  const onConfirmBroadcast = async () => {
    setBusy("broadcast");
    setActionError(null);
    const scheduledIso = deliveryMode === "schedule" ? fromDateTimeLocalValue(scheduledLocal) : null;
    try {
      const res = await emailsApi.send({
        subject,
        body_markdown: bodyMarkdown,
        cta_label: ctaLabel || null,
        cta_url: ctaUrl || null,
        audience,
        department_key: audience === "department" ? departmentKey : null,
        test_only: false,
        ...(scheduledIso ? { scheduled_at: scheduledIso } : {}),
      });
      setConfirmOpen(false);
      if (deliveryMode === "schedule") {
        const at = res.broadcast?.scheduled_at ?? scheduledIso;
        setToast(at ? `Đã hẹn lịch gửi email lúc ${formatScheduledAt(at)}` : "Đã hẹn lịch gửi email.");
      } else if (res.broadcast) {
        setToast(`Đã gửi ${res.broadcast.sent_count}/${res.broadcast.recipient_count} email`);
      } else {
        setToast("Đã gửi email hàng loạt.");
      }
      await refreshLists(statusFilter);
    } catch (err) {
      setConfirmOpen(false);
      setActionError(emailErrorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const openEditSheet = (row: EmailBroadcast) => {
    setEditing(row);
    setEditSubject(row.subject);
    setEditBody(row.body_markdown);
    setEditCtaLabel(row.cta_label ?? "");
    setEditCtaUrl(row.cta_url ?? "");
    setEditAudience(row.audience);
    setEditDepartmentKey(row.department_key ?? "");
    setEditScheduledLocal(row.scheduled_at ? toDateTimeLocalValue(row.scheduled_at) : defaultScheduledDateTimeLocal());
    setEditErrors({});
    setEditError(null);
  };

  const onSaveEdit = async () => {
    if (!editing || savingEdit) return;
    setEditError(null);
    const found = validateEmailFields({
      subject: editSubject,
      bodyMarkdown: editBody,
      ctaLabel: editCtaLabel,
      ctaUrl: editCtaUrl,
      audience: editAudience,
      departmentKey: editDepartmentKey,
      requireSchedule: true,
      scheduledLocal: editScheduledLocal,
    });
    setEditErrors(found);
    if (Object.keys(found).length > 0) return;

    const scheduledIso = fromDateTimeLocalValue(editScheduledLocal);
    if (!scheduledIso) {
      setEditErrors({ scheduled_at: "Thời gian hẹn lịch không hợp lệ." });
      return;
    }

    setSavingEdit(true);
    try {
      const updated = await emailsApi.update(editing.id, {
        subject: editSubject,
        body_markdown: editBody,
        cta_label: editCtaLabel || null,
        cta_url: editCtaUrl || null,
        audience: editAudience,
        department_key: editAudience === "department" ? editDepartmentKey : null,
        scheduled_at: scheduledIso,
      });
      setEditing(null);
      setToast(
        updated.scheduled_at
          ? `Đã cập nhật lịch gửi email lúc ${formatScheduledAt(updated.scheduled_at)}`
          : "Đã cập nhật lịch gửi email.",
      );
      await refreshLists(statusFilter);
    } catch (err) {
      setEditError(emailErrorMessage(err));
    } finally {
      setSavingEdit(false);
    }
  };

  const onConfirmCancel = async () => {
    if (!cancelling || cancellingBusy) return;
    setCancellingBusy(true);
    setActionError(null);
    try {
      await emailsApi.cancel(cancelling.id);
      setCancelling(null);
      setToast("Đã huỷ lịch gửi email.");
      await refreshLists(statusFilter);
    } catch (err) {
      setCancelling(null);
      setActionError(emailErrorMessage(err));
    } finally {
      setCancellingBusy(false);
    }
  };

  const sendDisabled = !configured || busy !== null;
  const deptOpts = departmentOptions(departments);
  const selectedAudienceLabel = audienceSummary(audience, departmentKey || null, departments);
  const pendingScheduledIso = deliveryMode === "schedule" ? fromDateTimeLocalValue(scheduledLocal) : null;

  return (
    <>
      <AdminPageHeader
        title="Gửi email"
        description="Gửi thông báo hàng loạt hoặc hẹn lịch gửi qua Resend tới thành viên DSUC và xem lịch sử các đợt gửi."
      />

      {/* Config status banner */}
      {!loading && !configured && (
        <div
          role="alert"
          className="type-body-s flex items-start gap-3 rounded-lg border border-warning/50 bg-warning/15 px-4 py-3 text-(--warning-text)"
        >
          <AlertCircleIcon className="mt-0.5 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">Chưa cấu hình Resend (RESEND_API_KEY) trên server</p>
            <p className="mt-0.5 text-soft">
              Các nút gửi email đang bị khoá. Bạn vẫn có thể xem lịch sử gửi và kiểm tra số người nhận dự kiến.
            </p>
          </div>
        </div>
      )}

      {fromEmail && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line-subtle bg-raised px-4 py-3">
          <div className="flex items-center gap-2 text-soft">
            <MailIcon size={16} className="text-accent" />
            <span className="type-label-s">Địa chỉ gửi (From):</span>
            <span className="type-mono-s text-fg">{fromEmail}</span>
          </div>
          <span
            className={`type-micro inline-flex items-center rounded-sm px-2 py-0.5 ${
              configured ? "bg-success/12 text-(--success-text)" : "bg-warning/15 text-(--warning-text)"
            }`}
          >
            {configured ? "Resend sẵn sàng" : "Chưa cấu hình"}
          </span>
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="type-body-s flex items-start gap-3 rounded-md border border-danger/50 bg-danger/10 px-4 py-3 text-danger"
        >
          <AlertCircleIcon className="mt-0.5 shrink-0" />
          <p className="min-w-0 flex-1">{actionError}</p>
          <button
            type="button"
            onClick={() => setActionError(null)}
            aria-label="Đóng thông báo lỗi"
            className="flex rounded-sm"
          >
            <CloseIcon size={16} />
          </button>
        </div>
      )}

      {/* Compose form */}
      <section aria-labelledby="compose-email-title" className="flex flex-col gap-5 rounded-lg border border-line-subtle bg-raised p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="compose-email-title" className="type-h4 text-fg">
            Soạn email thông báo
          </h2>
          <div className="flex items-center gap-2">
            {previewLoading ? (
              <span className="type-micro rounded-sm border border-line-subtle bg-surface px-2.5 py-1 text-dim">
                Đang tính người nhận…
              </span>
            ) : previewError ? (
              <span className="type-micro rounded-sm border border-danger/40 bg-danger/10 px-2.5 py-1 text-danger">
                {previewError}
              </span>
            ) : previewCount !== null ? (
              <span
                data-testid="recipient-preview-badge"
                className="type-micro rounded-sm border border-line bg-surface px-2.5 py-1 text-fg"
              >
                Dự kiến gửi tới {previewCount} người có email
              </span>
            ) : null}
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <SelectField
            label="Nhóm người nhận"
            value={audience}
            onChange={(e) => {
              const next = e.target.value as EmailAudience;
              setAudience(next);
              setErrors((prev) => ({ ...prev, department_key: undefined }));
              if (next === "department" && !departmentKey && departments.length > 0) {
                setDepartmentKey(departments[0].key);
              }
            }}
            options={EMAIL_AUDIENCES.map((a) => ({ value: a, label: EMAIL_AUDIENCE_LABELS[a] }))}
          />

          {audience === "department" && (
            <SelectField
              label="Chọn Ban"
              value={departmentKey}
              onChange={(e) => {
                setDepartmentKey(e.target.value);
                setErrors((prev) => ({ ...prev, department_key: undefined }));
              }}
              options={deptOpts}
              placeholder="Chọn ban"
              error={errors.department_key}
            />
          )}
        </div>

        <Field
          label="Tiêu đề"
          value={subject}
          onChange={(e) => {
            setSubject(e.target.value);
            if (errors.subject) setErrors((prev) => ({ ...prev, subject: undefined }));
          }}
          maxLength={MAX_EMAIL_SUBJECT}
          placeholder="Ví dụ: Lịch Workshop Solana cuối tuần này"
          helper={`${subject.length}/${MAX_EMAIL_SUBJECT}`}
          error={errors.subject}
        />

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-3">
            <span className="type-label-s text-soft">Nội dung (Markdown)</span>
            <button
              type="button"
              onClick={() => setShowPreview((v) => !v)}
              className="type-micro rounded-sm border border-line px-2.5 py-1 text-soft transition-colors hover:border-accent hover:text-fg"
            >
              {showPreview ? "Soạn thảo" : "Xem trước"}
            </button>
          </div>

          {showPreview ? (
            <MarkdownPreview source={bodyMarkdown} ctaLabel={ctaLabel} ctaUrl={ctaUrl} />
          ) : (
            <TextareaField
              label="Nội dung email"
              aria-label="Nội dung email"
              value={bodyMarkdown}
              onChange={(e) => {
                setBodyMarkdown(e.target.value);
                if (errors.body_markdown) setErrors((prev) => ({ ...prev, body_markdown: undefined }));
              }}
              rows={6}
              maxLength={MAX_EMAIL_BODY}
              placeholder="Chào các bạn,&#10;&#10;Nội dung thông báo..."
              helper="Hỗ trợ Markdown cơ bản: đoạn văn, **in đậm**, *in nghiêng*, danh sách (- mục), link [nhãn](https://...)."
              error={errors.body_markdown}
              className="[&>label]:sr-only [&>textarea]:min-h-[160px]"
            />
          )}
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <Field
            label="Nhãn nút CTA (tuỳ chọn)"
            value={ctaLabel}
            onChange={(e) => {
              setCtaLabel(e.target.value);
              if (errors.cta_label) setErrors((prev) => ({ ...prev, cta_label: undefined }));
            }}
            maxLength={MAX_EMAIL_CTA_LABEL}
            placeholder="Ví dụ: Đăng ký ngay"
            error={errors.cta_label}
          />
          <Field
            label="Link CTA (https://, tuỳ chọn)"
            value={ctaUrl}
            onChange={(e) => {
              setCtaUrl(e.target.value);
              if (errors.cta_url) setErrors((prev) => ({ ...prev, cta_url: undefined }));
            }}
            maxLength={MAX_EMAIL_CTA_URL}
            placeholder="https://dsuc.website/events"
            spellCheck={false}
            error={errors.cta_url}
          />
        </div>

        {/* Send now vs Schedule toggle */}
        <div className="flex flex-col gap-3 rounded-md border border-line-subtle bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="type-label-s text-soft">Thời điểm gửi</span>
            <div
              role="group"
              aria-label="Chọn thời điểm gửi email"
              className="inline-flex rounded-md border border-line-subtle bg-raised p-0.5"
            >
              <button
                type="button"
                aria-pressed={deliveryMode === "now"}
                onClick={() => onSwitchDeliveryMode("now")}
                className={`type-label-s rounded-sm px-3 py-1.5 transition-colors ${
                  deliveryMode === "now"
                    ? "bg-accent text-on-accent"
                    : "text-soft hover:text-fg"
                }`}
              >
                Gửi ngay
              </button>
              <button
                type="button"
                aria-pressed={deliveryMode === "schedule"}
                onClick={() => onSwitchDeliveryMode("schedule")}
                className={`type-label-s inline-flex items-center gap-1.5 rounded-sm px-3 py-1.5 transition-colors ${
                  deliveryMode === "schedule"
                    ? "bg-accent text-on-accent"
                    : "text-soft hover:text-fg"
                }`}
              >
                <ClockIcon size={14} />
                Hẹn lịch gửi
              </button>
            </div>
          </div>

          {deliveryMode === "schedule" && (
            <div className="flex flex-col gap-3 border-t border-line-subtle pt-3">
              <div className="grid gap-3 md:grid-cols-[minmax(0,260px)_1fr] md:items-end">
                <Field
                  label="Thời gian hẹn gửi"
                  type="datetime-local"
                  value={scheduledLocal}
                  onChange={(e) => {
                    setScheduledLocal(e.target.value);
                    if (errors.scheduled_at) setErrors((prev) => ({ ...prev, scheduled_at: undefined }));
                  }}
                  error={errors.scheduled_at}
                />
                <div className="flex flex-wrap items-center gap-2 md:pb-1">
                  <span className="type-micro text-dim">Chọn nhanh:</span>
                  {SCHEDULE_PRESETS.map((preset) => (
                    <button
                      key={preset.key}
                      type="button"
                      onClick={() => {
                        setScheduledLocal(schedulePresetDateTimeLocal(preset.key));
                        if (errors.scheduled_at) setErrors((prev) => ({ ...prev, scheduled_at: undefined }));
                      }}
                      className="type-micro rounded-sm border border-line bg-raised px-2.5 py-1 text-soft transition-colors hover:border-accent hover:text-fg"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
              <p className="type-micro text-dim">
                Hệ thống tự động quét và gửi theo chu kỳ mỗi 15 phút (giờ Việt Nam).
              </p>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-line-subtle pt-4">
          <Button
            variant="secondary"
            size="s"
            onClick={() => void onTestSend()}
            disabled={sendDisabled}
          >
            {busy === "test" ? "Đang gửi thử…" : "Gửi thử cho tôi"}
          </Button>
          <Button
            size="s"
            onClick={onRequestBroadcast}
            disabled={sendDisabled}
            icon={deliveryMode === "schedule" ? <ClockIcon size={16} /> : <MailIcon size={16} />}
          >
            {deliveryMode === "schedule"
              ? busy === "broadcast"
                ? "Đang hẹn lịch…"
                : "Hẹn lịch gửi"
              : busy === "broadcast"
                ? "Đang gửi…"
                : "Gửi hàng loạt"}
          </Button>
        </div>
      </section>

      {/* Scheduled broadcasts section */}
      {!loading && scheduledItems.length > 0 && (
        <section aria-labelledby="scheduled-email-title" className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <ClockIcon size={18} className="text-accent" />
              <h2 id="scheduled-email-title" className="type-h4 text-fg">
                Email đang hẹn lịch
              </h2>
            </div>
            <span className="type-micro text-dim">{scheduledItems.length} email</span>
          </div>

          <div className="flex flex-col gap-3">
            {scheduledItems.map((row) => (
              <article
                key={row.id}
                data-testid={`scheduled-card-${row.id}`}
                className="flex flex-col gap-3 rounded-lg border border-accent/30 bg-raised p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusPill status={row.status} />
                    {row.scheduled_at && (
                      <span className="type-micro inline-flex items-center gap-1 text-accent">
                        <ClockIcon size={12} />
                        {formatScheduledAt(row.scheduled_at)}
                      </span>
                    )}
                  </div>
                  <p className="type-body-m font-semibold text-fg">{row.subject}</p>
                  <div className="type-body-s flex flex-wrap gap-x-4 gap-y-1 text-soft">
                    <span>Đối tượng: {audienceSummary(row.audience, row.department_key, departments)}</span>
                    <span>Dự kiến {row.recipient_count} người nhận</span>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <Button
                    variant="secondary"
                    size="s"
                    icon={<PencilIcon size={14} />}
                    onClick={() => openEditSheet(row)}
                  >
                    Sửa lịch
                  </Button>
                  <Button
                    variant="ghost"
                    size="s"
                    icon={<TrashIcon size={14} />}
                    className="text-danger hover:bg-danger/10 hover:text-danger"
                    onClick={() => setCancelling(row)}
                  >
                    Huỷ lịch
                  </Button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* Broadcast history */}
      <section aria-labelledby="history-email-title" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h2 id="history-email-title" className="type-h4 text-fg">
              Lịch sử gửi email
            </h2>
            {!loading && (
              <span className="type-micro text-dim">{items.length} đợt gửi</span>
            )}
          </div>
          {!loading && (
            <div className="w-48">
              <SelectField
                label="Lọc theo trạng thái"
                aria-label="Lọc theo trạng thái"
                value={statusFilter}
                onChange={(e) => void onStatusFilterChange(e.target.value as "" | EmailBroadcastStatus)}
                options={HISTORY_STATUS_FILTER_OPTIONS}
                className="[&>label]:sr-only"
              />
            </div>
          )}
        </div>

        {loading || filtering ? (
          <div aria-busy="true" aria-label="Đang tải lịch sử email" className="flex flex-col gap-3">
            <div className="h-14 animate-pulse rounded-lg bg-raised" />
            <div className="h-14 animate-pulse rounded-lg bg-raised" />
          </div>
        ) : loadError ? (
          <div
            role="alert"
            className="flex flex-col items-center gap-3 rounded-lg border border-line-subtle bg-raised px-6 py-10 text-center"
          >
            <AlertCircleIcon size={24} className="text-danger" />
            <p className="type-body-m font-semibold text-fg">Không tải được lịch sử gửi email</p>
            <p className="type-body-s max-w-[460px] text-soft">{loadError}</p>
            <Button variant="secondary" size="s" onClick={onRetryLoad}>
              Thử lại
            </Button>
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-lg border border-line-subtle bg-raised px-6 py-10 text-center">
            <p className="type-body-m text-soft">
              {statusFilter ? "Không có đợt gửi email nào khớp trạng thái đã chọn." : "Chưa có đợt gửi email nào."}
            </p>
          </div>
        ) : (
          <>
            {/* Desktop table */}
            <div className="overflow-x-auto rounded-lg border border-line-subtle bg-raised max-md:hidden">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="type-micro border-b border-line-subtle text-dim">
                    <th className="px-4 py-3 font-medium">Loại</th>
                    <th className="px-4 py-3 font-medium">Tiêu đề</th>
                    <th className="px-4 py-3 font-medium">Đối tượng</th>
                    <th className="px-4 py-3 font-medium">Kết quả</th>
                    <th className="px-4 py-3 font-medium">Trạng thái</th>
                    <th className="px-4 py-3 font-medium">Người gửi</th>
                    <th className="px-4 py-3 font-medium">Thời gian</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line-subtle">
                  {items.map((row) => (
                    <tr key={row.id} className="type-body-s text-soft hover:bg-surface-hover">
                      <td className="whitespace-nowrap px-4 py-3 text-fg">
                        {EMAIL_BROADCAST_KIND_LABELS[row.kind]}
                      </td>
                      <td className="max-w-[280px] px-4 py-3">
                        <p className="truncate font-medium text-fg" title={row.subject}>
                          {row.subject}
                        </p>
                        {row.course_title && (
                          <p className="type-micro truncate text-dim">Khoá: {row.course_title}</p>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        {audienceSummary(row.audience, row.department_key, departments)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-fg">
                        <span>
                          {row.sent_count}/{row.recipient_count}
                        </span>
                        {row.failed_count > 0 && (
                          <span className="type-micro ml-1.5 text-danger">({row.failed_count} lỗi)</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <StatusPill status={row.status} />
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        {row.created_by_name ?? "Không rõ"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-dim">
                        {row.scheduled_at ? (
                          <div className="flex flex-col">
                            <span className="text-fg">Hẹn: {formatScheduledShort(row.scheduled_at)}</span>
                            <span className="type-micro text-dim">{formatDateTime(row.created_at)}</span>
                          </div>
                        ) : (
                          formatDateTime(row.created_at)
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <div className="flex flex-col gap-3 md:hidden">
              {items.map((row) => (
                <article
                  key={row.id}
                  className="flex flex-col gap-2 rounded-lg border border-line-subtle bg-raised p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="type-micro text-dim">
                      {EMAIL_BROADCAST_KIND_LABELS[row.kind]}
                    </span>
                    <StatusPill status={row.status} />
                  </div>
                  <p className="type-body-m font-semibold text-fg">{row.subject}</p>
                  {row.course_title && (
                    <p className="type-micro text-dim">Khoá: {row.course_title}</p>
                  )}
                  <div className="type-body-s flex flex-wrap gap-x-4 gap-y-1 text-soft">
                    <span>Đối tượng: {audienceSummary(row.audience, row.department_key, departments)}</span>
                    <span>
                      Kết quả: {row.sent_count}/{row.recipient_count}
                      {row.failed_count > 0 ? ` (${row.failed_count} lỗi)` : ""}
                    </span>
                  </div>
                  <div className="type-micro flex flex-wrap items-center justify-between gap-2 border-t border-line-subtle pt-2 text-dim">
                    <span>{row.created_by_name ?? "Không rõ"}</span>
                    <span>
                      {row.scheduled_at
                        ? `Hẹn: ${formatScheduledShort(row.scheduled_at)}`
                        : formatDateTime(row.created_at)}
                    </span>
                  </div>
                </article>
              ))}
            </div>

            {nextCursor && (
              <div className="flex justify-center pt-2">
                <Button
                  variant="secondary"
                  size="s"
                  onClick={() => void onLoadMore()}
                  disabled={loadingMore}
                >
                  {loadingMore ? "Đang tải…" : "Xem thêm"}
                </Button>
              </div>
            )}
          </>
        )}
      </section>

      {/* Broadcast / schedule confirmation modal */}
      <Sheet
        open={confirmOpen}
        onClose={() => {
          if (busy === null) setConfirmOpen(false);
        }}
        label={deliveryMode === "schedule" ? "Xác nhận hẹn lịch gửi email" : "Xác nhận gửi email hàng loạt"}
        variant="confirm"
        closeDisabled={busy !== null}
      >
        <div className="flex flex-col gap-3 p-6">
          <h2 className="type-h3 text-fg">
            {deliveryMode === "schedule"
              ? previewCount !== null
                ? `Hẹn lịch gửi email tới ${previewCount} người?`
                : "Hẹn lịch gửi email?"
              : previewCount !== null
                ? `Gửi email tới ${previewCount} người?`
                : "Gửi email hàng loạt?"}
          </h2>
          <p className="type-body-s text-soft">
            {deliveryMode === "schedule"
              ? "Email sẽ được tự động gửi vào thời điểm đã chọn. Bạn có thể sửa lịch hoặc huỷ trước khi hệ thống bắt đầu gửi."
              : "Email sẽ được gửi ngay tới toàn bộ người nhận hợp lệ trong nhóm đã chọn. Hành động này không thể hoàn tác."}
          </p>
          <div className="type-body-s flex flex-col gap-1 rounded-md border border-line-subtle bg-surface p-3 text-soft">
            <p>
              <span className="text-dim">Tiêu đề: </span>
              <span className="font-medium text-fg">{subject.trim()}</span>
            </p>
            <p>
              <span className="text-dim">Đối tượng: </span>
              <span className="font-medium text-fg">{selectedAudienceLabel}</span>
            </p>
            {deliveryMode === "schedule" && pendingScheduledIso && (
              <p>
                <span className="text-dim">Thời gian gửi: </span>
                <span className="font-medium text-fg">{formatScheduledAt(pendingScheduledIso)}</span>
              </p>
            )}
          </div>
          <div className="mt-3 flex justify-end gap-3">
            <Button
              variant="ghost"
              onClick={() => setConfirmOpen(false)}
              disabled={busy !== null}
              autoFocus
            >
              Huỷ
            </Button>
            <Button
              onClick={() => void onConfirmBroadcast()}
              disabled={busy !== null}
            >
              {deliveryMode === "schedule"
                ? busy === "broadcast"
                  ? "Đang hẹn lịch…"
                  : "Xác nhận hẹn lịch"
                : busy === "broadcast"
                  ? "Đang gửi…"
                  : "Xác nhận gửi"}
            </Button>
          </div>
        </div>
      </Sheet>

      {/* Edit scheduled email drawer */}
      <Sheet
        open={editing !== null}
        onClose={() => {
          if (!savingEdit) setEditing(null);
        }}
        label="Sửa lịch gửi email"
        variant="responsive"
        closeDisabled={savingEdit}
      >
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between border-b border-line-subtle px-6 py-4">
            <h2 className="type-h4 text-fg">Sửa lịch gửi email</h2>
            <button
              type="button"
              onClick={() => setEditing(null)}
              disabled={savingEdit}
              aria-label="Đóng"
              className="flex rounded-sm p-1 text-soft hover:text-fg"
            >
              <CloseIcon size={18} />
            </button>
          </div>

          <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-6 py-5">
            {editError && (
              <div
                role="alert"
                className="type-body-s flex items-start gap-2 rounded-md border border-danger/50 bg-danger/10 px-3 py-2.5 text-danger"
              >
                <AlertCircleIcon size={16} className="mt-0.5 shrink-0" />
                <p className="min-w-0 flex-1">{editError}</p>
              </div>
            )}

            <div className="flex flex-col gap-2">
              <Field
                label="Thời gian hẹn gửi"
                type="datetime-local"
                value={editScheduledLocal}
                onChange={(e) => {
                  setEditScheduledLocal(e.target.value);
                  if (editErrors.scheduled_at) setEditErrors((prev) => ({ ...prev, scheduled_at: undefined }));
                }}
                error={editErrors.scheduled_at}
              />
              <div className="flex flex-wrap items-center gap-2">
                <span className="type-micro text-dim">Chọn nhanh:</span>
                {SCHEDULE_PRESETS.map((preset) => (
                  <button
                    key={preset.key}
                    type="button"
                    onClick={() => {
                      setEditScheduledLocal(schedulePresetDateTimeLocal(preset.key));
                      if (editErrors.scheduled_at) setEditErrors((prev) => ({ ...prev, scheduled_at: undefined }));
                    }}
                    className="type-micro rounded-sm border border-line bg-surface px-2.5 py-1 text-soft transition-colors hover:border-accent hover:text-fg"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <SelectField
              label="Nhóm người nhận"
              value={editAudience}
              onChange={(e) => {
                const next = e.target.value as EmailAudience;
                setEditAudience(next);
                setEditErrors((prev) => ({ ...prev, department_key: undefined }));
                if (next === "department" && !editDepartmentKey && departments.length > 0) {
                  setEditDepartmentKey(departments[0].key);
                }
              }}
              options={EMAIL_AUDIENCES.map((a) => ({ value: a, label: EMAIL_AUDIENCE_LABELS[a] }))}
            />

            {editAudience === "department" && (
              <SelectField
                label="Chọn Ban"
                value={editDepartmentKey}
                onChange={(e) => {
                  setEditDepartmentKey(e.target.value);
                  setEditErrors((prev) => ({ ...prev, department_key: undefined }));
                }}
                options={deptOpts}
                placeholder="Chọn ban"
                error={editErrors.department_key}
              />
            )}

            <Field
              label="Tiêu đề"
              value={editSubject}
              onChange={(e) => {
                setEditSubject(e.target.value);
                if (editErrors.subject) setEditErrors((prev) => ({ ...prev, subject: undefined }));
              }}
              maxLength={MAX_EMAIL_SUBJECT}
              error={editErrors.subject}
            />

            <TextareaField
              label="Nội dung (Markdown)"
              value={editBody}
              onChange={(e) => {
                setEditBody(e.target.value);
                if (editErrors.body_markdown) setEditErrors((prev) => ({ ...prev, body_markdown: undefined }));
              }}
              rows={6}
              maxLength={MAX_EMAIL_BODY}
              error={editErrors.body_markdown}
            />

            <Field
              label="Nhãn nút CTA (tuỳ chọn)"
              value={editCtaLabel}
              onChange={(e) => {
                setEditCtaLabel(e.target.value);
                if (editErrors.cta_label) setEditErrors((prev) => ({ ...prev, cta_label: undefined }));
              }}
              maxLength={MAX_EMAIL_CTA_LABEL}
              error={editErrors.cta_label}
            />

            <Field
              label="Link CTA (https://, tuỳ chọn)"
              value={editCtaUrl}
              onChange={(e) => {
                setEditCtaUrl(e.target.value);
                if (editErrors.cta_url) setEditErrors((prev) => ({ ...prev, cta_url: undefined }));
              }}
              maxLength={MAX_EMAIL_CTA_URL}
              spellCheck={false}
              error={editErrors.cta_url}
            />
          </div>

          <div className="flex justify-end gap-3 border-t border-line-subtle px-6 py-4">
            <Button
              variant="ghost"
              size="s"
              onClick={() => setEditing(null)}
              disabled={savingEdit}
            >
              Huỷ
            </Button>
            <Button
              size="s"
              onClick={() => void onSaveEdit()}
              disabled={savingEdit}
            >
              {savingEdit ? "Đang lưu…" : "Lưu thay đổi"}
            </Button>
          </div>
        </div>
      </Sheet>

      {/* Cancel scheduled email confirmation modal */}
      <Sheet
        open={cancelling !== null}
        onClose={() => {
          if (!cancellingBusy) setCancelling(null);
        }}
        label="Xác nhận huỷ lịch gửi email"
        variant="confirm"
        closeDisabled={cancellingBusy}
      >
        <div className="flex flex-col gap-3 p-6">
          <h2 className="type-h3 text-fg">Huỷ lịch gửi email?</h2>
          <p className="type-body-s text-soft">
            Email này sẽ chuyển sang trạng thái Đã huỷ và không được gửi đi.
          </p>
          {cancelling && (
            <div className="type-body-s flex flex-col gap-1 rounded-md border border-line-subtle bg-surface p-3 text-soft">
              <p>
                <span className="text-dim">Tiêu đề: </span>
                <span className="font-medium text-fg">{cancelling.subject}</span>
              </p>
              {cancelling.scheduled_at && (
                <p>
                  <span className="text-dim">Lịch gửi: </span>
                  <span className="font-medium text-fg">{formatScheduledAt(cancelling.scheduled_at)}</span>
                </p>
              )}
            </div>
          )}
          <div className="mt-3 flex justify-end gap-3">
            <Button
              variant="ghost"
              onClick={() => setCancelling(null)}
              disabled={cancellingBusy}
              autoFocus
            >
              Đóng
            </Button>
            <Button
              variant="danger"
              onClick={() => void onConfirmCancel()}
              disabled={cancellingBusy}
            >
              {cancellingBusy ? "Đang huỷ…" : "Xác nhận huỷ lịch"}
            </Button>
          </div>
        </div>
      </Sheet>

      <Toast message={toast} onDone={() => setToast(null)} />
    </>
  );
}
