"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { FilterChip } from "@/components/ui/chip";
import { Field } from "@/components/ui/field";
import { AlertCircleIcon, ChevronDownIcon, ChevronRightIcon, ClockIcon, DownloadIcon, SparkleIcon, ZapIcon } from "@/components/ui/icons";
import { SelectField } from "@/components/ui/select-field";
import { Toast } from "@/components/ui/toast";
import type { AdminAudit, AuditAgent } from "@/lib/admin/audit";
import {
  AUDIT_KINDS,
  AUDIT_RANGES,
  AUDIT_VIA_AGENT_OPTIONS,
  DEFAULT_AUDIT_FILTERS,
  DIFF_PREVIEW_LINES,
  SYSTEM_ACTOR,
  actionLabel,
  actionOptions,
  actionTone,
  actorName,
  actorOptions,
  auditApi,
  auditDiffLines,
  auditFilterQuery,
  auditSummary,
  auditTime,
  auditToCsv,
  collectAuditPages,
  hasClientOnlyAuditFilter,
  isFiltered,
  readAuditFilters,
  recordLabel,
  tableOptions,
  toAuditServerQuery,
  type ActionTone,
  type AuditFilters,
  type AuditKind,
  type AuditServerQuery,
  type AuditViaAgent,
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

type Loaded = { key: string; items: AdminAudit[]; next: string | null; loadingMore: boolean; query: AuditServerQuery };

function isKindSelected(filters: AuditFilters, kind: AuditKind): boolean {
  if (kind === "role") return filters.table === "role_requests";
  if (kind === "agent") return filters.viaAgent === "1";
  if (kind === "direct") return filters.viaAgent === "0";
  return filters.action === kind;
}

function toggleKindPatch(filters: AuditFilters, kind: AuditKind): Partial<AuditFilters> {
  if (kind === "role") return { table: filters.table === "role_requests" ? null : "role_requests" };
  if (kind === "agent") return { viaAgent: filters.viaAgent === "1" ? null : "1" };
  if (kind === "direct") return { viaAgent: filters.viaAgent === "0" ? null : "0" };
  return { action: filters.action === kind ? null : kind };
}

/** Figma "Admin · Audit log" (74:2001 / 74:2200): read only, server-backed filters in the URL, rows open a diff. */
export function AuditLog() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const searchKey = params.toString();
  const filters = useMemo(() => readAuditFilters(new URLSearchParams(searchKey)), [searchKey]);
  const filterKey = useMemo(() => auditFilterQuery(filters), [filters]);

  const [page, setPage] = useState<Loaded | null>(null);
  const [error, setError] = useState<{ key: string; message: string } | null>(null);
  const [nonce, setNonce] = useState(0);
  const [people, setPeople] = useState<People>(() => new Map());
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  const [exporting, setExporting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const requestKey = `${filterKey}#${nonce}`;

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

  // Re-fetch from page 1 (cursor = null) whenever server-side filters change.
  useEffect(() => {
    let alive = true;
    const query = toAuditServerQuery(filters);
    api.list(null, query).then(
      (p) => {
        if (!alive) return;
        setError(null);
        setOpen(new Set());
        setPage({ key: requestKey, items: p.items, next: p.next_cursor, loadingMore: false, query });
      },
      (e: unknown) => {
        if (!alive) return;
        setError({ key: requestKey, message: message(e) });
      },
    );
    return () => {
      alive = false;
    };
    // `requestKey` captures `filterKey` (all fields of `filters`) and `nonce`.
  }, [requestKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const activePage = page && page.key === requestKey ? page : null;
  const activeError = error && error.key === requestKey ? error.message : null;

  const clientOnlyFilter = hasClientOnlyAuditFilter(filters);
  const rows = useMemo(() => {
    if (!activePage) return [];
    return clientOnlyFilter ? activePage.items.filter((r) => r.actor_user_id === null) : activePage.items;
  }, [activePage, clientOnlyFilter]);

  const setFilter = (patch: Partial<AuditFilters>) => {
    const next: AuditFilters = { ...filters, ...patch };
    if (patch.range !== undefined && patch.range !== "custom") {
      next.since = null;
      next.until = null;
    }
    setNotice(null);
    const q = auditFilterQuery(next);
    router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
  };

  const resetFilters = () => {
    setNotice(null);
    const q = auditFilterQuery(DEFAULT_AUDIT_FILTERS);
    router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
  };

  const loadMore = async () => {
    if (!activePage || activePage.next === null) return;
    const cursor = activePage.next;
    const query = activePage.query;
    const key = activePage.key;
    setPage({ ...activePage, loadingMore: true });
    try {
      const p = await api.list(cursor, query);
      setPage((cur) =>
        cur && cur.key === key && cur.next === cursor && cur.query === query
          ? {
              key,
              items: [...cur.items, ...p.items.filter((r) => !cur.items.some((c) => c.id === r.id))],
              next: p.next_cursor === cursor ? null : p.next_cursor,
              loadingMore: false,
              query,
            }
          : cur,
      );
    } catch (e) {
      setPage((cur) => (cur && cur.key === key && cur.query === query ? { ...cur, loadingMore: false } : cur));
      setNotice(`Không tải thêm được: ${message(e)}`);
    }
  };

  const exportCsv = useCallback(async () => {
    setExporting(true);
    setNotice(null);
    try {
      const query = toAuditServerQuery(filters);
      const all = await collectAuditPages((c) => api.list(c, query), CSV_MAX_ROWS);
      const picked = hasClientOnlyAuditFilter(filters) ? all.filter((r) => r.actor_user_id === null) : all;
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

  const loadedItems = activePage?.items ?? [];
  const actorIds = actorOptions(loadedItems, filters.actor, people);
  const actorSelect = [
    { value: SYSTEM_ACTOR, label: "Hệ thống" },
    ...actorIds.map((id) => ({ value: id, label: actorName(id, people) })),
  ];
  const tableSelect = tableOptions(loadedItems, filters.table).map((t) => ({ value: t, label: t }));
  const actionSelect = actionOptions(loadedItems, filters.action);
  const filtered = isFiltered(filters);
  const allChipSelected = filters.action === null && filters.viaAgent === null && filters.table !== "role_requests";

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

      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-[10px] md:grid-cols-3 lg:flex lg:flex-wrap lg:items-end">
          <SelectField
            label="Người làm"
            placeholder="Tất cả"
            options={actorSelect}
            value={filters.actor ?? ""}
            onChange={(e) => setFilter({ actor: e.target.value || null })}
            className="lg:w-[200px]"
          />
          <SelectField
            label="Bảng"
            placeholder="Tất cả"
            options={tableSelect}
            value={filters.table ?? ""}
            onChange={(e) => setFilter({ table: e.target.value || null })}
            className="lg:w-[180px]"
          />
          <SelectField
            label="Hành động"
            placeholder="Tất cả"
            options={actionSelect}
            value={filters.action ?? ""}
            onChange={(e) => setFilter({ action: e.target.value || null })}
            className="lg:w-[170px]"
          />
          <SelectField
            label="Nguồn"
            placeholder="Tất cả"
            options={AUDIT_VIA_AGENT_OPTIONS}
            value={filters.viaAgent ?? ""}
            onChange={(e) => setFilter({ viaAgent: (e.target.value || null) as AuditViaAgent | null })}
            className="lg:w-[150px]"
          />
          <SelectField
            label="Thời gian"
            options={AUDIT_RANGES}
            value={filters.range}
            onChange={(e) => setFilter({ range: e.target.value as AuditFilters["range"] })}
            className="col-span-2 md:col-span-1 lg:w-[160px]"
          />
        </div>

        {filters.range === "custom" && (
          <div className="grid grid-cols-1 gap-[10px] sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-end">
            <Field
              type="datetime-local"
              label="Từ thời điểm"
              value={filters.since ?? ""}
              onChange={(e) => setFilter({ range: "custom", since: e.target.value || null })}
              className="lg:w-[240px]"
            />
            <Field
              type="datetime-local"
              label="Đến thời điểm"
              value={filters.until ?? ""}
              onChange={(e) => setFilter({ range: "custom", until: e.target.value || null })}
              className="lg:w-[240px]"
            />
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div role="group" aria-label="Loại thao tác" className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:px-0 lg:pb-0">
            <FilterChip
              selected={allChipSelected}
              onClick={() => setFilter({ action: null, viaAgent: null, ...(filters.table === "role_requests" ? { table: null } : {}) })}
            >
              Tất cả
            </FilterChip>
            {AUDIT_KINDS.map((k) => (
              <FilterChip key={k.value} selected={isKindSelected(filters, k.value)} onClick={() => setFilter(toggleKindPatch(filters, k.value))}>
                {k.label}
              </FilterChip>
            ))}
          </div>
          {filtered && (
            <Button variant="ghost" size="s" onClick={resetFilters}>
              Xoá bộ lọc
            </Button>
          )}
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
        {activePage ? `${rows.length} dòng${activePage.next ? ", còn nữa" : ""}` : ""}
      </div>

      {activeError ? (
        <div role="alert" className="flex flex-col items-start gap-3 rounded-lg border border-danger/50 bg-danger/10 p-5">
          <p className="type-body-s text-fg">Không tải được audit log: {activeError}</p>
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
      ) : activePage === null ? (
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
              <p className="type-h4 text-fg">{filtered ? "Không có dòng nào khớp" : "Chưa có thay đổi nào"}</p>
              <p className="type-body-s max-w-[420px] text-soft">
                {filtered
                  ? clientOnlyFilter && activePage.next
                    ? "Thử bộ lọc khác, khoảng thời gian dài hơn, hoặc tải thêm dòng cũ hơn."
                    : "Thử bộ lọc khác hoặc khoảng thời gian dài hơn."
                  : "Mỗi thao tác của admin sẽ ghi một dòng ở đây."}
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

          {clientOnlyFilter && activePage.next !== null && (
            <p className="type-micro text-dim">Bộ lọc “Hệ thống” áp dụng trên {activePage.items.length} dòng đã tải. Tải thêm để tìm trong các dòng cũ hơn.</p>
          )}
          {activePage.next !== null && (
            <Button variant="secondary" className="self-center" disabled={activePage.loadingMore} aria-busy={activePage.loadingMore || undefined} onClick={() => void loadMore()}>
              {activePage.loadingMore ? "Đang tải" : "Tải thêm"}
            </Button>
          )}
        </>
      )}

      <Toast message={toast} onDone={() => setToast(null)} />
    </>
  );
}
