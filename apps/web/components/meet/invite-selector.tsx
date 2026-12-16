"use client";

import { useEffect, useMemo, useState } from "react";
import { Avatar } from "@/components/ui/avatar";
import { RoleBadge } from "@/components/ui/badge";
import { SearchIcon } from "@/components/ui/icons";
import { SelectField } from "@/components/ui/select-field";
import { apiFetch } from "@/lib/api/client";
import { fold, parseMembersPage, type MemberSummary } from "@/lib/members/directory";
import { usePublicDepartments } from "@/lib/profile/use-public-departments";

export type InviteSelection = {
  inviteUserIds: string[];
  inviteDepartmentKey: string;
  inviteAllMembers: boolean;
};

async function loadAllDirectoryMembers(signal?: AbortSignal): Promise<MemberSummary[]> {
  const all: MemberSummary[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < 10; page++) {
    const qs = new URLSearchParams({ limit: "50" });
    if (cursor) qs.set("cursor", cursor);
    const raw = await apiFetch<unknown>(`/members?${qs.toString()}`, { signal });
    const parsed = parseMembersPage(raw);
    all.push(...parsed.items);
    if (!parsed.next_cursor || parsed.items.length === 0) break;
    cursor = parsed.next_cursor;
  }
  return all;
}

export function InviteSelector({
  value,
  onChange,
  excludeUserId,
  excludeUserIds,
}: {
  value: InviteSelection;
  onChange: (next: InviteSelection) => void;
  excludeUserId?: string | null;
  excludeUserIds?: readonly string[];
}) {
  const [members, setMembers] = useState<MemberSummary[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(true);
  const [membersError, setMembersError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const { departments } = usePublicDepartments();

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    loadAllDirectoryMembers(controller.signal).then(
      (list) => {
        if (!cancelled) {
          setMembers(list);
          setLoadingMembers(false);
        }
      },
      (err: unknown) => {
        if (!cancelled) {
          setMembersError(err instanceof Error ? err.message : "Chưa tải được danh sách thành viên.");
          setLoadingMembers(false);
        }
      },
    );
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, []);

  const excluded = useMemo(() => new Set(excludeUserIds ?? []), [excludeUserIds]);
  const selectedSet = useMemo(() => new Set(value.inviteUserIds), [value.inviteUserIds]);

  const filtered = useMemo(() => {
    const q = fold(query).trim();
    return members.filter((m) => {
      if (excludeUserId && m.id === excludeUserId) return false;
      if (!q) return true;
      const hay = fold(`${m.display_name ?? ""} ${m.handle} ${m.department ?? ""}`);
      return hay.includes(q);
    });
  }, [members, query, excludeUserId]);

  const toggleUser = (userId: string) => {
    if (excluded.has(userId) || (excludeUserId && userId === excludeUserId)) return;
    const next = selectedSet.has(userId)
      ? value.inviteUserIds.filter((id) => id !== userId)
      : [...value.inviteUserIds, userId];
    onChange({ ...value, inviteUserIds: next });
  };

  const deptOptions = useMemo(
    () =>
      (departments ?? []).map((d) => ({
        value: d.key,
        label: d.member_count > 0 ? `${d.name} (${d.member_count})` : d.name,
      })),
    [departments],
  );

  return (
    <div className="flex flex-col gap-4 rounded-lg border border-line-subtle bg-raised/50 p-4">
      <div className="flex flex-col gap-1">
        <p className="type-label-s text-fg">Mời thành viên</p>
        <p className="type-body-s text-dim">
          Hệ thống sẽ tự gửi email thông báo kèm link phòng họp cho những người được mời.
        </p>
      </div>

      <label className="flex cursor-pointer items-center gap-3 rounded-md border border-line bg-surface px-3 py-2.5">
        <input
          type="checkbox"
          checked={value.inviteAllMembers}
          onChange={(e) => onChange({ ...value, inviteAllMembers: e.target.checked })}
          className="size-4 accent-[var(--yellow)]"
        />
        <span className="type-body-s text-fg">Mời tất cả Member &amp; Mentor đang hoạt động</span>
      </label>

      {!value.inviteAllMembers && (
        <>
          <SelectField
            label="Mời theo Ban (tuỳ chọn)"
            placeholder="Không chọn ban"
            value={value.inviteDepartmentKey}
            onChange={(e) => onChange({ ...value, inviteDepartmentKey: e.target.value })}
            options={deptOptions}
          />

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="type-label-s text-soft">Chọn từng Member / Mentor</span>
              {value.inviteUserIds.length > 0 && (
                <span className="type-micro text-accent">Đã chọn {value.inviteUserIds.length} người</span>
              )}
            </div>

            <div className="relative">
              <SearchIcon size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-dim" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tìm theo tên hoặc @handle…"
                aria-label="Tìm thành viên để mời"
                className="type-body-s h-10 w-full rounded-md border border-line bg-raised pr-3 pl-9 text-fg outline-none placeholder:text-dim focus-visible:border-accent focus-visible:shadow-[0_0_0_2px_#02040b,0_0_0_4px_var(--yellow)]"
              />
            </div>

            {membersError && <p className="type-body-s text-danger">{membersError}</p>}

            <div className="max-h-52 overflow-y-auto rounded-md border border-line-subtle bg-surface">
              {loadingMembers ? (
                <p className="type-body-s p-3 text-dim">Đang tải danh sách thành viên…</p>
              ) : filtered.length === 0 ? (
                <p className="type-body-s p-3 text-dim">Không tìm thấy thành viên phù hợp.</p>
              ) : (
                <ul className="divide-y divide-line-subtle">
                  {filtered.map((m) => {
                    const alreadyInvited = excluded.has(m.id);
                    const checked = alreadyInvited || selectedSet.has(m.id);
                    return (
                      <li key={m.id}>
                        <label
                          className={`flex items-center gap-3 px-3 py-2 transition-colors ${
                            alreadyInvited ? "cursor-not-allowed opacity-60" : "cursor-pointer hover:bg-surface-hover"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={alreadyInvited}
                            onChange={() => toggleUser(m.id)}
                            className="size-4 shrink-0 accent-[var(--yellow)]"
                          />
                          <Avatar name={m.display_name ?? m.handle} src={m.avatar_url} size={28} />
                          <div className="min-w-0 flex-1">
                            <p className="type-body-s truncate text-fg">{m.display_name ?? m.handle}</p>
                            <p className="type-micro truncate text-dim">@{m.handle}</p>
                          </div>
                          {alreadyInvited ? (
                            <span className="type-micro text-dim">Đã mời</span>
                          ) : (
                            <RoleBadge role={m.role} />
                          )}
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
