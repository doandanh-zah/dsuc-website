"use client";

import { useEffect, useState } from "react";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { RowMenu, type RowMenuItem } from "@/components/admin/users/row-menu";
import { DepartmentDrawer, RoleDrawer } from "@/components/admin/users/user-drawers";
import { Avatar } from "@/components/ui/avatar";
import { PositionBadge, RoleBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FilterChip } from "@/components/ui/chip";
import { AlertCircleIcon, SearchIcon, ShieldIcon, UserIcon, UsersIcon } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { Toast } from "@/components/ui/toast";
import { personName } from "@/lib/admin/parse";
import {
  adminUsersApi,
  joinedText,
  rangeText,
  USER_FILTERS,
  USERS_PAGE_SIZE,
  type AdminUser,
  type AdminUserPage,
  type UserFilter,
  type UserPatch,
} from "@/lib/admin/users";
import { relativeTime } from "@/lib/admin/format";
import { apiFetch } from "@/lib/api/client";
import { useMe } from "@/lib/api/use-me";
import { DEPARTMENTS } from "@/lib/profile/departments";

const api = adminUsersApi(apiFetch);
const SEARCH_DEBOUNCE_MS = 300;

const deptLabel = (d: string | null) => (d ? (DEPARTMENTS.find((x) => x.value === d)?.label ?? d) : "—");

/** "Hôm qua" for the last week, then 12.09.2025 (Figma "Tham gia"). */
function joined(iso: string): string {
  const recent = Date.now() - Date.parse(iso) < 7 * 86_400_000;
  return recent ? relativeTime(iso) : joinedText(iso);
}

type Editing = { user: AdminUser; kind: "role" | "department" };

/** Admin · Người dùng & ban (Figma 73:1016 desktop, 73:1323 mobile). */
export function UsersAdmin() {
  const { me } = useMe();
  const [query, setQuery] = useState("");
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<UserFilter>("all");
  const [offset, setOffset] = useState(0);
  const [page, setPage] = useState<AdminUserPage | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Search waits for a pause in typing and starts again from the first page.
  useEffect(() => {
    const t = setTimeout(() => {
      setQ(query);
      setOffset(0);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [query]);

  useEffect(() => {
    let alive = true;
    api.list({ q, filter, offset }).then(
      (loaded) => {
        if (!alive) return;
        setPage(loaded);
        setLoadError(null);
      },
      (error: unknown) => {
        if (!alive) return;
        setPage(null);
        setLoadError(error instanceof Error ? error.message : "Lỗi không xác định.");
      },
    );
    return () => {
      alive = false;
    };
  }, [q, filter, offset, nonce]);

  const reload = () => {
    setPage(null);
    setLoadError(null);
    setNonce((n) => n + 1);
  };

  const pickFilter = (next: UserFilter) => {
    setFilter(next);
    setOffset(0);
    setPage(null);
  };

  const save = async (user: AdminUser, patch: UserPatch) => {
    const updated = await api.update(user.id, patch);
    setEditing(null);
    setPage((cur) => cur && { ...cur, items: cur.items.map((u) => (u.id === updated.id ? updated : u)) });
    setToast(`Đã cập nhật ${personName(updated)}.`);
  };

  const menuItems = (user: AdminUser): RowMenuItem[] => {
    const profile = user.handle && user.role !== "community" ? `/members/${encodeURIComponent(user.handle)}` : null;
    return [
      { label: "Đổi role / position", icon: <ShieldIcon size={16} />, onSelect: () => setEditing({ user, kind: "role" }) },
      { label: "Chuyển ban", icon: <UsersIcon size={16} />, onSelect: () => setEditing({ user, kind: "department" }) },
      profile
        ? { label: "Xem hồ sơ", icon: <UserIcon size={16} />, href: profile }
        : { label: "Xem hồ sơ", icon: <UserIcon size={16} />, onSelect: () => {}, disabled: "Chỉ member và mentor có hồ sơ công khai." },
    ];
  };

  const items = page?.items ?? [];
  const total = page?.total ?? 0;
  const hasFilters = q.trim() !== "" || filter !== "all";

  return (
    <>
      <AdminPageHeader title="Người dùng & ban" description="Đổi role, position và ban. Mọi thay đổi ghi vào audit log." />

      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:gap-[10px]">
          <label className="flex h-[46px] items-center gap-[10px] rounded-md border border-line bg-raised px-[14px] focus-within:border-accent focus-within:shadow-[0_0_0_2px_#02040b,0_0_0_4px_var(--yellow)] md:h-10 md:w-[260px] md:shrink-0">
            <SearchIcon size={16} className="text-soft" />
            <span className="sr-only">Tìm người dùng</span>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm tên, email, handle…"
              maxLength={80}
              className="type-body-s min-w-0 flex-1 bg-transparent text-fg outline-none placeholder:text-dim"
            />
          </label>
          <div role="group" aria-label="Lọc theo role" className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0 md:pb-0">
            {USER_FILTERS.map((f) => (
              <FilterChip key={f.value} selected={filter === f.value} onClick={() => pickFilter(f.value)}>
                {f.label}
              </FilterChip>
            ))}
          </div>
        </div>

        <div aria-live="polite" className="sr-only">
          {page ? `${total} người dùng` : ""}
        </div>

        {loadError ? (
          <div role="alert" className="flex flex-col items-start gap-3 rounded-lg border border-danger/50 bg-danger/10 p-5">
            <p className="type-body-s flex items-center gap-2 text-fg">
              <AlertCircleIcon className="text-danger" />
              Không tải được danh sách: {loadError}
            </p>
            <Button variant="secondary" size="s" onClick={reload}>
              Thử lại
            </Button>
          </div>
        ) : page === null ? (
          <div aria-busy="true" aria-label="Đang tải" className="overflow-hidden rounded-lg border border-line-subtle">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="flex h-[60px] items-center gap-3 border-t border-line-subtle px-4 first:border-t-0">
                <span className="size-8 animate-pulse rounded-full bg-skeleton" />
                <span className="h-3 w-1/3 animate-pulse rounded-full bg-skeleton" />
              </div>
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-lg border border-line-subtle bg-raised px-6 py-14 text-center">
            <SearchIcon size={22} className="text-soft" />
            <p className="type-h4 text-fg">{hasFilters ? "Không có ai khớp bộ lọc" : "Chưa có người dùng"}</p>
            {hasFilters && (
              <Button
                variant="secondary"
                size="s"
                onClick={() => {
                  setQuery("");
                  pickFilter("all");
                }}
              >
                Xoá bộ lọc
              </Button>
            )}
          </div>
        ) : (
          <>
            {/* Mobile: one card per user (Figma 73:1323). */}
            <ul className="flex flex-col gap-3 md:hidden">
              {items.map((u) => (
                <li key={u.id} className="flex items-center gap-3 rounded-lg border border-line-subtle bg-surface p-4">
                  <Avatar name={personName(u)} src={u.avatar_url} size={48} />
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <p className="truncate text-[15px] leading-[1.3] font-medium text-fg">{personName(u)}</p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <RoleBadge role={u.role} />
                      {u.position && <PositionBadge position={u.position} />}
                    </div>
                    <p className="type-micro truncate text-dim">
                      Ban {deptLabel(u.department)}
                      {` · ${u.handle ? `@${u.handle}` : (u.email ?? "")}`}
                    </p>
                  </div>
                  <RowMenu label={`Thao tác cho ${personName(u)}`} items={menuItems(u)} />
                </li>
              ))}
            </ul>

            {/* Desktop table, scrolling sideways inside its own frame when narrow. */}
            <div className="hidden overflow-x-auto rounded-lg border border-line-subtle md:block" tabIndex={0} aria-label="Bảng người dùng">
              <table className="w-full min-w-[720px] border-collapse text-left">
                <thead className="bg-raised">
                  <tr className="type-micro h-11 text-dim">
                    <th scope="col" className="px-4 font-medium">Người dùng</th>
                    <th scope="col" className="w-[126px] pr-4 font-medium">Role</th>
                    <th scope="col" className="w-[156px] pr-4 font-medium">Position</th>
                    <th scope="col" className="w-[106px] pr-4 font-medium">Ban</th>
                    <th scope="col" className="w-[106px] pr-4 font-medium">Tham gia</th>
                    <th scope="col" className="w-[56px] pr-4 font-medium">
                      <span className="sr-only">Thao tác</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((u) => (
                    <tr key={u.id} className="h-[60px] border-t border-line-subtle bg-bg transition-colors hover:bg-surface">
                      <td className="px-4">
                        <div className="flex min-w-0 items-center gap-[10px]">
                          <Avatar name={personName(u)} src={u.avatar_url} size={32} />
                          <div className="flex min-w-0 flex-col gap-[2px]">
                            <span className="type-label-s truncate text-fg">{personName(u)}</span>
                            <span className="type-code truncate text-dim">{u.handle ? `@${u.handle}` : u.email}</span>
                          </div>
                        </div>
                      </td>
                      <td className="pr-4">
                        <RoleBadge role={u.role} />
                      </td>
                      <td className="pr-4">{u.position ? <PositionBadge position={u.position} /> : <span className="type-body-s text-dim">—</span>}</td>
                      <td className="type-body-s pr-4 text-soft">{deptLabel(u.department)}</td>
                      <td className="type-body-s pr-4 whitespace-nowrap text-soft">
                        <time dateTime={u.created_at}>{joined(u.created_at)}</time>
                      </td>
                      <td className="pr-4">
                        <RowMenu label={`Thao tác cho ${personName(u)}`} items={menuItems(u)} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between gap-3">
              <p className="type-micro text-dim">{rangeText(offset, items.length, total)}</p>
              <div className="flex gap-2">
                <Button variant="secondary" size="s" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - USERS_PAGE_SIZE))}>
                  Trước
                </Button>
                <Button variant="secondary" size="s" disabled={offset + items.length >= total} onClick={() => setOffset(offset + USERS_PAGE_SIZE)}>
                  Sau
                </Button>
              </div>
            </div>
          </>
        )}
      </div>

      <Sheet
        open={editing !== null}
        onClose={() => setEditing(null)}
        label={editing?.kind === "department" ? "Chuyển ban" : "Đổi role / position"}
        variant="responsive"
      >
        {editing?.kind === "role" && (
          <RoleDrawer user={editing.user} meId={me?.id ?? null} onClose={() => setEditing(null)} onSave={(patch) => save(editing.user, patch)} />
        )}
        {editing?.kind === "department" && (
          <DepartmentDrawer user={editing.user} meId={me?.id ?? null} onClose={() => setEditing(null)} onSave={(patch) => save(editing.user, patch)} />
        )}
      </Sheet>

      <Toast message={toast} onDone={() => setToast(null)} />
    </>
  );
}
