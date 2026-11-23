"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { FilterChip } from "@/components/ui/chip";
import { AlertCircleIcon, ChevronDownIcon, ChevronRightIcon, ClockIcon, DownloadIcon, SparkleIcon, ZapIcon } from "@/components/ui/icons";
import { SelectField } from "@/components/ui/select-field";
import { Toast } from "@/components/ui/toast";
import type { AdminAudit, AuditAgent } from "@/lib/admin/audit";
import {
  AUDIT_KINDS,
  AUDIT_RANGES,
  DIFF_PREVIEW_LINES,
  SYSTEM_ACTOR,
  actionLabel,
  actionTone,
  actorName,
  actorOptions,
  auditApi,
  auditDiffLines,
  auditFilterQuery,
  auditSince,
  auditSummary,
  auditTime,
  auditToCsv,
  collectAuditPages,
  filterAudit,
  readAuditFilters,
  recordLabel,
  tableOptions,
  type ActionTone,
  type AuditFilters,
  type People,
} from "@/lib/admin/audit-view";
import type { AdminPerson } from "@/lib/admin/parse";
import { adminUsersApi } from "@/lib/admin/users";
import { apiFetch } from "@/lib/api/client";
import { ApiError } from "@/lib/api/errors";

const api = auditApi(apiFetch);
const usersApi = adminUsersApi(apiFetch);

/** Rows fetched at most for one CSV export. */
const CSV_MAX_ROWS = 5000;
/** Pages of 100 users read once to put names on actor ids (best effort; ids stay visible otherwise). */
const USER_PAGES = 5;

function message(e: unknown): string {
  return e instanceof ApiError || e instanceof Error ? e.message : "Lỗi không rõ.";
}

const TONE_STYLE: Record<ActionTone, string> = {
  create: "bg-(--success-bg) text-(--success-text)",
  update: "bg-(--blue-muted) text-(--role-member)",
  danger: "bg-danger/10 text-danger",
  approve: "bg-[rgba(249,254,77,0.12)] text-(--accent-text)",
  neutral: "bg-surface-hover text-soft",
};

function ActionTag({ row }: { row: AdminAudit }) {
  return (
    <span className={`type-micro inline-flex items-center rounded-sm px-2 py-[2px] whitespace-nowrap uppercase ${TONE_STYLE[actionTone(row.action)]}`}>
      {actionLabel(row)}
    </span>
  );
}

/** Figma 161:7411 / 161:7623: "⚡ Agent · <client>" next to the admin who granted the agent. */
function AgentChip({ agent }: { agent: AuditAgent }) {
  return (
    <span className="type-micro inline-flex max-w-full min-w-0 items-center gap-1 rounded-sm bg-(--blue-muted) px-[6px] py-[2px] text-(--role-member) uppercase" title={`Agent · ${agent.client_name}`}>
      <ZapIcon size={12} className="text-(--role-member)" />
      <span className="truncate">Agent · {agent.client_name}</span>
    </span>
  );
}

function Actor({ id, people, agent = null, stacked = false }: { id: string | null; people: People; agent?: AuditAgent | null; stacked?: boolean }) {
  const name = actorName(id, people);
  const person = id ? people.get(id) : undefined;
  return (
    <span className="flex min-w-0 items-center gap-2" title={id ?? undefined}>
      {id === null ? (
        <span aria-hidden="true" className="inline-flex size-8 shrink-0 items-center justify-center rounded-full border border-line bg-surface-hover text-soft">
          <SparkleIcon size={16} />
        </span>
      ) : (
        <Avatar name={person ? name : "?"} src={person?.avatar_url} size={32} />
      )}
      <span className={`flex min-w-0 gap-1 ${stacked ? "flex-col items-start" : "flex-wrap items-center gap-x-2"}`}>
        <span className={`type-label-s max-w-full truncate ${id === null ? "text-soft" : "text-fg"}`}>{name}</span>
        {agent && <AgentChip agent={agent} />}
      </span>
    </span>
  );
}

/** The before/after snapshots as a text diff (React escapes every value: no HTML is rendered). */
function Diff({ row }: { row: AdminAudit }) {
  const lines = useMemo(() => auditDiffLines(row.before, row.after), [row.before, row.after]);
  const [all, setAll] = useState(false);
  const shown = all ? lines : lines.slice(0, DIFF_PREVIEW_LINES);
  return (
    <div role="group" aria-label="Thay đổi trước và sau" className="flex flex-col gap-2 rounded-md border border-line-subtle bg-bg px-4 py-3">
      {lines.length === 0 ? (
        <p className="type-body-s text-dim">Không có dữ liệu trước / sau.</p>
      ) : (
        <pre className="type-code overflow-x-auto break-words whitespace-pre-wrap text-soft">
          {shown.map((l, i) => (
            <span key={`${l.sign}${l.key}${i}`} className={`block ${l.sign === "-" ? "text-danger" : l.sign === "+" ? "text-(--success-text)" : "text-fg"}`}>
              <span aria-hidden="true" className="inline-block w-5 select-none">
                {l.sign === " " ? "" : l.sign}
              </span>
              <span className="sr-only">{l.sign === "-" ? "Trước: " : l.sign === "+" ? "Sau: " : ""}</span>
              {`"${l.key}": ${l.value}`}
            </span>
          ))}
        </pre>
      )}
      {lines.length > DIFF_PREVIEW_LINES && (
        <Button variant="ghost" size="s" className="self-start" onClick={() => setAll((v) => !v)}>
          {all ? "Thu gọn" : `Hiện tất cả ${lines.length} dòng`}
        </Button>
      )}
    </div>
  );
}

type Loaded = { items: AdminAudit[]; next: string | null; loadingMore: boolean };

/** Figma "Admin · Audit log" (74:2001 / 74:2200): read only, filters in the URL, rows open a diff. */
export function AuditLog() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const filters = readAuditFilters(params);

  const [page, setPage] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);
  const [people, setPeople] = useState<People>(() => new Map());
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  const [exporting, setExporting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Names for actor ids: the admin user list, read once. A failure only leaves ids unnamed.
  useEffect(() => {
    let alive = true;
    (async () => {
      const found = new Map<string, AdminPerson>();
      let cursor: string | null = null;
      for (let i = 0; i < USER_PAGES; i++) {
        const p = await usersApi.list({ q: "", filter: "all", limit: 100, cursor });
        for (const u of p.items) found.set(u.id, u);
        if (!alive) return;
        setPeople(new Map(found));
        if (!p.next_cursor || p.next_cursor === cursor) break;
        cursor = p.next_cursor;
      }
    })().catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    let alive = true;
    api.list(null).then(
      (p) => alive && setPage({ items: p.items, next: p.next_cursor, loadingMore: false }),
      (e: unknown) => alive && setError(message(e)),
    );
    return () => {
      alive = false;
    };
  }, [nonce]);

  const rangeKey = filters.range;
  // Recomputed when the range changes or new rows arrive, so "7 ngày qua" stays relative to now.
  const since = useMemo(() => auditSince(rangeKey), [rangeKey, page]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = useMemo(() => (page ? filterAudit(page.items, filters, since) : []), [page, filters, since]);

  const setFilter = (patch: Partial<AuditFilters>) => {
    const q = auditFilterQuery({ ...filters, ...patch });
    router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
  };

  const loadMore = async () => {
    if (!page || page.next === null) return;
    const cursor = page.next;
    setPage({ ...page, loadingMore: true });
    try {
      const p = await api.list(cursor);
      setPage((cur) => (cur && cur.next === cursor ? { items: [...cur.items, ...p.items.filter((r) => !cur.items.some((c) => c.id === r.id))], next: p.next_cursor === cursor ? null : p.next_cursor, loadingMore: false } : cur));
    } catch (e) {
      setPage((cur) => (cur ? { ...cur, loadingMore: false } : cur));
      setNotice(`Không tải thêm được: ${message(e)}`);
    }
  };

  const exportCsv = useCallback(async () => {
    setExporting(true);
    setNotice(null);
    try {
      const all = await collectAuditPages((c) => api.list(c), CSV_MAX_ROWS);
      const picked = filterAudit(all, filters, auditSince(filters.range));
      const blob = new Blob([auditToCsv(picked, people)], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `audit-log-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setToast(`Đã xuất ${picked.length} dòng.`);
    } catch (e) {
      setNotice(`Không xuất được CSV: ${message(e)}`);
    } finally {
      setExporting(false);
    }
  }, [filters, people]);

  const toggle = (id: string) =>
    setOpen((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const loadedItems = page?.items ?? [];
  const actorIds = actorOptions(loadedItems, filters.actor);
  const actorSelect = [
    { value: SYSTEM_ACTOR, label: "Hệ thống" },
    ...actorIds.map((id) => ({ value: id, label: actorName(id, people) })),
  ];
  const tableSelect = tableOptions(loadedItems, filters.table).map((t) => ({ value: t, label: t }));
  const narrowed = filters.actor !== null || filters.table !== null || filters.kind !== null;

  return (
    <>
      <AdminPageHeader
        title="Audit log"
        description="Mọi thay đổi của admin. Chỉ đọc, không sửa hay xoá được."
        action={
          <Button variant="secondary" icon={<DownloadIcon size={18} />} disabled={exporting} aria-busy={exporting || undefined} onClick={() => void exportCsv()} className="max-lg:hidden">
            {exporting ? "Đang xuất…" : "Xuất CSV"}
          </Button>
        }
      />

      <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-end lg:gap-[10px]">
        <div role="group" aria-label="Loại thao tác" className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 pb-1 lg:order-last lg:mx-0 lg:mb-[6px] lg:px-0 lg:pb-0">
          <FilterChip selected={filters.kind === null} onClick={() => setFilter({ kind: null })}>
            Tất cả
          </FilterChip>
          {AUDIT_KINDS.map((k) => (
            <FilterChip key={k.value} selected={filters.kind === k.value} onClick={() => setFilter({ kind: k.value })}>
              {k.label}
            </FilterChip>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-[10px] md:grid-cols-3 lg:flex">
          <SelectField
            label="Người làm"
            placeholder="Tất cả"
            options={actorSelect}
            value={filters.actor ?? ""}
            onChange={(e) => setFilter({ actor: e.target.value || null })}
            className="lg:w-[220px]"
          />
          <SelectField
            label="Bảng"
            placeholder="Tất cả"
            options={tableSelect}
            value={filters.table ?? ""}
            onChange={(e) => setFilter({ table: e.target.value || null })}
            className="lg:w-[220px]"
          />
          <SelectField
            label="Thời gian"
            options={AUDIT_RANGES}
            value={filters.range}
            onChange={(e) => setFilter({ range: e.target.value as AuditFilters["range"] })}
            className="col-span-2 md:col-span-1 lg:w-[220px]"
          />
        </div>
      </div>

      {notice && (
        <div role="alert" className="flex items-start gap-3 rounded-lg border border-danger/50 bg-danger/10 p-4">
          <AlertCircleIcon className="mt-0.5 shrink-0 text-danger" />
          <p className="type-body-s flex-1 text-fg">{notice}</p>
          <Button variant="ghost" size="s" onClick={() => setNotice(null)}>
            Đóng
          </Button>
        </div>
      )}

      <div aria-live="polite" className="sr-only">
        {page ? `${rows.length} dòng khớp trên ${page.items.length} dòng đã tải${page.next ? ", còn nữa" : ""}` : ""}
      </div>

      {error ? (
        <div role="alert" className="flex flex-col items-start gap-3 rounded-lg border border-danger/50 bg-danger/10 p-5">
          <p className="type-body-s text-fg">Không tải được audit log: {error}</p>
          <Button
            variant="secondary"
            size="s"
            onClick={() => {
              setError(null);
              setPage(null);
              setNonce((n) => n + 1);
            }}
          >
            Thử lại
          </Button>
        </div>
      ) : page === null ? (
        <div aria-busy="true" aria-label="Đang tải audit log" className="flex flex-col gap-3">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-[72px] animate-pulse rounded-lg bg-skeleton" />
          ))}
        </div>
      ) : (
        <>
          {rows.length === 0 ? (
            <div className="flex flex-col items-center gap-3 rounded-lg border border-line-subtle bg-raised px-6 py-16 text-center">
              <ClockIcon size={28} className="text-dim" />
              <p className="type-h4 text-fg">{page.items.length === 0 ? "Chưa có thay đổi nào" : "Không có dòng nào khớp"}</p>
              <p className="type-body-s max-w-[420px] text-soft">
                {page.items.length === 0
                  ? "Mỗi thao tác của admin sẽ ghi một dòng ở đây."
                  : page.next
                    ? "Thử bộ lọc khác, khoảng thời gian dài hơn, hoặc tải thêm dòng cũ hơn."
                    : "Thử bộ lọc khác hoặc khoảng thời gian dài hơn."}
              </p>
            </div>
          ) : (
            <ul aria-label="Nhật ký" className="flex flex-col gap-3 lg:gap-0 lg:overflow-hidden lg:rounded-lg lg:border lg:border-line">
              {rows.map((r) => {
                const expanded = open.has(r.id);
                const panelId = `audit-${r.id}`;
                const record = `${r.table_name} · ${recordLabel(r, people)}`;
                const summary = auditSummary(r);
                return (
                  <li key={r.id} className={`rounded-lg border border-line bg-surface lg:rounded-none lg:border-0 lg:border-t lg:first:border-t-0 ${expanded ? "lg:bg-raised" : "lg:bg-transparent"}`}>
                    <button
                      type="button"
                      aria-expanded={expanded}
                      aria-controls={panelId}
                      onClick={() => toggle(r.id)}
                      className="flex w-full flex-col items-stretch gap-2 rounded-lg p-4 text-left outline-none hover:bg-surface-hover focus-visible:shadow-[inset_0_0_0_2px_var(--yellow)] lg:grid lg:min-h-[72px] lg:grid-cols-[100px_240px_120px_minmax(0,240px)_minmax(0,1fr)_16px] lg:items-center lg:gap-4 lg:rounded-none lg:px-4 lg:py-3"
                    >
                      {/* Desktop cells */}
                      <time dateTime={r.created_at} className="type-code text-dim max-lg:hidden">
                        {auditTime(r.created_at)}
                      </time>
                      <span className="max-lg:hidden">
                        <Actor id={r.actor_user_id} people={people} agent={r.via_agent} stacked />
                      </span>
                      <span className="max-lg:hidden">
                        <ActionTag row={r} />
                      </span>
                      <span className="type-code truncate text-fg max-lg:hidden" title={record}>
                        {record}
                      </span>
                      <span className="type-body-s truncate text-soft max-lg:hidden" title={summary}>
                        {summary}
                      </span>
                      <span className="text-soft max-lg:hidden">{expanded ? <ChevronDownIcon size={16} /> : <ChevronRightIcon size={16} />}</span>

                      {/* Mobile card */}
                      <span className="flex items-center gap-2 lg:hidden">
                        <ActionTag row={r} />
                        <time dateTime={r.created_at} className="type-code text-dim">
                          {auditTime(r.created_at)}
                        </time>
                        <span className="ml-auto text-soft">{expanded ? <ChevronDownIcon size={16} /> : <ChevronRightIcon size={16} />}</span>
                      </span>
                      <span className="type-code break-words text-fg lg:hidden">{record}</span>
                      <span className="type-body-s break-words text-soft lg:hidden">{summary}</span>
                      <span className="lg:hidden">
                        <Actor id={r.actor_user_id} people={people} agent={r.via_agent} />
                      </span>
                    </button>
                    {expanded && (
                      <div id={panelId} className="px-4 pb-4">
                        <Diff row={r} />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {(narrowed || filters.range !== "all") && page.next !== null && (
            <p className="type-micro text-dim">Bộ lọc áp dụng trên {page.items.length} dòng đã tải. Tải thêm để tìm trong các dòng cũ hơn.</p>
          )}
          {page.next !== null && (
            <Button variant="secondary" className="self-center" disabled={page.loadingMore} aria-busy={page.loadingMore || undefined} onClick={() => void loadMore()}>
              {page.loadingMore ? "Đang tải" : "Tải thêm"}
            </Button>
          )}
        </>
      )}

      <Toast message={toast} onDone={() => setToast(null)} />
    </>
  );
}
