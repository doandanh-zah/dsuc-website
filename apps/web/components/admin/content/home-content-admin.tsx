"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { ContentPanel, type Column } from "@/components/admin/content/content-panel";
import { PartnerDrawer } from "@/components/admin/content/partner-drawer";
import { StatDrawer } from "@/components/admin/content/stat-drawer";
import { useAdminList } from "@/components/admin/content/use-admin-list";
import { useDomainHost, useDomainPort } from "@/components/site/use-domain-host";
import { publicSiteHref } from "@/lib/admin-url";
import { ButtonLink } from "@/components/ui/button";
import { ExternalLinkIcon } from "@/components/ui/icons";
import { adminContentApi, canShowStat, MAX_VISIBLE_STATS, STAT_LIMIT_MESSAGE } from "@/lib/api/admin-content";
import { apiFetch } from "@/lib/api/client";
import type { Partner, SiteStat } from "@/lib/api/types";
import { EXTERNAL_LINK_PROPS } from "@/lib/links";

const api = adminContentApi(apiFetch);

const TABS = [
  { key: "stats", label: "Số liệu" },
  { key: "partners", label: "Đối tác" },
] as const;
type TabKey = (typeof TABS)[number]["key"];

const text = "type-body-s min-w-0 flex-1 truncate text-fg";

const STAT_COLUMNS: Column<SiteStat>[] = [
  { header: "Giá trị", width: "w-[120px] shrink-0", cell: (s) => <span className="truncate font-display text-[16px] font-bold text-fg">{s.value}</span> },
  { header: "Nhãn (VI)", width: "min-w-0 flex-1", cell: (s) => <span className={text}>{s.label_vi}</span> },
  { header: "Nhãn (EN)", width: "min-w-0 flex-1", cell: (s) => <span className={`${text} ${s.label_en ? "" : "!text-dim"}`}>{s.label_en || "—"}</span> },
];

const PARTNER_COLUMNS: Column<Partner>[] = [
  {
    header: "Logo",
    width: "w-[90px] shrink-0",
    cell: (p) => (
      <span className="flex h-9 w-[72px] items-center justify-center rounded-sm border border-line-subtle bg-graphite p-1.5">
        {/* eslint-disable-next-line @next/next/no-img-element -- arbitrary admin-supplied host */}
        <img src={p.logo_url} alt="" loading="lazy" className="max-h-full max-w-full object-contain" />
      </span>
    ),
  },
  { header: "Tên", width: "min-w-0 flex-1", cell: (p) => <span className={text}>{p.name}</span> },
  {
    header: "Link",
    width: "min-w-0 flex-1",
    cell: (p) => (
      <a href={p.url} {...EXTERNAL_LINK_PROPS} className="type-code min-w-0 flex-1 truncate text-link hover:underline">
        {p.url}
      </a>
    ),
  },
];

/** Admin · Nội dung trang chủ: the stats and partner logos shown on the landing page. */
export function HomeContentAdmin() {
  const hostname = useDomainHost();
  const port = useDomainPort();
  const stats = useAdminList(api.stats);
  const partners = useAdminList(api.partners);
  const [tab, setTab] = useState<TabKey>("stats");
  const tabRefs = useRef<Partial<Record<TabKey, HTMLButtonElement | null>>>({});
  const counts: Record<TabKey, number | null> = { stats: stats.rows?.length ?? null, partners: partners.rows?.length ?? null };

  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const next: TabKey = tab === "stats" ? "partners" : "stats";
    setTab(next);
    tabRefs.current[next]?.focus();
  };

  return (
    <>
      <AdminPageHeader
        title="Nội dung trang chủ"
        description="Mỗi mục chỉ hiện trên trang chủ khi có ít nhất 1 dòng đang bật “Hiện”."
        action={
          <ButtonLink href={publicSiteHref("/", hostname, port)} {...EXTERNAL_LINK_PROPS} variant="secondary" icon={<ExternalLinkIcon />}>
            Xem trang chủ
            <span className="sr-only"> (mở tab mới)</span>
          </ButtonLink>
        }
      />

      <div role="tablist" aria-label="Mục nội dung" className="flex gap-6 overflow-x-auto border-b border-line-subtle">
        {TABS.map(({ key, label }) => {
          const active = tab === key;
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
              aria-controls={`panel-${key}`}
              tabIndex={active ? 0 : -1}
              onClick={() => setTab(key)}
              onKeyDown={onTabKey}
              className={`type-micro flex shrink-0 flex-col gap-[10px] px-[2px] pt-[10px] whitespace-nowrap transition-colors ${
                active ? "text-fg" : "text-dim hover:text-soft"
              }`}
            >
              <span>
                {label}
                {counts[key] !== null && ` · ${counts[key]}`}
              </span>
              <span aria-hidden="true" className={`h-[2px] w-full ${active ? "bg-accent" : "bg-transparent"}`} />
            </button>
          );
        })}
      </div>

      {tab === "stats" ? (
        <ContentPanel
          id="panel-stats"
          labelledBy="tab-stats"
          list={stats}
          copy={{
            noun: "số liệu",
            emptyTitle: "Chưa có số liệu nào",
            emptyText: "Mục này đang ẩn trên trang chủ. Thêm ít nhất 1 số liệu và bật “Hiện” để mục xuất hiện.",
          }}
          columns={STAT_COLUMNS}
          rowLabel={(s) => `${s.value} ${s.label_vi}`}
          visibleLimit={MAX_VISIBLE_STATS}
          whyCannotShow={(row, rows) => (canShowStat(rows, row.id) ? null : STAT_LIMIT_MESSAGE)}
          Drawer={StatDrawer}
        />
      ) : (
        <ContentPanel
          id="panel-partners"
          labelledBy="tab-partners"
          list={partners}
          copy={{
            noun: "đối tác",
            emptyTitle: "Chưa có đối tác nào",
            emptyText: "Mục này đang ẩn trên trang chủ. Thêm ít nhất 1 đối tác và bật “Hiện” để mục xuất hiện.",
          }}
          columns={PARTNER_COLUMNS}
          rowLabel={(p) => p.name}
          Drawer={PartnerDrawer}
        />
      )}
    </>
  );
}
