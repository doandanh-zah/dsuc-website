"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { MemberCard } from "@/components/members/member-card";
import { MemberRow } from "@/components/members/member-row";
import { Button } from "@/components/ui/button";
import { FilterChip } from "@/components/ui/chip";
import { SearchIcon } from "@/components/ui/icons";
import { apiFetch, ApiError } from "@/lib/api/client";
import {
  EMPTY_FILTERS,
  filtersFromParams,
  filtersToSearch,
  membersPath,
  parseMembersPage,
  type MemberFilters,
  type MemberSummary,
} from "@/lib/members/directory";
import { ROLE_LABELS } from "@/lib/members/labels";
import { useLocale } from "@/lib/i18n";
import { getCommonCopy } from "@/lib/i18n/common";
import { getMembersCopy, type MembersCopy } from "@/lib/i18n/members";
import { departmentNameMap, publicDepartmentOptions, type PublicDepartment } from "@/lib/profile/public-departments";
import { usePublicDepartments } from "@/lib/profile/use-public-departments";

const SEARCH_DEBOUNCE_MS = 300;

type ListState = {
  key: string;
  items: MemberSummary[];
  next: string | null;
  total: number | null;
  status: "loading" | "ready" | "error";
  loadingMore: boolean;
  moreError: boolean;
  errorMessage?: string;
};

function summary(
  f: MemberFilters,
  count: number | null,
  departments: readonly PublicDepartment[] | null,
  copy: MembersCopy,
): string {
  const parts = [count === null ? null : copy.countLabel(count)];
  if (f.role) parts.push(ROLE_LABELS[f.role]);
  if (f.dept) parts.push(copy.deptPrefix(departments?.find((d) => d.key === f.dept)?.name ?? f.dept));
  if (f.q) parts.push(`“${f.q}”`);
  return parts.filter(Boolean).join(" · ");
}

function GridSkeleton({ label }: { label: string }) {
  return (
    <div aria-busy="true" aria-label={label}>
      <div className="hidden grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-6 md:grid">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="h-[433px] animate-pulse rounded-xl bg-skeleton" />
        ))}
      </div>
      <div className="flex flex-col gap-[10px] md:hidden">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="h-[103px] animate-pulse rounded-lg bg-skeleton" />
        ))}
      </div>
    </div>
  );
}

export function MembersPageHeader() {
  const { locale } = useLocale();
  const copy = getMembersCopy(locale);
  return (
    <header className="flex flex-col gap-3">
      <p className="type-micro text-[var(--accent-text)]">{copy.eyebrow}</p>
      <h1 className="type-display-m text-fg">{copy.title}</h1>
      <p className="type-body-l max-w-[760px] text-soft">{copy.description}</p>
    </header>
  );
}

/** Figma "Members" (53:1274 / 53:1583), empty (53:1726) and loading (53:1804) states. */
export function MembersDirectory() {
  const { locale } = useLocale();
  const copy = getMembersCopy(locale);
  const common = getCommonCopy(locale);
  const router = useRouter();
  const departments = usePublicDepartments();
  const departmentNames = useMemo(() => departmentNameMap(departments.departments), [departments.departments]);
  const pathname = usePathname();
  const params = useSearchParams();
  const filters = useMemo(() => filtersFromParams(new URLSearchParams(params.toString())), [params]);
  const key = filtersToSearch(filters);

  const [query, setQuery] = useState(filters.q);
  const [list, setList] = useState<ListState | null>(null);
  const [nonce, setNonce] = useState(0);

  const navigate = useCallback(
    (next: MemberFilters) => router.replace(`${pathname}${filtersToSearch(next)}`, { scroll: false }),
    [router, pathname],
  );

  // Typing updates the URL after a short pause; the URL drives the list.
  useEffect(() => {
    if (query.trim() === filters.q) return;
    const t = setTimeout(() => navigate({ ...filters, q: query }), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [query, filters, navigate]);

  useEffect(() => {
    let cancelled = false;
    apiFetch<unknown>(membersPath(filters)).then(
      (raw) => {
        if (cancelled) return;
        const page = parseMembersPage(raw);
        setList({ key, items: page.items, next: page.next_cursor, total: page.total, status: "ready", loadingMore: false, moreError: false });
      },
      (error: unknown) => {
        if (!cancelled) setList({ key, items: [], next: null, total: null, status: "error", loadingMore: false, moreError: false, errorMessage: error instanceof ApiError ? error.message : undefined });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [key, filters, nonce]);

  const current = list?.key === key ? list : null;

  const loadMore = async () => {
    if (!current || current.next === null || current.loadingMore) return;
    setList({ ...current, loadingMore: true, moreError: false });
    try {
      const page = parseMembersPage(await apiFetch<unknown>(membersPath(filters, current.next)));
      setList((l) =>
        l && l.key === key
          ? { ...l, items: [...l.items, ...page.items.filter((m) => !l.items.some((x) => x.id === m.id))], next: page.next_cursor, total: page.total ?? l.total, loadingMore: false }
          : l,
      );
    } catch {
      setList((l) => (l && l.key === key ? { ...l, loadingMore: false, moreError: true } : l));
    }
  };

  const clear = () => {
    setQuery("");
    navigate(EMPTY_FILTERS);
  };
  const hasFilters = Boolean(filters.q || filters.role || filters.dept);
  const count = current?.status === "ready" ? (current.total ?? current.items.length) : null;

  return (
    <div className="flex flex-col gap-5 md:gap-8">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:gap-4">
        <label className="flex h-[46px] items-center gap-[10px] rounded-md border border-line bg-raised px-[14px] focus-within:border-accent focus-within:shadow-[0_0_0_2px_#02040b,0_0_0_4px_var(--yellow)] md:w-[360px] md:shrink-0">
          <SearchIcon className="text-soft" />
          <span className="sr-only">{copy.searchSr}</span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={copy.searchPlaceholder}
            maxLength={80}
            className="type-body-m min-w-0 flex-1 bg-transparent text-fg outline-none placeholder:text-dim"
          />
        </label>
        <div role="group" aria-label={copy.filterGroupAria} className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0 md:pb-0">
          <FilterChip selected={!filters.role} onClick={() => navigate({ ...filters, role: null })}>
            {copy.all}
          </FilterChip>
          {(["member", "mentor"] as const).map((role) => (
            <FilterChip key={role} selected={filters.role === role} onClick={() => navigate({ ...filters, role: filters.role === role ? null : role })}>
              {ROLE_LABELS[role]}
            </FilterChip>
          ))}
          <span aria-hidden="true" className="h-5 w-px shrink-0 bg-line" />
          {publicDepartmentOptions(departments.departments, filters.dept ?? "").map((d) => (
            <FilterChip
              key={d.value}
              selected={filters.dept === d.value}
              onClick={() => navigate({ ...filters, dept: filters.dept === d.value ? null : d.value })}
            >
              {d.label}
            </FilterChip>
          ))}
          {departments.loading ? <span role="status" className="type-body-s shrink-0 text-dim">{copy.loadingDepartments}</span> : departments.error ? (
            <div className="flex shrink-0 items-center gap-2">
              <span role="alert" className="type-body-s text-danger">{departments.error}</span>
              <Button variant="secondary" size="s" onClick={departments.retry}>{copy.retryDepartments}</Button>
            </div>
          ) : departments.departments?.length === 0 ? <span role="status" className="type-body-s shrink-0 text-dim">{copy.noDepartments}</span> : null}
        </div>
      </div>

      <p role="status" aria-live="polite" className="type-micro text-dim">
        {current?.status === "ready" ? summary(filters, count, departments.departments, copy) : common.loadingEllipsis}
      </p>

      {!current || current.status === "loading" ? (
        <GridSkeleton label={copy.loadingDirectoryAria} />
      ) : current.status === "error" ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-line-subtle bg-surface px-6 py-12 text-center">
          <p className="type-h4 text-fg">{copy.errorTitle}</p>
          <p className="type-body-s text-soft">{current.errorMessage ?? copy.errorFallback}</p>
          <Button variant="secondary" size="s" onClick={() => setNonce((n) => n + 1)}>
            {common.guards.retry}
          </Button>
        </div>
      ) : current.items.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-line-subtle bg-surface px-6 py-12 text-center">
          <SearchIcon size={22} className="text-soft" />
          <p className="type-h4 text-fg">{hasFilters ? copy.emptyFilteredTitle : copy.emptyTitle}</p>
          <p className="type-body-s text-soft">
            {hasFilters ? copy.emptyFilteredBody : copy.emptyBody}
          </p>
          {hasFilters && (
            <Button variant="secondary" size="s" onClick={clear}>
              {copy.clearFilters}
            </Button>
          )}
        </div>
      ) : (
        <>
          {/* Cards use <h3>; this keeps the heading outline h1 > h2 > h3. */}
          <h2 className="sr-only">{copy.listSr}</h2>
          <ul className="hidden grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-6 md:grid">
            {current.items.map((m) => (
              <li key={m.id} className="flex">
                <MemberCard member={m} fluid departmentNames={departmentNames} />
              </li>
            ))}
          </ul>
          <ul className="flex flex-col gap-[10px] md:hidden">
            {current.items.map((m) => (
              <li key={m.id}>
                <MemberRow member={m} departmentNames={departmentNames} />
              </li>
            ))}
          </ul>
          {(current.next !== null || current.moreError) && (
            <div className="flex flex-col items-start gap-2">
              <Button
                variant="secondary"
                onClick={() => void loadMore()}
                disabled={current.loadingMore}
                aria-busy={current.loadingMore || undefined}
                className="max-md:w-full"
              >
                {current.loadingMore ? common.loadingEllipsis : copy.loadMore}
              </Button>
              {current.moreError && <p className="type-body-s text-danger">{copy.loadMoreError}</p>}
            </div>
          )}
        </>
      )}
    </div>
  );
}
