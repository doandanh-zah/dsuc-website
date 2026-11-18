"use client";

import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useAdminCounts } from "@/components/admin/admin-counts";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { ApproveDrawer } from "@/components/admin/roles/approve-drawer";
import { RequestCard } from "@/components/admin/roles/request-card";
import { Button } from "@/components/ui/button";
import { AlertCircleIcon, ShieldIcon } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { TextareaField } from "@/components/ui/textarea-field";
import { Toast } from "@/components/ui/toast";
import { personName } from "@/lib/admin/parse";
import {
  roleRequestsApi,
  validateRejectNote,
  type ApproveInput,
  type RoleRequest,
  type RoleRequestCounts,
  type RoleRequestStatus,
} from "@/lib/admin/role-requests";
import { apiFetch } from "@/lib/api/client";
import { ApiError } from "@/lib/api/errors";
import { ROLE_LABELS } from "@/lib/members/labels";

const api = roleRequestsApi(apiFetch);

const TABS: { key: RoleRequestStatus; label: string }[] = [
  { key: "pending", label: "Chờ duyệt" },
  { key: "approved", label: "Đã duyệt" },
  { key: "rejected", label: "Đã từ chối" },
];

const EMPTY: Record<RoleRequestStatus, { title: string; text: string }> = {
  pending: { title: "Không có yêu cầu nào đang chờ", text: "Khi có người xin lên Member hoặc Mentor, yêu cầu sẽ hiện ở đây." },
  approved: { title: "Chưa duyệt yêu cầu nào", text: "Yêu cầu đã duyệt sẽ hiện ở đây kèm người duyệt và ghi chú." },
  rejected: { title: "Chưa từ chối yêu cầu nào", text: "Yêu cầu bị từ chối sẽ hiện ở đây kèm lý do." },
};

type ListState = { items: RoleRequest[]; next: string | null; loadingMore: boolean };

function message(error: unknown): string {
  if (error instanceof ApiError && error.code === "already_decided") return "Yêu cầu này đã được người khác xử lý. Danh sách đã được tải lại.";
  return error instanceof Error && error.message ? error.message : "Lỗi không xác định.";
}

/** Admin · Duyệt role (Figma 74:1032, 73:665, 73:896). */
export function RoleRequestsAdmin() {
  const { setPendingRoles } = useAdminCounts();
  const [tab, setTab] = useState<RoleRequestStatus>("pending");
  const [list, setList] = useState<ListState | null>(null);
  const [counts, setCounts] = useState<RoleRequestCounts | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);
  const [approving, setApproving] = useState<RoleRequest | null>(null);
  const [rejecting, setRejecting] = useState<RoleRequest | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const tabRefs = useRef<Partial<Record<RoleRequestStatus, HTMLButtonElement | null>>>({});

  const applyCounts = useCallback(
    (c: RoleRequestCounts | null) => {
      if (!c) return;
      setCounts(c);
      setPendingRoles(c.pending);
    },
    [setPendingRoles],
  );

  useEffect(() => {
    let alive = true;
    api.list(tab).then(
      (page) => {
        if (!alive) return;
        setList({ items: page.items, next: page.next_cursor, loadingMore: false });
        setLoadError(null);
        applyCounts(page.counts);
      },
      (error: unknown) => {
        if (!alive) return;
        setList(null);
        setLoadError(message(error));
      },
    );
    return () => {
      alive = false;
    };
  }, [tab, nonce, applyCounts]);

  const reload = () => {
    setList(null);
    setLoadError(null);
    setNonce((n) => n + 1);
  };

  const switchTab = (next: RoleRequestStatus) => {
    if (next === tab) return;
    setList(null);
    setLoadError(null);
    setTab(next);
  };

  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const i = TABS.findIndex((t) => t.key === tab);
    const to = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? TABS.length - 1 : null;
    if (to === null) return;
    e.preventDefault();
    const next = TABS[(to + TABS.length) % TABS.length].key;
    switchTab(next);
    tabRefs.current[next]?.focus();
  };

  const loadMore = async () => {
    if (!list?.next) return;
    setList({ ...list, loadingMore: true });
    try {
      const page = await api.list(tab, list.next);
      setList((cur) => cur && { items: [...cur.items, ...page.items], next: page.next_cursor, loadingMore: false });
      applyCounts(page.counts);
    } catch (error) {
      setList((cur) => cur && { ...cur, loadingMore: false });
      setActionError(`Không tải thêm được: ${message(error)}`);
    }
  };

  /** A decided request leaves the pending list; counts follow. */
  const decided = (request: RoleRequest, done: RoleRequest) => {
    setList((cur) => cur && { ...cur, items: cur.items.filter((r) => r.id !== request.id) });
    if (counts) {
      const next = { ...counts, pending: Math.max(0, counts.pending - 1), [done.status]: counts[done.status] + 1 };
      applyCounts(next);
    }
  };

  const approve = async (request: RoleRequest, input: ApproveInput) => {
    try {
      const done = await api.approve(request.id, input);
      setApproving(null);
      decided(request, done);
      setToast(`Đã duyệt ${personName(request.user)} lên ${ROLE_LABELS[input.role]}.`);
    } catch (error) {
      if (error instanceof ApiError && error.code === "already_decided") {
        setApproving(null);
        setActionError(message(error));
        reload();
        return;
      }
      throw error;
    }
  };

  const reject = async (request: RoleRequest, note: string) => {
    setRejecting(null);
    try {
      const done = await api.reject(request.id, { note: note.trim() || null });
      decided(request, done);
      setToast(`Đã từ chối yêu cầu của ${personName(request.user)}.`);
    } catch (error) {
      setActionError(`Không từ chối được: ${message(error)}`);
      reload();
    }
  };

  return (
    <>
      <AdminPageHeader title="Duyệt role" description="Người dùng đăng nhập lần đầu là Community. Duyệt tay lên Member hoặc Mentor." />

      <div role="tablist" aria-label="Trạng thái yêu cầu" className="flex gap-6 overflow-x-auto border-b border-line-subtle">
        {TABS.map(({ key, label }) => {
          const active = tab === key;
          const n = key === "pending" ? counts?.pending : undefined;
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
              aria-controls="panel-requests"
              tabIndex={active ? 0 : -1}
              onClick={() => switchTab(key)}
              onKeyDown={onTabKey}
              className={`type-micro flex shrink-0 flex-col gap-[10px] px-[2px] pt-[10px] whitespace-nowrap transition-colors ${
                active ? "text-fg" : "text-dim hover:text-soft"
              }`}
            >
              <span>
                {label}
                {n !== undefined && ` · ${n}`}
              </span>
              <span aria-hidden="true" className={`h-[2px] w-full ${active ? "bg-accent" : "bg-transparent"}`} />
            </button>
          );
        })}
      </div>

      <section id="panel-requests" role="tabpanel" aria-labelledby={`tab-${tab}`} className="flex flex-col gap-3">
        {actionError && (
          <div role="alert" className="flex items-start gap-3 rounded-lg border border-danger/50 bg-danger/10 p-4">
            <AlertCircleIcon className="mt-0.5 shrink-0 text-danger" />
            <p className="type-body-s flex-1 text-fg">{actionError}</p>
            <Button variant="ghost" size="s" onClick={() => setActionError(null)}>
              Đóng
            </Button>
          </div>
        )}

        {loadError ? (
          <div role="alert" className="flex flex-col items-start gap-3 rounded-lg border border-danger/50 bg-danger/10 p-5">
            <p className="type-body-s text-fg">Không tải được danh sách: {loadError}</p>
            <Button variant="secondary" size="s" onClick={reload}>
              Thử lại
            </Button>
          </div>
        ) : list === null ? (
          <ul aria-busy="true" aria-label="Đang tải" className="flex flex-col gap-3">
            {[0, 1, 2].map((i) => (
              <li key={i} className="flex items-center gap-4 rounded-lg border border-line-subtle bg-surface px-5 py-4">
                <span className="size-12 shrink-0 animate-pulse rounded-full bg-skeleton" />
                <span className="flex flex-1 flex-col gap-2">
                  <span className="h-3 w-1/3 animate-pulse rounded-full bg-skeleton" />
                  <span className="h-3 w-2/3 animate-pulse rounded-full bg-skeleton" />
                </span>
              </li>
            ))}
          </ul>
        ) : list.items.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-lg border border-line-subtle bg-raised px-6 py-16 text-center">
            <ShieldIcon size={28} className="text-dim" />
            <p className="type-h4 text-fg">{EMPTY[tab].title}</p>
            <p className="type-body-s max-w-[420px] text-soft">{EMPTY[tab].text}</p>
          </div>
        ) : (
          <>
            <ul className="flex flex-col gap-3">
              {list.items.map((r) => (
                <RequestCard key={r.id} request={r} onApprove={() => setApproving(r)} onReject={() => setRejecting(r)} />
              ))}
            </ul>
            {list.next && (
              <Button variant="secondary" className="self-center" disabled={list.loadingMore} onClick={() => void loadMore()}>
                {list.loadingMore ? "Đang tải" : "Tải thêm"}
              </Button>
            )}
          </>
        )}
      </section>

      <Sheet open={approving !== null} onClose={() => setApproving(null)} label="Duyệt yêu cầu" variant="responsive">
        {approving && <ApproveDrawer request={approving} onClose={() => setApproving(null)} onApprove={(input) => approve(approving, input)} />}
      </Sheet>

      <Sheet open={rejecting !== null} onClose={() => setRejecting(null)} label="Từ chối yêu cầu" variant="confirm">
        {rejecting && <RejectConfirm request={rejecting} onCancel={() => setRejecting(null)} onConfirm={(note) => void reject(rejecting, note)} />}
      </Sheet>

      <Toast message={toast} onDone={() => setToast(null)} />
    </>
  );
}

function RejectConfirm({ request, onCancel, onConfirm }: { request: RoleRequest; onCancel: () => void; onConfirm: (note: string) => void }) {
  const [note, setNote] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const error = validateRejectNote(note);
  return (
    <form
      noValidate
      className="flex flex-col gap-3 p-6"
      onSubmit={(e) => {
        e.preventDefault();
        setSubmitted(true);
        if (!error) onConfirm(note);
      }}
    >
      <h2 className="type-h3 text-fg">Từ chối yêu cầu?</h2>
      <p className="type-body-s text-soft">
        {personName(request.user)} vẫn là {ROLE_LABELS[request.from_role]}. Yêu cầu chuyển sang “Đã từ chối” và không hoàn tác được.
      </p>
      <TextareaField
        label="Lý do (lưu vào audit log)"
        value={note}
        error={submitted ? error : undefined}
        onChange={(e) => setNote(e.target.value)}
        data-autofocus
      />
      <div className="mt-3 flex justify-end gap-3">
        <Button variant="ghost" onClick={onCancel}>
          Huỷ
        </Button>
        <Button type="submit" variant="danger">
          Từ chối
        </Button>
      </div>
    </form>
  );
}
