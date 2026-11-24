"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";
import { useAdminCounts } from "@/components/admin/admin-counts";
import { AdminLink as Link, useAdminHref } from "@/components/admin/admin-link";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { Button } from "@/components/ui/button";
import {
  AlertCircleIcon,
  ArrowLeftIcon,
  CheckCircleIcon,
  CheckIcon,
  ChevronRightIcon,
  CloseIcon,
  CodeIcon,
  CopyIcon,
  ExternalLinkIcon,
  InfoIcon,
  LockIcon,
  ZapIcon,
} from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { Toast } from "@/components/ui/toast";
import {
  APPROVAL_STATUS_LABELS,
  approvalOf,
  approvalsPath,
  approved,
  devnetAccountUrl,
  exerciseApprovalsApi,
  officialTestsText,
  pendingCount,
  revokedApprovals,
  shortDigest,
  waiting,
  type ApprovalAgent,
  type ApprovalItem,
  type ApprovalQueue,
  type ApprovalStatus,
  type ExerciseApproval,
} from "@/lib/admin/exercise-approvals";
import { exerciseEditPath, shortAddress } from "@/lib/admin/exercise-config";
import { formatDateTime, relativeTime } from "@/lib/admin/format";
import { apiFetch } from "@/lib/api/client";
import { ApiError } from "@/lib/api/errors";

const api = exerciseApprovalsApi(apiFetch);

type Tab = "waiting" | "approved";
const TABS: { key: Tab; label: string }[] = [
  { key: "waiting", label: "Chờ duyệt" },
  { key: "approved", label: "Đã duyệt" },
];

const STATUS_STYLES: Record<ApprovalStatus, string> = {
  pending: "bg-(--warning-bg) text-(--warning)",
  approved: "bg-success/12 text-(--success-text)",
  incomplete: "bg-surface-hover text-soft",
};

const DESKTOP_QUERY = "(min-width: 1024px)";
function useIsDesktop(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(DESKTOP_QUERY);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia(DESKTOP_QUERY).matches,
    () => true,
  );
}

function message(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 403) return "Chỉ Chủ nhiệm hoặc Phó chủ nhiệm duyệt hoặc thu hồi được.";
    if (e.code === "invalid_exercise") return "Bài chưa đủ nội dung (Program Id hoặc bộ test chính thức). Mở Cấu hình Playground để bổ sung.";
    if (e.code === "already_revoked") return "Bản duyệt này đã được thu hồi trước đó. Danh sách đã được tải lại.";
  }
  return e instanceof Error && e.message ? e.message : "Lỗi không xác định.";
}

const isStale = (e: unknown) => e instanceof ApiError && e.code === "stale_exercise";
const place = (x: ApprovalItem) => [x.course_title ?? "Khoá chưa có tên", x.lesson_title ?? "Bài chưa có tên"].join(" · ");

function StatusTag({ status }: { status: ApprovalStatus }) {
  return <span className={`type-micro shrink-0 rounded-sm px-2 py-1 ${STATUS_STYLES[status]}`}>{APPROVAL_STATUS_LABELS[status]}</span>;
}

/** Same "⚡ Agent · <client>" chip style as Admin · Audit log (Figma 161:7411 / 163:6769). */
function AgentChip({ agent }: { agent: ApprovalAgent }) {
  return (
    <span className="type-micro inline-flex max-w-full min-w-0 items-center gap-1 rounded-sm bg-(--blue-muted) px-[6px] py-[2px] text-(--role-member) uppercase" title={`Agent · ${agent.client_name}`}>
      <ZapIcon size={12} className="shrink-0 text-(--role-member)" />
      <span className="truncate">Agent · {agent.client_name}</span>
    </span>
  );
}

function CreatorInfo({ item, stacked = false }: { item: Pick<ApprovalItem, "created_by" | "created_via_agent">; stacked?: boolean }) {
  const name = item.created_by?.display_name ?? (item.created_by ? "—" : "Hệ thống");
  return (
    <span className={`flex min-w-0 gap-1 ${stacked ? "flex-col items-start" : "flex-wrap items-center gap-x-2"}`}>
      <span className={`type-body-s max-w-full truncate ${item.created_by ? "text-fg" : "text-soft"}`}>{name}</span>
      {item.created_via_agent && <AgentChip agent={item.created_via_agent} />}
    </span>
  );
}

function UpdatedAt({ iso }: { iso: string | null }) {
  if (!iso) return <span className="type-micro text-dim">—</span>;
  return (
    <time dateTime={iso} title={formatDateTime(iso)} className="type-micro whitespace-nowrap text-dim">
      {relativeTime(iso)}
    </time>
  );
}

/** Program Id shortened, with copy and a devnet explorer link. */
function ProgramId({ address, onCopied, long = false }: { address: string | null; onCopied: (text: string) => void; long?: boolean }) {
  if (!address) return <span className="type-body-s text-dim">Chưa có</span>;
  const label = long ? `${address.slice(0, 6)}…${address.slice(-4)}` : shortAddress(address);
  return (
    <span className="flex items-center gap-2">
      <code className="type-code text-fg" title={address}>
        {label}
      </code>
      <button
        type="button"
        aria-label={`Sao chép Program Id ${address}`}
        className="flex rounded-sm text-link hover:text-fg"
        onClick={() => {
          void navigator.clipboard?.writeText(address).then(() => onCopied("Đã sao chép Program Id."), () => onCopied("Không sao chép được."));
        }}
      >
        <CopyIcon size={14} />
      </button>
      <a href={devnetAccountUrl(address)} target="_blank" rel="noreferrer noopener" aria-label="Mở Program Id trên explorer devnet (tab mới)" className="flex rounded-sm text-link hover:text-fg">
        <ExternalLinkIcon size={14} />
      </a>
    </span>
  );
}

/**
 * Admin · "Duyệt bài code" (Figma 163:6769 / 164:7232 list, 163:6937 / 164:7313 detail, 163:7207 confirm,
 * 164:6948 states). Every admin reads the queue; only a President / Vice President (`can_approve`) approves
 * or revokes. Each item includes `created_by`, `created_via_agent`, `updated_at`, `description`, and public
 * `files` directly from `GET /admin/exercise-approvals` (never `solution_files`).
 */
export function ExerciseApprovalsAdmin() {
  const { setPendingExercises } = useAdminCounts();
  const search = useSearchParams();
  const router = useRouter();
  const adminHref = useAdminHref();
  const desktop = useIsDesktop();
  const [queue, setQueue] = useState<ApprovalQueue | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);
  const [tab, setTab] = useState<Tab>("waiting");
  const [toast, setToast] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  /** Exercise whose digest changed under the reviewer (409): approving waits for a reload. */
  const [stale, setStale] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ kind: "approve"; item: ApprovalItem } | { kind: "revoke"; item: ApprovalItem; approvalId: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const tabRefs = useRef<Partial<Record<Tab, HTMLButtonElement | null>>>({});

  const selectedId = search.get("exercise");

  useEffect(() => {
    let alive = true;
    api.queue().then(
      (q) => {
        if (!alive) return;
        setQueue(q);
        setLoadError(null);
        setPendingExercises(pendingCount(q));
      },
      (e: unknown) => {
        if (!alive) return;
        setQueue(null);
        setLoadError(message(e));
      },
    );
    return () => {
      alive = false;
    };
  }, [nonce, setPendingExercises]);

  const reload = useCallback(() => {
    setQueue(null);
    setLoadError(null);
    setStale(null);
    setNonce((n) => n + 1);
  }, []);

  const open = (id: string | null) => router.replace(adminHref(approvalsPath(id ?? undefined)));

  const selected = queue && selectedId ? (queue.exercises.find((x) => x.exercise_id === selectedId) ?? null) : null;

  const approve = async (item: ApprovalItem) => {
    setBusy(true);
    try {
      await api.approve(item);
      setConfirm(null);
      setToast(`Đã duyệt “${item.title}”. Khoá có thể xuất bản câu code này. Đã ghi Audit log.`);
      reload();
    } catch (e) {
      setConfirm(null);
      if (isStale(e)) setStale(item.exercise_id);
      else setNotice(`Không duyệt được: ${message(e)}`);
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (approvalId: string) => {
    setBusy(true);
    try {
      await api.revoke(approvalId);
      setConfirm(null);
      setToast("Đã thu hồi duyệt. Bài tạm không phục vụ học viên cho tới khi duyệt lại.");
      reload();
    } catch (e) {
      setConfirm(null);
      setNotice(`Không thu hồi được: ${message(e)}`);
      if (e instanceof ApiError && e.code === "already_revoked") reload();
    } finally {
      setBusy(false);
    }
  };

  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const next: Tab = tab === "waiting" ? "approved" : "waiting";
    setTab(next);
    tabRefs.current[next]?.focus();
  };

  const detail = selected && queue && (
    <ApprovalDetail
      key={`${selected.exercise_id}-${nonce}`}
      item={selected}
      queue={queue}
      stale={stale === selected.exercise_id}
      onReload={reload}
      onClose={() => open(null)}
      onCopied={setToast}
      onApprove={() => setConfirm({ kind: "approve", item: selected })}
      onRevoke={(approvalId) => setConfirm({ kind: "revoke", item: selected, approvalId })}
      mobile={!desktop}
    />
  );

  const noticeBox = notice && (
    <div role="alert" className="flex items-start gap-3 rounded-lg border border-danger/50 bg-danger/10 p-4">
      <AlertCircleIcon className="mt-0.5 shrink-0 text-danger" />
      <p className="type-body-s flex-1 text-fg">{notice}</p>
      <Button variant="ghost" size="s" onClick={() => setNotice(null)}>
        Đóng
      </Button>
    </div>
  );

  // Mobile: the detail is its own page (Figma 164:7313).
  if (!desktop && selectedId) {
    return (
      <>
        {noticeBox}
        {selected ? detail : <QueueState queue={queue} error={loadError} onRetry={reload} missing />}
        <Confirmations confirm={confirm} busy={busy} onClose={() => setConfirm(null)} onApprove={approve} onRevoke={revoke} />
        <Toast message={toast} onDone={() => setToast(null)} />
      </>
    );
  }

  const rows = queue ? (tab === "waiting" ? waiting(queue) : approved(queue)) : [];

  return (
    <>
      <AdminPageHeader title="Duyệt bài code" description="Chủ nhiệm hoặc Phó chủ nhiệm duyệt cặp program devnet + bộ test chính thức trước khi xuất bản. Admin khác chỉ xem." />

      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line-subtle">
        <div role="tablist" aria-label="Trạng thái bài code" className="flex gap-6">
          {TABS.map(({ key, label }) => {
            const active = tab === key;
            const n = queue ? (key === "waiting" ? waiting(queue) : approved(queue)).length : null;
            return (
              <button
                key={key}
                ref={(el) => {
                  tabRefs.current[key] = el;
                }}
                type="button"
                role="tab"
                id={`tab-${key}`}
                aria-selected={active}
                aria-controls="panel-exercises"
                tabIndex={active ? 0 : -1}
                onClick={() => setTab(key)}
                onKeyDown={onTabKey}
                className={`type-micro flex shrink-0 flex-col gap-[10px] px-[2px] pt-[10px] whitespace-nowrap ${active ? "text-fg" : "text-dim hover:text-soft"}`}
              >
                <span>
                  {label}
                  {n !== null && ` · ${n}`}
                </span>
                <span aria-hidden="true" className={`h-[2px] w-full ${active ? "bg-accent" : "bg-transparent"}`} />
              </button>
            );
          })}
        </div>
        <p className="type-micro pb-3 text-dim max-lg:hidden">Chưa đủ = thiếu Program Id hoặc bộ test, chưa duyệt được</p>
      </div>

      <section id="panel-exercises" role="tabpanel" aria-labelledby={`tab-${tab}`} className="flex flex-col gap-4">
        {noticeBox}
        {!queue ? (
          <QueueState queue={queue} error={loadError} onRetry={reload} />
        ) : rows.length === 0 ? (
          <Empty tab={tab} />
        ) : (
          <>
            <ApprovalTable rows={rows} queue={queue} onOpen={open} onCopied={setToast} />
            <ApprovalCards rows={rows} queue={queue} onOpen={open} onCopied={setToast} />
          </>
        )}
        {queue && tab === "approved" && revokedApprovals(queue).length > 0 && <RevokedHistory rows={revokedApprovals(queue)} queue={queue} />}
        <p className="type-body-s flex items-start gap-2 rounded-md bg-surface px-4 py-3 text-soft">
          <InfoIcon size={16} className="mt-[2px] shrink-0" />
          Sửa program_id hoặc bộ test chính thức là bài quay về Chờ duyệt. Thu hồi làm khoá đã xuất bản ngừng phục vụ bài này.
        </p>
      </section>

      <Sheet open={desktop && selected !== null} onClose={() => open(null)} label={selected ? `Duyệt bài code: ${selected.title}` : "Duyệt bài code"} variant="review">
        {desktop && detail}
      </Sheet>

      <Confirmations confirm={confirm} busy={busy} onClose={() => setConfirm(null)} onApprove={approve} onRevoke={revoke} />
      <Toast message={toast} onDone={() => setToast(null)} />
    </>
  );
}

function QueueState({ queue, error, onRetry, missing = false }: { queue: ApprovalQueue | null; error: string | null; onRetry: () => void; missing?: boolean }) {
  if (error) {
    return (
      <div role="alert" className="flex flex-col items-center gap-3 rounded-lg border border-danger/50 bg-danger/10 px-6 py-10 text-center">
        <AlertCircleIcon size={24} className="text-danger" />
        <p className="type-h4 text-fg">Không tải được hàng chờ</p>
        <p className="type-body-s text-soft">{error}</p>
        <Button variant="secondary" size="s" onClick={onRetry}>
          Thử lại
        </Button>
      </div>
    );
  }
  if (!queue) {
    return (
      <ul aria-busy="true" aria-label="Đang tải" className="flex flex-col gap-3">
        {[0, 1, 2, 3].map((i) => (
          <li key={i} className="flex items-center gap-4 rounded-md border border-line-subtle bg-surface px-5 py-4">
            <span className="size-5 shrink-0 animate-pulse rounded-sm bg-skeleton" />
            <span className="h-3 w-1/3 animate-pulse rounded-full bg-skeleton" />
            <span className="h-3 flex-1 animate-pulse rounded-full bg-skeleton" />
          </li>
        ))}
      </ul>
    );
  }
  if (missing) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-lg border border-line-subtle bg-raised px-6 py-12 text-center">
        <p className="type-h4 text-fg">Không tìm thấy bài code này</p>
        <p className="type-body-s text-soft">Bài có thể đã bị xoá. Quay lại hàng chờ để xem các bài còn lại.</p>
        <Link href={approvalsPath()} className="type-micro text-link underline">
          Về hàng chờ
        </Link>
      </div>
    );
  }
  return null;
}

function Empty({ tab }: { tab: Tab }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border border-line-subtle bg-raised px-6 py-16 text-center">
      <CodeIcon size={28} className="text-dim" />
      <p className="type-h4 text-fg">{tab === "waiting" ? "Không có bài code chờ duyệt" : "Chưa duyệt bài code nào"}</p>
      <p className="type-body-s max-w-[420px] text-soft">
        {tab === "waiting"
          ? "Bài code tạo trong Cấu hình Playground (hoặc qua agent) sẽ hiện ở đây khi có đủ program + bộ test."
          : "Bài đã được Chủ nhiệm, Phó chủ nhiệm hoặc vận hành duyệt sẽ hiện ở đây."}
      </p>
    </div>
  );
}

function approvedLine(queue: ApprovalQueue, item: ApprovalItem): string | null {
  if (item.status !== "approved") return null;
  if (item.source === "operator") return "Vận hành duyệt (allowlist)";
  const a = approvalOf(queue, item);
  return a ? `${a.approved_by.display_name ?? "Không rõ"} · ${formatDateTime(a.approved_at)}` : "Đã duyệt";
}

function ApprovalTable({ rows, queue, onOpen, onCopied }: { rows: ApprovalItem[]; queue: ApprovalQueue; onOpen: (id: string) => void; onCopied: (t: string) => void }) {
  return (
    <div className="overflow-hidden rounded-lg border border-line-subtle max-lg:hidden">
      <table className="w-full border-collapse text-left">
        <thead className="bg-raised">
          <tr className="type-micro text-dim">
            <th scope="col" className="px-5 py-3 font-normal">
              Bài Playground
            </th>
            <th scope="col" className="px-5 py-3 font-normal">
              Câu Bài code
            </th>
            <th scope="col" className="px-5 py-3 font-normal">
              Program Id (devnet)
            </th>
            <th scope="col" className="px-5 py-3 font-normal">
              Người tạo
            </th>
            <th scope="col" className="px-5 py-3 font-normal">
              Cập nhật
            </th>
            <th scope="col" className="px-5 py-3 font-normal">
              Trạng thái
            </th>
            <th scope="col" className="w-12 px-3 py-3">
              <span className="sr-only">Mở</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((x) => (
            <tr key={x.exercise_id} className="border-t border-line-subtle hover:bg-surface-hover">
              <td className="px-5 py-4 align-middle">
                <button type="button" onClick={() => onOpen(x.exercise_id)} className="flex flex-col items-start gap-1 rounded-sm text-left">
                  <span className="type-body-m text-fg">{x.title}</span>
                  <span className="type-micro text-dim">{place(x)}</span>
                </button>
              </td>
              <td className="max-w-[240px] px-5 py-4 align-middle">
                <span className="type-body-s line-clamp-2 text-soft">{x.question_prompt ?? "Chưa gắn câu Bài code"}</span>
              </td>
              <td className="px-5 py-4 align-middle">
                <ProgramId address={x.program_id} onCopied={onCopied} />
              </td>
              <td className="max-w-[200px] px-5 py-4 align-middle">
                <CreatorInfo item={x} stacked />
              </td>
              <td className="px-5 py-4 align-middle">
                <UpdatedAt iso={x.updated_at} />
              </td>
              <td className="px-5 py-4 align-middle">
                <span className="flex flex-col items-start gap-1">
                  <StatusTag status={x.status} />
                  {approvedLine(queue, x) && <span className="type-micro text-dim">{approvedLine(queue, x)}</span>}
                </span>
              </td>
              <td className="px-3 py-4 align-middle">
                <button type="button" onClick={() => onOpen(x.exercise_id)} aria-label={`Mở ${x.title}`} className="flex rounded-sm text-soft hover:text-fg">
                  <ChevronRightIcon />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ApprovalCards({ rows, queue, onOpen, onCopied }: { rows: ApprovalItem[]; queue: ApprovalQueue; onOpen: (id: string) => void; onCopied: (t: string) => void }) {
  return (
    <ul className="flex flex-col gap-3 lg:hidden">
      {rows.map((x) => (
        <li key={x.exercise_id} className="flex flex-col gap-3 rounded-lg border border-line-subtle bg-surface p-4">
          <div className="flex items-start justify-between gap-3">
            <button type="button" onClick={() => onOpen(x.exercise_id)} className="type-body-l min-w-0 rounded-sm text-left font-semibold text-fg">
              {x.title}
            </button>
            <StatusTag status={x.status} />
          </div>
          <p className="type-micro text-dim">{place(x)}</p>
          {x.question_prompt && <p className="type-body-s line-clamp-2 text-soft">{x.question_prompt}</p>}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CreatorInfo item={x} />
            <UpdatedAt iso={x.updated_at} />
          </div>
          <div className="flex items-center justify-between gap-3">
            <ProgramId address={x.program_id} onCopied={onCopied} />
            {approvedLine(queue, x) && <span className="type-micro text-right text-dim">{approvedLine(queue, x)}</span>}
          </div>
        </li>
      ))}
    </ul>
  );
}

function RevokedHistory({ rows, queue }: { rows: ExerciseApproval[]; queue: ApprovalQueue }) {
  return (
    <section aria-labelledby="revoked-title" className="flex flex-col gap-2">
      <h2 id="revoked-title" className="type-micro text-dim">
        Đã thu hồi · lịch sử
      </h2>
      <ul className="flex flex-col gap-2">
        {rows.map((a) => {
          const ex = queue.exercises.find((x) => x.exercise_id === a.exercise_id);
          return (
            <li key={a.id} className="type-body-s flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md border border-line-subtle bg-surface px-4 py-3 text-soft">
              <span className="text-fg">{ex?.title ?? "Bài đã xoá"}</span>
              <code className="type-code">{shortAddress(a.program_id)}</code>
              <span>
                Duyệt: {a.approved_by.display_name ?? "Không rõ"} · {formatDateTime(a.approved_at)}
              </span>
              {a.revoked_at && (
                <span>
                  Thu hồi: {a.revoked_by?.display_name ?? "Không rõ"} · {formatDateTime(a.revoked_at)}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="type-micro text-dim">{title}</h3>
      {children}
    </section>
  );
}

/** Detail of one exercise: what is being approved (Figma 163:6937 drawer, 164:7313 page). */
function ApprovalDetail({
  item,
  queue,
  stale,
  mobile,
  onReload,
  onClose,
  onCopied,
  onApprove,
  onRevoke,
}: {
  item: ApprovalItem;
  queue: ApprovalQueue;
  stale: boolean;
  mobile: boolean;
  onReload: () => void;
  onClose: () => void;
  onCopied: (t: string) => void;
  onApprove: () => void;
  onRevoke: (approvalId: string) => void;
}) {
  const [file, setFile] = useState(0);

  const approval = approvalOf(queue, item);
  const files = item.files;
  const current = files[file] ?? files[0];
  const canAct = queue.can_approve && item.status === "pending" && !stale && item.test_digest !== null;
  const editHref = exerciseEditPath(item.course_id, item.lesson_id, item.exercise_id);

  const approveButton =
    item.status === "pending" ? (
      <Button onClick={onApprove} disabled={!canAct} className={mobile ? "w-full" : ""}>
        Duyệt
      </Button>
    ) : null;

  return (
    <div className={`flex flex-col ${mobile ? "gap-4 pb-24" : "h-full"}`}>
      <header className={`flex flex-col gap-3 ${mobile ? "" : "border-b border-line-subtle px-6 py-5"}`}>
        {mobile && (
          <button type="button" onClick={onClose} className="type-body-s flex items-center gap-1 self-start rounded-sm text-soft hover:text-fg">
            <ArrowLeftIcon size={16} /> Hàng chờ
          </button>
        )}
        <div className="flex items-start gap-3">
          <h2 className="type-h4 min-w-0 flex-1 break-words text-fg">{item.title}</h2>
          <StatusTag status={item.status} />
          {!mobile && (
            <button type="button" onClick={onClose} aria-label="Đóng" className="flex rounded-sm text-soft hover:text-fg" autoFocus>
              <CloseIcon size={20} />
            </button>
          )}
        </div>
        <p className="type-micro text-dim">
          {place(item)}
          {item.question_prompt ? ` · “${item.question_prompt.length > 80 ? `${item.question_prompt.slice(0, 79)}…` : item.question_prompt}”` : ""}
        </p>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CreatorInfo item={item} />
          {item.updated_at && (
            <span className="type-micro text-dim">
              Cập nhật <UpdatedAt iso={item.updated_at} />
            </span>
          )}
        </div>
        <div className="flex flex-col gap-1">
          <span className="type-micro text-dim">Program Id · devnet</span>
          <ProgramId address={item.program_id} onCopied={onCopied} long />
        </div>
      </header>

      <div className={`flex flex-col gap-5 ${mobile ? "" : "flex-1 overflow-y-auto px-6 py-5"}`}>
        {stale && (
          <div role="alert" className="flex flex-col gap-3 rounded-md border border-(--warning)/60 bg-(--warning-bg) px-4 py-3 text-(--warning) sm:flex-row sm:items-center">
            <AlertCircleIcon size={18} className="shrink-0" />
            <div className="type-body-s flex-1">
              <p className="font-semibold">Bài đã thay đổi trong lúc bạn đọc</p>
              <p>Digest không còn khớp bản đang lưu. Tải lại và đọc lại program, bộ test trước khi duyệt.</p>
            </div>
            <Button variant="secondary" size="s" onClick={onReload}>
              Tải lại
            </Button>
          </div>
        )}

        {item.status === "incomplete" && (
          <div className="flex flex-col items-start gap-3 rounded-md border border-line bg-surface px-4 py-3">
            <p className="type-body-s flex items-start gap-2 text-fg">
              <InfoIcon size={16} className="mt-[2px] shrink-0" />
              <span>
                <span className="block font-semibold">Chưa duyệt được</span>
                Thiếu Program Id devnet hoặc bộ test chính thức, hoặc cấu hình chưa hợp lệ. Mở Cấu hình Playground để bổ sung.
              </span>
            </p>
            <Link href={editHref} className="type-micro rounded-sm border border-line px-4 py-2 text-fg hover:border-accent">
              Mở Cấu hình Playground
            </Link>
          </div>
        )}

        <Section title="Đề bài">
          <p className="type-body-s whitespace-pre-wrap text-fg">{item.description || "Chưa có đề bài."}</p>
        </Section>

        {files.length > 0 && current && (
          <Section title="File mẫu · chỉ đọc">
            {mobile ? (
              <ul className="flex flex-col gap-2">
                {files.map((f) => (
                  <li key={f.path}>
                    <details className="group rounded-md border border-line-subtle bg-surface">
                      <summary className="type-code flex cursor-pointer items-center justify-between gap-2 px-4 py-3 text-fg">
                        {f.path}
                        <ChevronRightIcon size={16} className="transition-transform group-open:rotate-90" />
                      </summary>
                      <pre tabIndex={0} aria-label="Nội dung file" className="type-code overflow-x-auto border-t border-line-subtle px-4 py-3 text-soft">{f.content}</pre>
                    </details>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="overflow-hidden rounded-md border border-line-subtle bg-[var(--code-bg)]">
                <div role="group" aria-label="File mẫu" className="flex flex-wrap gap-1 border-b border-line-subtle px-2 py-1.5">
                  {files.map((f, i) => (
                    <button
                      key={f.path}
                      type="button"
                      aria-pressed={i === file}
                      onClick={() => setFile(i)}
                      className={`type-micro flex items-center gap-1.5 rounded-sm px-2.5 py-2 ${i === file ? "bg-surface-selected text-fg" : "text-soft hover:text-fg"}`}
                    >
                      {f.readonly && <LockIcon size={12} />}
                      {f.path}
                    </button>
                  ))}
                </div>
                <pre tabIndex={0} aria-label="Nội dung file mẫu" className="type-code max-h-[260px] overflow-auto px-4 py-3 text-fg">{current.content}</pre>
              </div>
            )}
          </Section>
        )}

        <Section title="Test công khai · học viên thấy tên">
          {item.public_tests.length ? (
            <ul className="flex flex-col gap-2">
              {item.public_tests.map((t, i) => (
                <li key={`${t}-${i}`} className="type-body-s flex items-center gap-2 rounded-md bg-surface px-3 py-2 text-fg">
                  <CheckIcon size={14} className="shrink-0 text-(--success-text)" />
                  {t}
                </li>
              ))}
            </ul>
          ) : (
            <p className="type-body-s text-dim">Chưa có test công khai.</p>
          )}
        </Section>

        <Section title="Bộ test chính thức (ẩn) · đọc đầy đủ trước khi duyệt">
          <div className="overflow-hidden rounded-md border border-(--warning)/70 bg-[var(--code-bg)]">
            <p className="type-micro border-b border-line-subtle px-4 py-2 text-soft">official_tests.json · chỉ Admin thấy</p>
            {/* Plain text only: the tests are data, never rendered as HTML. */}
            <pre tabIndex={0} aria-label="Bộ test chính thức" className="type-code max-h-[320px] overflow-auto px-4 py-3 whitespace-pre-wrap text-fg">{officialTestsText(item.official_tests)}</pre>
          </div>
        </Section>

        <Section title="Digest (SHA-256 của bộ test)">
          {item.test_digest ? (
            <div className="flex items-center justify-between gap-3 rounded-md bg-surface px-4 py-3">
              <code className="type-code break-all text-fg" title={item.test_digest}>
                {mobile ? shortDigest(item.test_digest) : item.test_digest}
              </code>
              <button
                type="button"
                aria-label="Sao chép digest"
                className="flex rounded-sm text-link hover:text-fg"
                onClick={() => void navigator.clipboard?.writeText(item.test_digest!).then(() => onCopied("Đã sao chép digest."), () => onCopied("Không sao chép được."))}
              >
                <CopyIcon size={14} />
              </button>
            </div>
          ) : (
            <p className="type-body-s text-dim">Chưa có (bộ test chính thức không hợp lệ).</p>
          )}
        </Section>

        {item.status === "approved" && (
          <div className="flex flex-col gap-3 rounded-md border border-success/40 bg-success/10 px-4 py-3">
            <p className="type-body-s flex items-start gap-2 text-(--success-text)">
              <CheckCircleIcon size={16} className="mt-[2px] shrink-0" />
              {item.source === "operator"
                ? "Vận hành đã duyệt cặp này qua allowlist; thu hồi ở cấu hình máy chủ, không ở đây."
                : approval
                  ? `Đã duyệt bởi ${approval.approved_by.display_name ?? "Không rõ"} lúc ${formatDateTime(approval.approved_at)}.`
                  : "Đã duyệt."}
            </p>
            {item.source === "admin" && item.approval_id && queue.can_approve && (
              <Button variant="danger" size="s" className="self-start" onClick={() => onRevoke(item.approval_id!)}>
                Thu hồi
              </Button>
            )}
          </div>
        )}

        {!queue.can_approve && item.status !== "incomplete" && (
          <p className="type-body-s flex items-start gap-2 rounded-md border border-line-subtle bg-surface px-4 py-3 text-soft">
            <LockIcon size={16} className="mt-[2px] shrink-0" />
            Chỉ Chủ nhiệm hoặc Phó chủ nhiệm duyệt được. Bạn xem được bộ test nhưng không duyệt hay thu hồi; agent cũng không.
          </p>
        )}
      </div>

      {mobile ? (
        approveButton && <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line-subtle bg-bg/95 px-4 py-3 backdrop-blur">{approveButton}</div>
      ) : (
        <footer className="flex justify-end gap-3 border-t border-line-subtle px-6 py-4">
          <Button variant="secondary" onClick={onClose}>
            Đóng
          </Button>
          {approveButton}
        </footer>
      )}
    </div>
  );
}

function Confirmations({
  confirm,
  busy,
  onClose,
  onApprove,
  onRevoke,
}: {
  confirm: { kind: "approve"; item: ApprovalItem } | { kind: "revoke"; item: ApprovalItem; approvalId: string } | null;
  busy: boolean;
  onClose: () => void;
  onApprove: (item: ApprovalItem) => void;
  onRevoke: (approvalId: string) => void;
}) {
  return (
    <>
      <Sheet open={confirm?.kind === "approve"} onClose={onClose} label="Xác nhận duyệt" variant="confirm">
        {confirm?.kind === "approve" && <ApproveConfirm item={confirm.item} busy={busy} onCancel={onClose} onConfirm={() => onApprove(confirm.item)} />}
      </Sheet>
      <Sheet open={confirm?.kind === "revoke"} onClose={onClose} label="Xác nhận thu hồi" variant="confirm">
        {confirm?.kind === "revoke" && (
          <div className="flex flex-col gap-3 p-6">
            <h2 className="type-h3 text-fg">Thu hồi duyệt “{confirm.item.title}”?</h2>
            <p className="type-body-s text-soft">
              Khoá đã xuất bản dùng bài này ngừng phục vụ câu code ngay (học viên thấy &quot;bài tạm không dùng được&quot;); lần xuất bản sau sẽ lỗi cho tới khi duyệt lại. Lịch sử duyệt vẫn giữ.
            </p>
            <div className="mt-3 flex justify-end gap-3">
              <Button variant="ghost" onClick={onClose}>
                Huỷ
              </Button>
              <Button variant="danger" disabled={busy} onClick={() => onRevoke(confirm.approvalId)}>
                {busy ? "Đang thu hồi" : "Thu hồi"}
              </Button>
            </div>
          </div>
        )}
      </Sheet>
    </>
  );
}

function ApproveConfirm({ item, busy, onCancel, onConfirm }: { item: ApprovalItem; busy: boolean; onCancel: () => void; onConfirm: () => void }) {
  const [read, setRead] = useState(false);
  return (
    <div className="flex flex-col gap-3 p-6">
      <h2 className="type-h3 text-fg">Duyệt “{item.title}”?</h2>
      <p className="type-body-s break-words text-soft">
        Duyệt cặp program {item.program_id ? shortAddress(item.program_id) : "?"} + bộ test có digest {item.test_digest ? shortDigest(item.test_digest) : "?"}. Khoá có thể xuất bản câu code này. Sửa
        program hay bộ test sau này sẽ phải duyệt lại.
      </p>
      <label className="type-body-s flex items-center gap-2 text-fg">
        <input type="checkbox" checked={read} onChange={(e) => setRead(e.target.checked)} className="size-4 accent-(--yellow)" data-autofocus />
        Tôi đã đọc program và bộ test chính thức
      </label>
      <div className="mt-3 flex justify-end gap-3">
        <Button variant="ghost" onClick={onCancel}>
          Huỷ
        </Button>
        <Button disabled={!read || busy} onClick={onConfirm}>
          {busy ? "Đang duyệt" : "Duyệt"}
        </Button>
      </div>
    </div>
  );
}
