"use client";

import { AdminLink as Link } from "@/components/admin/admin-link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { RowMenu, type RowMenuItem } from "@/components/admin/users/row-menu";
import { Button, buttonClass } from "@/components/ui/button";
import { FilterChip } from "@/components/ui/chip";
import { AlertCircleIcon, AwardIcon, ChevronRightIcon, ClockIcon, LockIcon, PencilIcon, PlusIcon, SearchIcon, TrashIcon, UnlockIcon, UserIcon, UsersIcon } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { Toast } from "@/components/ui/toast";
import {
  BADGE_FILTER_LABELS,
  BADGE_FILTERS,
  badgeCounts,
  badgesApi,
  filterBadges,
  type AdminBadge,
  type BadgeFilter,
} from "@/lib/admin/badges";
import { apiFetch } from "@/lib/api/client";
import { ApiError } from "@/lib/api/errors";
import { AwardDrawer, type AwardMode } from "./award-drawer";
import { BadgeMedallion, BadgeModeTag } from "./badge-medallion";

const api = badgesApi(apiFetch);

export const editHref = (b: AdminBadge) => `/admin/badges/edit?id=${encodeURIComponent(b.id)}`;

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError || e instanceof Error) return e.message;
  return "Lỗi không rõ.";
}

/** Figma "Admin · Huy hiệu" (116:3688 / 116:3928): filter, search and one card per badge. */
export function BadgesAdmin() {
  const [badges, setBadges] = useState<AdminBadge[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [filter, setFilter] = useState<BadgeFilter>("all");
  const [query, setQuery] = useState("");
  const [deleting, setDeleting] = useState<AdminBadge | null>(null);
  const [awarding, setAwarding] = useState<{ mode: AwardMode; badgeId?: string } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let alive = true;
    api.list().then(
      (rows) => {
        if (!alive) return;
        setBadges(rows);
        setLoadError(null);
      },
      (e: unknown) => alive && setLoadError(errorMessage(e)),
    );
    return () => {
      alive = false;
    };
  }, [nonce]);

  const reload = useCallback(() => {
    setLoadError(null);
    setBadges(null);
    setNonce((n) => n + 1);
  }, []);

  const counts = useMemo(() => (badges ? badgeCounts(badges) : null), [badges]);
  const shown = useMemo(() => (badges ? filterBadges(badges, filter, query) : []), [badges, filter, query]);

  const replace = (next: AdminBadge) => setBadges((rows) => rows?.map((b) => (b.id === next.id ? next : b)) ?? rows);

  const toggleHidden = async (b: AdminBadge) => {
    setActionError(null);
    try {
      const next = await api.update(b.id, { hidden: !b.hidden });
      replace(next);
      setToast(next.hidden ? `Đã ẩn “${b.name}”. Người đã có vẫn giữ.` : `Đã hiện lại “${b.name}”.`);
    } catch (e) {
      setActionError(`Không đổi được trạng thái: ${errorMessage(e)}`);
    }
  };

  const remove = async (b: AdminBadge) => {
    setDeleting(null);
    setActionError(null);
    try {
      await api.remove(b.id);
      setBadges((rows) => rows?.filter((x) => x.id !== b.id) ?? rows);
      setToast(`Đã xoá “${b.name}”.`);
    } catch (e) {
      setActionError(
        e instanceof ApiError && e.code === "badge_has_holders"
          ? `Không xoá được “${b.name}”: đã có người nhận. Hãy ẩn huy hiệu thay vì xoá.`
          : `Không xoá được: ${errorMessage(e)}`,
      );
      reload();
    }
  };

  const menu = (b: AdminBadge): RowMenuItem[] => [
    { label: "Sửa", icon: <PencilIcon size={16} />, href: editHref(b) },
    {
      label: "Trao huy hiệu",
      icon: <UserIcon size={16} />,
      disabled: b.hidden ? "Huy hiệu đang ẩn" : undefined,
      onSelect: () => setAwarding({ mode: "award", badgeId: b.id }),
    },
    {
      label: "Thu hồi",
      icon: <UserIcon size={16} />,
      disabled: b.holders_count === 0 ? "Chưa ai có" : undefined,
      onSelect: () => setAwarding({ mode: "revoke", badgeId: b.id }),
    },
    {
      label: b.hidden ? "Hiện lại" : "Ẩn huy hiệu",
      icon: b.hidden ? <UnlockIcon size={16} /> : <LockIcon size={16} />,
      onSelect: () => void toggleHidden(b),
    },
    {
      label: "Xoá",
      icon: <TrashIcon size={16} />,
      danger: true,
      disabled: b.holders_count > 0 ? "Đã có người nhận: chỉ ẩn được" : undefined,
      onSelect: () => setDeleting(b),
    },
  ];

  const filtered = filter !== "all" || query.trim() !== "";

  return (
    <>
      <AdminPageHeader
        title="Huy hiệu"
        description="Huy hiệu tự động theo điều kiện học tập, hoặc admin trao tay. Mọi thay đổi ghi vào audit log."
        action={
          <div className="flex flex-wrap items-center gap-3 max-lg:w-full">
            <Link href="/admin/badges/history" className={buttonClass("ghost", "s", "max-lg:order-3")}>
              Lịch sử trao
              <ClockIcon size={16} />
            </Link>
            <Button variant="secondary" size="s" icon={<UserIcon size={16} />} className="max-lg:order-2" disabled={!badges} onClick={() => setAwarding({ mode: "award" })}>
              Trao / thu hồi
            </Button>
            <Link href="/admin/badges/new" className={buttonClass("primary", "s", "max-lg:order-1 max-lg:flex-1")}>
              Tạo huy hiệu
              <PlusIcon size={16} />
            </Link>
          </div>
        }
      />

      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div role="group" aria-label="Lọc huy hiệu" className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0 md:pb-0">
          {BADGE_FILTERS.map((f) => (
            <FilterChip key={f} selected={filter === f} onClick={() => setFilter(f)}>
              {BADGE_FILTER_LABELS[f]}
              {counts && ` · ${counts[f]}`}
            </FilterChip>
          ))}
        </div>
        <label className="flex h-[46px] items-center gap-[10px] rounded-md border border-line bg-raised px-[14px] focus-within:border-accent focus-within:shadow-[0_0_0_2px_#02040b,0_0_0_4px_var(--yellow)] md:h-10 md:w-[260px] md:shrink-0">
          <SearchIcon size={16} className="text-soft" />
          <span className="sr-only">Tìm huy hiệu</span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm huy hiệu"
            maxLength={80}
            className="type-body-s min-w-0 flex-1 bg-transparent text-fg outline-none placeholder:text-dim"
          />
        </label>
      </div>

      <div aria-live="polite" className="sr-only">
        {badges ? `${shown.length} huy hiệu` : ""}
      </div>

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
          <p className="type-body-s text-fg">Không tải được danh sách huy hiệu: {loadError}</p>
          <Button variant="secondary" size="s" onClick={reload}>
            Thử lại
          </Button>
        </div>
      ) : badges === null ? (
        <ul aria-busy="true" aria-label="Đang tải huy hiệu" className="grid gap-3 md:grid-cols-2 md:gap-4 xl:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <li key={i} className="flex items-center gap-4 rounded-lg border border-line-subtle bg-surface p-4 md:h-[200px] md:items-start md:p-5">
              <span className="size-12 shrink-0 animate-pulse rounded-full bg-skeleton md:size-14" />
              <span className="flex flex-1 flex-col gap-2 pt-1">
                <span className="h-3 w-1/2 animate-pulse rounded-full bg-skeleton" />
                <span className="h-3 w-3/4 animate-pulse rounded-full bg-skeleton" />
              </span>
            </li>
          ))}
        </ul>
      ) : shown.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-line-subtle bg-raised px-6 py-16 text-center">
          <AwardIcon size={28} className="text-dim" />
          <p className="type-h4 text-fg">{filtered ? "Không có huy hiệu nào khớp" : "Chưa có huy hiệu"}</p>
          <p className="type-body-s max-w-[420px] text-soft">
            {filtered
              ? "Thử bộ lọc khác hoặc xoá từ khoá tìm kiếm."
              : "Tạo huy hiệu đầu tiên: tự động theo điều kiện học tập, hoặc để admin trao tay."}
          </p>
          {filtered && (
            <Button
              variant="secondary"
              size="s"
              onClick={() => {
                setFilter("all");
                setQuery("");
              }}
            >
              Xoá bộ lọc
            </Button>
          )}
        </div>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 md:gap-4 xl:grid-cols-3">
          {shown.map((b) => (
            <BadgeCard key={b.id} badge={b} menu={menu(b)} />
          ))}
        </ul>
      )}

      <Sheet open={deleting !== null} onClose={() => setDeleting(null)} label="Xoá huy hiệu" variant="confirm">
        {deleting && (
          <div className="flex flex-col gap-3 p-6">
            <h2 className="type-h3 text-fg">Xoá “{deleting.name}”?</h2>
            <p className="type-body-s text-soft">Chưa ai có huy hiệu này. Xoá xong không khôi phục được; thao tác được ghi vào audit log.</p>
            <div className="mt-3 flex justify-end gap-3">
              <Button variant="ghost" onClick={() => setDeleting(null)} data-autofocus>
                Huỷ
              </Button>
              <Button variant="danger" icon={<TrashIcon size={16} />} onClick={() => void remove(deleting)}>
                Xoá
              </Button>
            </div>
          </div>
        )}
      </Sheet>

      <Sheet open={awarding !== null} onClose={() => setAwarding(null)} label="Trao hoặc thu hồi huy hiệu" variant="responsive">
        {awarding && badges && (
          <AwardDrawer
            badges={badges}
            initialMode={awarding.mode}
            initialBadgeId={awarding.badgeId}
            onClose={() => setAwarding(null)}
            onDone={(text) => {
              setAwarding(null);
              setToast(text);
              reload();
            }}
          />
        )}
      </Sheet>

      <Toast message={toast} onDone={() => setToast(null)} />
    </>
  );
}

function BadgeCard({ badge: b, menu }: { badge: AdminBadge; menu: RowMenuItem[] }) {
  const holders = `${b.holders_count} người có`;
  return (
    <li
      className={`relative flex items-center gap-3 rounded-lg border bg-surface p-4 transition-colors focus-within:border-line-strong hover:border-line-strong md:flex-col md:items-stretch md:gap-0 md:p-5 ${
        b.hidden ? "border-line-subtle opacity-80" : "border-line"
      }`}
    >
      <div className="flex min-w-0 flex-1 items-center gap-3 md:items-start md:gap-4 md:pb-5">
        <span className="md:hidden">
          <BadgeMedallion icon={b.icon} iconUrl={b.icon_url} tone={b.tone} size={44} />
        </span>
        <span className="max-md:hidden">
          <BadgeMedallion icon={b.icon} iconUrl={b.icon_url} tone={b.tone} size={56} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 className="type-body-m font-medium text-fg">
            {/* The whole card opens the editor; the "…" menu sits above the link. */}
            <Link href={editHref(b)} className="after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none">
              {b.name}
            </Link>
          </h2>
          {b.description && <p className="type-body-s line-clamp-2 text-soft max-md:hidden">{b.description}</p>}
          <p className="flex flex-wrap items-center gap-2 md:hidden">
            <BadgeModeTag mode={b.mode} />
            {b.hidden && <span className="type-micro text-dim">Đang ẩn</span>}
            <span className="type-micro text-dim">{b.holders_count} người</span>
          </p>
        </div>
        <span className="relative z-10 max-md:hidden">
          <RowMenu label={`Thao tác cho ${b.name}`} items={menu} />
        </span>
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-line-subtle pt-5 max-md:hidden">
        <span className="flex items-center gap-2">
          <BadgeModeTag mode={b.mode} />
          {b.hidden && <span className="type-micro rounded-sm border border-line px-2 py-[2px] text-dim">Đang ẩn</span>}
        </span>
        <span className="type-micro flex items-center gap-2 text-dim">
          <UsersIcon size={14} />
          {holders}
        </span>
      </div>
      <ChevronRightIcon size={18} className="shrink-0 text-soft md:hidden" />
    </li>
  );
}
