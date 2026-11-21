"use client";

import { AdminLink as Link } from "@/components/admin/admin-link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { FilterChip } from "@/components/ui/chip";
import { AlertCircleIcon, ChevronDownIcon, ChevronRightIcon, ClockIcon, DownloadIcon } from "@/components/ui/icons";
import { Toast } from "@/components/ui/toast";
import {
  AWARD_EVENT_TYPES,
  AWARD_RANGES,
  AWARD_TYPE_LABELS,
  actorLabel,
  awardsToCsv,
  collectAwardPages,
  badgeAwardsApi,
  recipientsLabel,
  sinceFor,
  type AwardEvent,
  type AwardEventType,
  type AwardRange,
} from "@/lib/admin/badge-awards";
import { badgesApi, type AdminBadge } from "@/lib/admin/badges";
import { formatDateTime } from "@/lib/admin/format";
import { POSITION_LABELS } from "@/lib/admin-nav";
import { apiFetch } from "@/lib/api/client";
import { ApiError } from "@/lib/api/errors";
import { BadgeMedallion } from "./badge-medallion";

const awardsApi = badgeAwardsApi(apiFetch);
const api = badgesApi(apiFetch);

/** Rows fetched at most for one CSV export (pages of 20 until there is no next cursor). */
const CSV_MAX_ROWS = 5000;

function message(e: unknown): string {
  return e instanceof ApiError || e instanceof Error ? e.message : "Lỗi không rõ.";
}

const TYPE_STYLE: Record<AwardEventType, string> = {
  award: "bg-[rgba(249,254,77,0.12)] text-(--accent-text)",
  auto: "bg-(--blue-muted) text-(--role-member)",
  revoke: "bg-danger/10 text-danger",
};

function TypeTag({ type }: { type: AwardEventType }) {
  return <span className={`type-micro inline-flex items-center rounded-sm px-2 py-[3px] whitespace-nowrap ${TYPE_STYLE[type]}`}>{AWARD_TYPE_LABELS[type]}</span>;
}

/** "12/11 14:02" in Vietnam time (the year is in the CSV and the `<time>` attribute). */
function shortTime(iso: string): string {
  const full = formatDateTime(iso); // "14:02 12/11/2026" (vi-VN order)
  const date = /(\d{2}\/\d{2})\/\d{4}/.exec(full)?.[1];
  const time = /\d{2}:\d{2}/.exec(full)?.[0];
  return date && time ? `${date} ${time}` : full;
}

type Filters = { type: AwardEventType | null; badge: string | null; range: AwardRange };

function readFilters(params: URLSearchParams): Filters {
  const type = AWARD_EVENT_TYPES.find((t) => t === params.get("type")) ?? null;
  const range = AWARD_RANGES.find((r) => r.value === params.get("range"))?.value ?? "30";
  return { type, badge: params.get("badge") || null, range };
}

/** Figma "Lịch sử trao huy hiệu" (117:4683 / 117:4880): read-only, filters in the URL, CSV export. */
export function AwardHistory() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const filters = readFilters(params);
  const key = `${filters.type}|${filters.badge}|${filters.range}`;

  const [badges, setBadges] = useState<AdminBadge[]>([]);
  const [page, setPage] = useState<{ key: string; items: AwardEvent[]; next: string | null; loadingMore: boolean } | null>(null);
  const [error, setError] = useState<{ key: string; text: string } | null>(null);
  const [nonce, setNonce] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    api.list().then((rows) => alive && setBadges(rows), () => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const since = useMemo(() => sinceFor(filters.range), [filters.range]);
  const query = useCallback(
    (cursor: string | null) => awardsApi.history({ cursor, type: filters.type, badge: filters.badge, since }),
    [filters.type, filters.badge, since],
  );

  useEffect(() => {
    let alive = true;
    query(null).then(
      (p) => alive && setPage({ key, items: p.items, next: p.next_cursor, loadingMore: false }),
      (e: unknown) => alive && setError({ key, text: message(e) }),
    );
    return () => {
      alive = false;
    };
  }, [query, key, nonce]);

  const current = page?.key === key ? page : null;
  const loadError = error?.key === key ? error.text : null;

  const setFilter = (patch: Partial<Filters>) => {
    const next = { ...filters, ...patch };
    const q = new URLSearchParams();
    if (next.type) q.set("type", next.type);
    if (next.badge) q.set("badge", next.badge);
    if (next.range !== "30") q.set("range", next.range);
    const s = q.toString();
    setError(null);
    router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false });
  };

  const loadMore = async () => {
    if (!current || current.next === null) return;
    setPage({ ...current, loadingMore: true });
    try {
      const p = await query(current.next);
      setPage((loaded) => loaded?.key === key ? { key, items: [...loaded.items, ...p.items], next: p.next_cursor, loadingMore: false } : loaded);
    } catch (e) {
      setPage((loaded) => loaded?.key === key ? { ...loaded, loadingMore: false } : loaded);
      setExportError(`Không tải thêm được: ${message(e)}`);
    }
  };

  const exportCsv = async () => {
    setExporting(true);
    setExportError(null);
    try {
      const rows = await collectAwardPages(query, CSV_MAX_ROWS);
      const blob = new Blob([awardsToCsv(rows.slice(0, CSV_MAX_ROWS), POSITION_LABELS)], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `lich-su-huy-hieu-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setToast(`Đã xuất ${Math.min(rows.length, CSV_MAX_ROWS)} dòng.`);
    } catch (e) {
      setExportError(`Không xuất được CSV: ${message(e)}`);
    } finally {
      setExporting(false);
    }
  };

  const selectClass =
    "type-body-s h-10 w-full appearance-none rounded-md border border-line bg-raised pr-9 pl-3 text-fg outline-none focus-visible:border-accent focus-visible:shadow-[0_0_0_2px_#02040b,0_0_0_4px_var(--yellow)]";

  return (
    <>
      <nav aria-label="Vị trí" className="type-micro hidden items-center gap-2 text-dim lg:flex">
        <span>Admin</span>
        <ChevronRightIcon size={14} />
        <Link href="/admin/badges" className="transition-colors hover:text-fg">
          Huy hiệu
        </Link>
        <ChevronRightIcon size={14} />
        <span aria-current="page" className="text-soft">
          Lịch sử
        </span>
      </nav>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="type-h2 text-fg">Lịch sử trao huy hiệu</h1>
        <Button variant="secondary" size="s" icon={<DownloadIcon size={16} />} disabled={exporting} aria-busy={exporting || undefined} onClick={() => void exportCsv()}>
          {exporting ? "Đang xuất…" : "Xuất CSV"}
        </Button>
      </div>

      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div role="group" aria-label="Loại" className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0 md:pb-0">
          <FilterChip selected={filters.type === null} onClick={() => setFilter({ type: null })}>
            Tất cả
          </FilterChip>
          {AWARD_EVENT_TYPES.map((t) => (
            <FilterChip key={t} selected={filters.type === t} onClick={() => setFilter({ type: t })}>
              {AWARD_TYPE_LABELS[t]}
            </FilterChip>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2 md:flex md:w-auto">
          <label className="relative md:w-[220px]">
            <span className="sr-only">Lọc theo huy hiệu</span>
            <select value={filters.badge ?? ""} onChange={(e) => setFilter({ badge: e.target.value || null })} className={selectClass}>
              <option value="">Huy hiệu: tất cả</option>
              {filters.badge && !badges.some((b) => b.id === filters.badge) && <option value={filters.badge}>{filters.badge}</option>}
              {badges.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
            <ChevronDownIcon size={16} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-soft" />
          </label>
          <label className="relative md:w-[160px]">
            <span className="sr-only">Khoảng thời gian</span>
            <select value={filters.range} onChange={(e) => setFilter({ range: e.target.value as AwardRange })} className={selectClass}>
              {AWARD_RANGES.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
            <ChevronDownIcon size={16} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-soft" />
          </label>
        </div>
      </div>

      {exportError && (
        <div role="alert" className="flex items-start gap-3 rounded-lg border border-danger/50 bg-danger/10 p-4">
          <AlertCircleIcon className="mt-0.5 shrink-0 text-danger" />
          <p className="type-body-s flex-1 text-fg">{exportError}</p>
          <Button variant="ghost" size="s" onClick={() => setExportError(null)}>
            Đóng
          </Button>
        </div>
      )}

      <div aria-live="polite" className="sr-only">
        {current ? `${current.items.length} dòng${current.next ? ", còn nữa" : ""}` : ""}
      </div>

      {loadError ? (
        <div role="alert" className="flex flex-col items-start gap-3 rounded-lg border border-danger/50 bg-danger/10 p-5">
          <p className="type-body-s text-fg">Không tải được lịch sử: {loadError}</p>
          <Button
            variant="secondary"
            size="s"
            onClick={() => {
              setError(null);
              setNonce((n) => n + 1);
            }}
          >
            Thử lại
          </Button>
        </div>
      ) : current === null ? (
        <div aria-busy="true" aria-label="Đang tải lịch sử" className="flex flex-col gap-3">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-[64px] animate-pulse rounded-lg bg-skeleton" />
          ))}
        </div>
      ) : current.items.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-line-subtle bg-raised px-6 py-16 text-center">
          <ClockIcon size={28} className="text-dim" />
          <p className="type-h4 text-fg">Không có lượt trao nào</p>
          <p className="type-body-s max-w-[420px] text-soft">Thử bộ lọc khác hoặc khoảng thời gian dài hơn.</p>
        </div>
      ) : (
        <>
          {/* Desktop: table (scrolls inside its own box if narrow). */}
          <div className="overflow-x-auto rounded-lg border border-line max-md:hidden">
            <table className="w-full min-w-[880px] border-collapse text-left">
              <caption className="sr-only">Lịch sử trao và thu hồi huy hiệu, mới nhất trước</caption>
              <thead className="bg-raised">
                <tr className="type-micro text-dim">
                  <th scope="col" className="px-4 py-3 font-normal">Thời gian</th>
                  <th scope="col" className="px-4 py-3 font-normal">Loại</th>
                  <th scope="col" className="px-4 py-3 font-normal">Huy hiệu</th>
                  <th scope="col" className="px-4 py-3 font-normal">Người nhận</th>
                  <th scope="col" className="px-4 py-3 font-normal">Ghi chú</th>
                  <th scope="col" className="px-4 py-3 font-normal">Thực hiện bởi</th>
                </tr>
              </thead>
              <tbody>
                {current.items.map((r) => (
                  <tr key={r.id} className="border-t border-line-subtle align-middle">
                    <td className="type-micro px-4 py-4 whitespace-nowrap text-soft">
                      <time dateTime={r.at}>{shortTime(r.at)}</time>
                    </td>
                    <td className="px-4 py-4">
                      <TypeTag type={r.type} />
                    </td>
                    <td className="px-4 py-4">
                      <span className="flex items-center gap-2">
                        <BadgeMedallion icon={r.badge.icon} iconUrl={r.badge.icon_url} tone={r.badge.tone} size={24} />
                        <span className="type-body-s text-fg">{r.badge.name}</span>
                      </span>
                    </td>
                    <td className="type-body-s px-4 py-4 text-fg" title={r.recipients.length > 3 ? recipientsLabel(r.recipients.slice(0, 50)) : undefined}>
                      {recipientsLabel(r.recipients)}
                    </td>
                    <td className="type-body-s max-w-[220px] px-4 py-4 text-soft">{r.note ?? "—"}</td>
                    <td className={`type-body-s px-4 py-4 ${r.actor ? "text-fg" : "text-dim"}`}>{actorLabel(r.actor, POSITION_LABELS)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile: one card per row. */}
          <ul className="flex flex-col gap-3 md:hidden">
            {current.items.map((r) => (
              <li key={r.id} className="flex flex-col gap-2 rounded-lg border border-line bg-surface p-4">
                <div className="flex items-start gap-3">
                  <BadgeMedallion icon={r.badge.icon} iconUrl={r.badge.icon_url} tone={r.badge.tone} size={32} />
                  <div className="flex min-w-0 flex-1 flex-col">
                    <p className="type-label-s text-fg">{r.badge.name}</p>
                    <p className="type-body-s text-fg">{recipientsLabel(r.recipients)}</p>
                  </div>
                  <TypeTag type={r.type} />
                </div>
                {r.note && <p className="type-body-s text-soft">{r.note}</p>}
                <p className="type-micro text-dim">
                  <time dateTime={r.at}>{shortTime(r.at)}</time> · {actorLabel(r.actor, POSITION_LABELS)}
                </p>
              </li>
            ))}
          </ul>

          {current.next !== null && (
            <Button variant="secondary" className="self-center" disabled={current.loadingMore} onClick={() => void loadMore()}>
              {current.loadingMore ? "Đang tải" : "Tải thêm"}
            </Button>
          )}
        </>
      )}

      <p className="type-micro text-dim">Lịch sử không sửa hoặc xoá được. Thu hồi cũng ghi thành một dòng mới.</p>
      <Toast message={toast} onDone={() => setToast(null)} />
    </>
  );
}
