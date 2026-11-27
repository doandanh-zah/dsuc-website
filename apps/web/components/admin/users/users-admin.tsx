"use client";

import { useEffect, useRef, useState } from "react";
import { useDomainHost, useDomainPort } from "@/components/site/use-domain-host";
import { publicSiteHref } from "@/lib/admin-url";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { useDepartments } from "@/components/admin/admin-counts";
import { DepartmentsPanel } from "@/components/admin/users/departments-panel";
import { RowMenu, type RowMenuItem } from "@/components/admin/users/row-menu";
import { CreateUserDrawer, DepartmentDrawer, HandleDrawer, LockConfirm, RoleDrawer } from "@/components/admin/users/user-drawers";
import { Avatar } from "@/components/ui/avatar";
import { LeadBadge, LockedBadge, PositionBadge, RoleBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FilterChip } from "@/components/ui/chip";
import { AlertCircleIcon, LockIcon, PencilIcon, PlusIcon, SearchIcon, ShieldIcon, UnlockIcon, UserIcon, UsersIcon } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { Toast } from "@/components/ui/toast";
import { personName } from "@/lib/admin/parse";
import {
  adminUsersApi,
  joinedText,
  matchUsers,
  rangeText,
  USER_FILTERS,
  USERS_PAGE_SIZE,
  type AdminUser,
  type AdminUserCreate,
  type AdminUserPage,
  type UserFilter,
  type UserPatch,
} from "@/lib/admin/users";
import { relativeTime } from "@/lib/admin/format";
import { featuredActionDisabledReason, featuredSaveError } from "@/lib/admin/featured-members";
import { apiFetch } from "@/lib/api/client";
import { useMe } from "@/lib/api/use-me";
import { isAdmin } from "@/lib/auth/roles";
import { departmentName, ledDepartment, type Department } from "@/lib/admin/departments";

const api = adminUsersApi(apiFetch);
const SEARCH_DEBOUNCE_MS = 300;


/** "Hôm qua" for the last week, then 12.09.2025 (Figma "Tham gia"). */
function joined(iso: string): string {
  const recent = Date.now() - Date.parse(iso) < 7 * 86_400_000;
  return recent ? relativeTime(iso) : joinedText(iso);
}

type Editing = { user: AdminUser; kind: "role" | "department" | "lock" | "handle" };

/** Admin positions keep their shield badge; otherwise a department lead shows "Trưởng ban". */
function PositionCell({ user, departments }: { user: AdminUser; departments: Department[] }) {
  if (user.position && isAdmin(user)) return <PositionBadge position={user.position} />;
  if (ledDepartment(departments, user.id)) return <LeadBadge />;
  if (user.position) return <PositionBadge position={user.position} />;
  return null;
}

function PreProvisionedBadge() {
  return (
    <span className="type-micro inline-flex shrink-0 items-center rounded-sm border border-line bg-surface-hover px-2 py-0.5 whitespace-nowrap text-soft">
      Chưa đăng nhập
    </span>
  );
}

function FeaturedBadge() {
  return <span className="type-micro inline-flex shrink-0 items-center rounded-sm border border-line bg-raised px-2 py-0.5 whitespace-nowrap text-fg">Nổi bật</span>;
}

/** Admin · Người dùng & ban (Figma 73:1016 desktop, 73:1323 mobile). */
export function UsersAdmin() {
  const hostname = useDomainHost();
  const port = useDomainPort();
  const { me, refresh: refreshMe } = useMe();
  const { departments, reload: reloadDepartments } = useDepartments();
  const deptLabel = (d: string | null) => departmentName(departments, d) ?? "—";
  const [query, setQuery] = useState("");
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<UserFilter>("all");
  // Cursor pagination: the cursor of each page seen so far, so "Trước" can go back.
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const cursor = cursors[cursors.length - 1];
  const offset = (cursors.length - 1) * USERS_PAGE_SIZE;
  const [page, setPage] = useState<AdminUserPage | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [handleSaving, setHandleSaving] = useState(false);
  const handlePending = useRef(false);
  const [creating, setCreating] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [featuredPending, setFeaturedPending] = useState<Set<string>>(new Set());
  const pendingFeaturedIds = useRef(new Set<string>());
  const listRequestId = useRef(0);
  const [featuredError, setFeaturedError] = useState<{ user: AdminUser; selected: boolean; message: string } | null>(null);

  // Search waits for a pause in typing and starts again from the first page.
  useEffect(() => {
    const t = setTimeout(() => {
      setQ(query);
      setCursors([null]);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [query]);

  useEffect(() => {
    let alive = true;
    const requestId = ++listRequestId.current;
    api.list({ q, filter, cursor }).then(
      (loaded) => {
        if (!alive || requestId !== listRequestId.current) return;
        setPage(loaded);
        setLoadError(null);
      },
      (error: unknown) => {
        if (!alive || requestId !== listRequestId.current) return;
        setPage(null);
        setLoadError(error instanceof Error ? error.message : "Lỗi không xác định.");
      },
    );
    return () => {
      alive = false;
    };
  }, [q, filter, cursor, nonce]);

  const reload = () => {
    setPage(null);
    setLoadError(null);
    setNonce((n) => n + 1);
  };

  const pickFilter = (next: UserFilter) => {
    setFilter(next);
    setCursors([null]);
    setPage(null);
  };

  /** After a change: other rows and the departments can change too (leads, media_lead), so refetch quietly. */
  const changed = (message: string) => {
    listRequestId.current += 1;
    setEditing((current) => current?.kind === "handle" ? current : null);
    setToast(message);
    setNonce((n) => n + 1);
    reloadDepartments();
  };

  const save = async (user: AdminUser, patch: UserPatch) => {
    const updated = await api.update(user.id, patch);
    changed(`Đã cập nhật ${personName(updated)}.`);
  };

  const closeEditing = () => { if (!handlePending.current) setEditing(null); };

  const saveHandle = async (user: AdminUser, handle: string) => {
    if (handlePending.current) return;
    handlePending.current = true;
    setHandleSaving(true);
    try {
      const updated = await api.update(user.id, { handle });
      if (updated.id !== user.id || updated.handle !== handle) throw new Error("Không xác nhận được handle sau khi lưu.");
      setPage((current) => current ? { ...current, items: current.items.map((row) => row.id === user.id ? updated : row) } : current);
      setEditing(null);
      changed(`Đã cập nhật handle của ${personName(updated)}.`);
      if (user.id === me?.id) refreshMe?.();
    } finally {
      handlePending.current = false;
      setHandleSaving(false);
    }
  };

  const create = async (input: AdminUserCreate) => {
    const created = await api.create(input);
    setCreating(false);
    setCursors([null]);
    changed(`Đã thêm thành viên ${personName(created)}.`);
  };

  const setFeatured = async (user: AdminUser, selected = !user.featured) => {
    if (pendingFeaturedIds.current.has(user.id)) return;
    pendingFeaturedIds.current.add(user.id);
    setFeaturedPending(new Set(pendingFeaturedIds.current));
    setFeaturedError(null);
    try {
      const updated = await api.update(user.id, { featured: selected });
      if (updated.id !== user.id || updated.featured !== selected) throw new Error("Không xác nhận được trạng thái nổi bật sau khi lưu. Hãy thử lại.");
      setPage((current) => current ? { ...current, items: current.items.map((row) => row.id === updated.id ? updated : row) } : current);
      changed(selected ? `Đã thêm ${personName(updated)} vào nổi bật.` : `Đã gỡ ${personName(updated)} khỏi nổi bật.`);
    } catch (error) {
      setFeaturedError({ user, selected, message: featuredSaveError(error) });
    } finally {
      pendingFeaturedIds.current.delete(user.id);
      setFeaturedPending(new Set(pendingFeaturedIds.current));
    }
  };

  const lockOrUnlock = async (user: AdminUser, text: string) => {
    if (user.status === "locked") {
      await api.unlock(user.id, text || null);
      changed(`Đã mở khoá ${personName(user)}.`);
    } else {
      await api.lock(user.id, text);
      changed(`Đã khoá ${personName(user)}.`);
    }
  };

  const menuItems = (user: AdminUser): RowMenuItem[] => {
    const profile = user.handle && user.role !== "community" ? publicSiteHref(`/members/${encodeURIComponent(user.handle)}`, hostname, port) : null;
    const pending = featuredPending.has(user.id);
    const featuredReason = featuredActionDisabledReason(user);
    return [
      { label: "Đổi role / position", icon: <ShieldIcon size={16} />, onSelect: () => setEditing({ user, kind: "role" }) },
      { label: "Chuyển ban", icon: <UsersIcon size={16} />, onSelect: () => setEditing({ user, kind: "department" }) },
      { label: "Sửa handle", icon: <PencilIcon size={16} />, onSelect: () => setEditing({ user, kind: "handle" }) },
      {
        label: pending ? "Đang lưu…" : user.featured ? "Gỡ khỏi nổi bật" : "Thêm vào nổi bật",
        icon: <UserIcon size={16} />,
        onSelect: () => void setFeatured(user),
        disabled: pending ? "Đang lưu lựa chọn nổi bật." : featuredReason,
        description: pending ? undefined : featuredReason,
      },
      profile
        ? { label: "Xem hồ sơ", icon: <UserIcon size={16} />, href: profile }
        : { label: "Xem hồ sơ", icon: <UserIcon size={16} />, onSelect: () => {}, disabled: "Chỉ member và mentor có hồ sơ công khai." },
      user.status === "locked"
        ? { label: "Mở khoá tài khoản", icon: <UnlockIcon size={16} />, onSelect: () => setEditing({ user, kind: "lock" }) }
        : {
            label: "Khoá tài khoản",
            icon: <LockIcon size={16} />,
            danger: true,
            onSelect: () => setEditing({ user, kind: "lock" }),
            disabled: user.id === me?.id ? "Bạn không thể tự khoá tài khoản của mình." : undefined,
          },
    ];
  };

  // The server may not apply q / role / status yet: filter the loaded rows too.
  const items = page ? matchUsers(page.items, { q, filter }) : [];
  const total = page?.total ?? null;
  const hasFilters = q.trim() !== "" || filter !== "all";

  return (
    <>
      <AdminPageHeader
        title="Người dùng & ban"
        description="Đổi role, position và ban. Mọi thay đổi ghi vào audit log."
        action={
          <Button icon={<PlusIcon size={16} />} onClick={() => setCreating(true)}>
            Thêm thành viên
          </Button>
        }
      />

      <div className="flex flex-col gap-6 xl:flex-row xl:items-start">
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:gap-[10px]">
            <label className="flex h-[46px] items-center gap-[10px] rounded-md border border-line bg-raised px-[14px] focus-within:border-accent focus-within:shadow-[0_0_0_2px_#02040b,0_0_0_4px_var(--yellow)] md:h-10 md:w-[220px] md:shrink-0">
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
            {page ? `${items.length} người dùng${total !== null ? ` trên ${total}` : ""}` : ""}
          </div>

          {featuredError && (
            <div role="alert" className="flex flex-col items-start gap-3 rounded-lg border border-danger/50 bg-danger/10 p-5">
              <p className="type-body-s flex items-center gap-2 text-fg">
                <AlertCircleIcon className="text-danger" />
                Không lưu được lựa chọn nổi bật cho {personName(featuredError.user)}: {featuredError.message}
              </p>
              <Button variant="secondary" size="s" disabled={featuredPending.has(featuredError.user.id)} onClick={() => void setFeatured(featuredError.user, featuredError.selected)}>
                Thử lại
              </Button>
            </div>
          )}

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
                  <li key={u.id} aria-busy={featuredPending.has(u.id) || undefined} className="flex items-center gap-3 rounded-lg border border-line-subtle bg-surface p-4">
                    <Avatar name={personName(u)} src={u.avatar_url} size={48} />
                    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                      <div className="flex min-w-0 items-center gap-2">
                        <p className="truncate text-[15px] leading-[1.3] font-medium text-fg">{personName(u)}</p>
                        {u.featured === true && <FeaturedBadge />}
                        {featuredPending.has(u.id) && <span role="status" className="type-micro shrink-0 text-dim">Đang lưu…</span>}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <RoleBadge role={u.role} />
                        <PositionCell user={u} departments={departments} />
                        {u.privy_did === null && <PreProvisionedBadge />}
                        {u.status === "locked" && <LockedBadge />}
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
                      <tr key={u.id} aria-busy={featuredPending.has(u.id) || undefined} className="h-[60px] border-t border-line-subtle bg-bg transition-colors hover:bg-surface">
                        <td className="px-4">
                          <div className="flex min-w-0 items-center gap-[10px]">
                            <Avatar name={personName(u)} src={u.avatar_url} size={32} />
                            <div className="flex min-w-0 flex-col gap-[2px]">
                              <span className="flex min-w-0 items-center gap-2">
                                <span className="type-label-s truncate text-fg">{personName(u)}</span>
                                {u.featured === true && <FeaturedBadge />}
                                {featuredPending.has(u.id) && <span role="status" className="type-micro shrink-0 text-dim">Đang lưu…</span>}
                                {u.privy_did === null && <PreProvisionedBadge />}
                                {u.status === "locked" && <LockedBadge />}
                              </span>
                              <span className="type-code truncate text-dim">{u.handle ? `@${u.handle}` : u.email}</span>
                            </div>
                          </div>
                        </td>
                        <td className="pr-4">
                          <RoleBadge role={u.role} />
                        </td>
                        <td className="pr-4">
                          {u.position || ledDepartment(departments, u.id) ? (
                            <PositionCell user={u} departments={departments} />
                          ) : (
                            <span className="type-body-s text-dim">—</span>
                          )}
                        </td>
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
                  <Button variant="secondary" size="s" disabled={cursors.length === 1} onClick={() => setCursors((c) => c.slice(0, -1))}>
                    Trước
                  </Button>
                  <Button
                    variant="secondary"
                    size="s"
                    disabled={!page?.next_cursor}
                    onClick={() => page?.next_cursor && setCursors((c) => [...c, page.next_cursor])}
                  >
                    Sau
                  </Button>
                </div>
              </div>
            </>
          )}
        </div>
        <DepartmentsPanel onChanged={() => setNonce((n) => n + 1)} />
      </div>

      <Sheet open={editing?.kind === "lock"} onClose={() => setEditing(null)} label="Khoá tài khoản" variant="confirm">
        {editing?.kind === "lock" && <LockConfirm user={editing.user} onCancel={() => setEditing(null)} onConfirm={(text) => lockOrUnlock(editing.user, text)} />}
      </Sheet>

      <Sheet
        open={editing !== null && editing.kind !== "lock"}
        onClose={closeEditing}
        closeDisabled={handleSaving}
        label={editing?.kind === "handle" ? "Sửa handle" : editing?.kind === "department" ? "Chuyển ban" : "Đổi role / position"}
        variant="responsive"
      >
        {editing?.kind === "role" && (
          <RoleDrawer user={editing.user} meId={me?.id ?? null} onClose={() => setEditing(null)} onSave={(patch) => save(editing.user, patch)} />
        )}
        {editing?.kind === "department" && (
          <DepartmentDrawer user={editing.user} meId={me?.id ?? null} onClose={() => setEditing(null)} onSave={(patch) => save(editing.user, patch)} />
        )}
        {editing?.kind === "handle" && <HandleDrawer user={editing.user} onClose={closeEditing} onSave={(handle) => saveHandle(editing.user, handle)} />}
      </Sheet>

      <Sheet open={creating} onClose={() => setCreating(false)} label="Thêm thành viên" variant="responsive">
        {creating && <CreateUserDrawer onClose={() => setCreating(false)} onCreate={create} />}
      </Sheet>

      <Toast message={toast} onDone={() => setToast(null)} />
    </>
  );
}
