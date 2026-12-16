"use client";

import { useMemo, useState, type DragEvent, type KeyboardEvent } from "react";
import {
  SocialChannelChip,
  SocialChevronLeftIcon,
  SocialFilterIcon,
  SocialStatusBadge,
} from "@/components/social/social-badges";
import { SocialLink } from "@/components/social/social-link";
import {
  SocialApiUnavailableState,
  SocialErrorState,
  SocialOverviewSkeleton,
  SocialPageHeader,
  SocialPermissionHint,
  useInitialMobileViewport,
  useSocialQueryParam,
} from "@/components/social/social-page-parts";
import { useSocialWorkspace } from "@/components/social/social-workspace-context";
import { Button, buttonClass } from "@/components/ui/button";
import { ChevronRightIcon, GripIcon, InfoIcon, SearchIcon } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { API_MOCK } from "@/lib/env";
import { SOCIAL_CHANNEL_ORDER, SOCIAL_CHANNELS_META, SOCIAL_STATUS_META } from "@/lib/social/nav";
import type { SocialChannelKey, SocialPost } from "@/lib/social/types";

type CalendarView = "month" | "week" | "list";

const WEEK_HOURS = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22];
const WEEKDAY_HEADERS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

function isoDate(year: number, month0: number, day: number): string {
  const d = new Date(year, month0, day);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function addDays(iso: string, delta: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + delta);
  return isoDate(dt.getFullYear(), dt.getMonth(), dt.getDate());
}

function getMondayOfWeek(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  const day = dt.getDay(); // 0 = Sun, 1 = Mon
  const diff = day === 0 ? -6 : 1 - day;
  return addDays(iso, diff);
}

function buildMonthGrid(year: number, month0: number): Array<{ date: string; day: number; inMonth: boolean }> {
  const first = new Date(year, month0, 1);
  const startOffset = first.getDay() === 0 ? 6 : first.getDay() - 1;
  const cells: Array<{ date: string; day: number; inMonth: boolean }> = [];
  for (let i = 0; i < 42; i++) {
    const dt = new Date(year, month0, 1 - startOffset + i);
    cells.push({
      date: isoDate(dt.getFullYear(), dt.getMonth(), dt.getDate()),
      day: dt.getDate(),
      inMonth: dt.getMonth() === month0,
    });
  }
  return cells;
}

function itemCardClasses(status: SocialPost["status"]): string {
  switch (status) {
    case "pending_review":
      return "bg-[var(--warning-bg)] text-fg";
    case "failed":
    case "changes_requested":
      return "bg-[var(--danger-bg)] text-fg";
    case "published":
      return "bg-bg text-soft";
    case "draft":
      return "bg-surface/90 text-fg border border-dashed border-line";
    default:
      return "bg-surface-hover text-fg";
  }
}

function timeLabelForCard(post: SocialPost): string {
  const short = SOCIAL_STATUS_META[post.status].shortLabel;
  return short ? `${post.scheduled_time} · ${short}` : post.scheduled_time;
}

function formatGroupDateHeading(iso: string, refDate: string): { label: string; isToday: boolean } {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  const wd = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"][dt.getDay()] ?? "";
  const ddmm = `${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}`;
  if (iso === refDate) return { label: `HÔM NAY · ${wd} ${ddmm}`, isToday: true };
  if (iso === addDays(refDate, 1)) return { label: `MAI · ${wd} ${ddmm}`, isToday: false };
  return { label: `${wd} ${ddmm}`, isToday: false };
}

function isDraggablePost(post: SocialPost, canApprove: boolean): boolean {
  if (post.status === "published" || post.status === "publishing" || post.status === "failed") return false;
  if (post.status === "scheduled" && !canApprove) return false;
  return true;
}

function shiftMinutes(hhmm: string, delta: number): string {
  const [h, m] = hhmm.split(":").map(Number);
  const total = Math.max(0, Math.min(23 * 60 + 45, (h || 0) * 60 + (m || 0) + delta));
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

/**
 * Figma 74:2821 (Month), 74:3205 (Week drag-drop), 80:5120 (Empty month), 82:2155 (Mobile list).
 */
export function SocialCalendarScreen() {
  const { workspace, loading, error, unavailable, canApprove, refresh, reschedulePost, showToast } = useSocialWorkspace();
  const refDate = workspace?.reference_date ?? "2026-11-17";

  const qView = useSocialQueryParam("view");
  const qMonth = useSocialQueryParam("month");
  const isMobileViewport = useInitialMobileViewport();
  const [userView, setUserView] = useState<CalendarView | null>(null);
  const view: CalendarView =
    userView ??
    (qView === "month" || qView === "week" || qView === "list"
      ? qView
      : isMobileViewport
        ? "list"
        : "month");
  const setView = setUserView;

  const defaultMonthYear = useMemo(() => {
    if (qMonth && /^\d{4}-\d{2}$/.test(qMonth)) {
      const [y, m] = qMonth.split("-").map(Number);
      return { year: y, month0: m - 1 };
    }
    const [ry, rm] = refDate.split("-").map(Number);
    return { year: ry || 2026, month0: (rm || 11) - 1 };
  }, [qMonth, refDate]);

  const [userMonthYear, setUserMonthYear] = useState<{ year: number; month0: number } | null>(null);
  const monthYear = userMonthYear ?? defaultMonthYear;
  const setMonthYear = (
    updater:
      | { year: number; month0: number }
      | ((prev: { year: number; month0: number }) => { year: number; month0: number }),
  ) => {
    setUserMonthYear((prev) => {
      const base = prev ?? defaultMonthYear;
      return typeof updater === "function" ? updater(base) : updater;
    });
  };
  const [userWeekStart, setUserWeekStart] = useState<string | null>(null);
  const weekStart = userWeekStart ?? getMondayOfWeek(refDate);
  const setWeekStart = (updater: string | ((prev: string) => string)) => {
    setUserWeekStart((prev) => {
      const base = prev ?? getMondayOfWeek(refDate);
      return typeof updater === "function" ? updater(base) : updater;
    });
  };
  const [selectedChannels, setSelectedChannels] = useState<SocialChannelKey[]>([]);
  const [planFilter, setPlanFilter] = useState<string>("all");

  // Drag-and-drop & keyboard reschedule state
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ date: string; time: string } | null>(null);
  const [kbGrab, setKbGrab] = useState<{ postId: string; date: string; time: string } | null>(null);
  const [pendingMove, setPendingMove] = useState<{
    post: SocialPost;
    newDate: string;
    newTime: string;
    requiresReapproval: boolean;
  } | null>(null);

  const publisher = useMemo(
    () => workspace?.agents.find((a) => a.id === "publisher") ?? null,
    [workspace],
  );

  const filteredPosts = useMemo(() => {
    return (workspace?.posts ?? []).filter((post) => {
      if (selectedChannels.length > 0 && !post.channels.some((c) => selectedChannels.includes(c))) return false;
      if (planFilter !== "all" && post.plan_id !== planFilter) return false;
      return true;
    });
  }, [workspace, selectedChannels, planFilter]);

  const monthPrefix = `${monthYear.year}-${String(monthYear.month0 + 1).padStart(2, "0")}`;
  const monthPosts = useMemo(
    () => filteredPosts.filter((p) => p.scheduled_date.startsWith(monthPrefix)),
    [filteredPosts, monthPrefix],
  );

  const weekDays = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)),
    [weekStart],
  );

  const weekPosts = useMemo(
    () => filteredPosts.filter((p) => weekDays.includes(p.scheduled_date)),
    [filteredPosts, weekDays],
  );

  const groupedListPosts = useMemo(() => {
    const upcoming = filteredPosts
      .filter((p) => p.scheduled_date >= refDate)
      .sort((a, b) => `${a.scheduled_date} ${a.scheduled_time}`.localeCompare(`${b.scheduled_date} ${b.scheduled_time}`));
    const groups = new Map<string, SocialPost[]>();
    for (const post of upcoming) {
      const arr = groups.get(post.scheduled_date) ?? [];
      arr.push(post);
      groups.set(post.scheduled_date, arr);
    }
    return Array.from(groups.entries());
  }, [filteredPosts, refDate]);

  const toggleChannelFilter = (ch: SocialChannelKey) => {
    setSelectedChannels((prev) => (prev.includes(ch) ? prev.filter((c) => c !== ch) : [...prev, ch]));
  };

  const navigatePeriod = (dir: -1 | 1) => {
    if (view === "week") {
      setWeekStart((prev) => addDays(prev, dir * 7));
    } else {
      setMonthYear(({ year, month0 }) => {
        const dt = new Date(year, month0 + dir, 1);
        return { year: dt.getFullYear(), month0: dt.getMonth() };
      });
    }
  };

  const goToday = () => {
    const [y, m] = refDate.split("-").map(Number);
    setMonthYear({ year: y, month0: m - 1 });
    setWeekStart(getMondayOfWeek(refDate));
  };

  const [currentVnTime] = useState(() => {
    if (API_MOCK) return "15:00";
    const vn = new Date(Date.now() + 7 * 60 * 60 * 1000);
    return `${String(vn.getUTCHours()).padStart(2, "0")}:${String(vn.getUTCMinutes()).padStart(2, "0")}`;
  });

  const validateSlot = (date: string, time: string): string | null => {
    if (date < refDate || (date === refDate && time < currentVnTime)) {
      return "Không thể thả bài vào thời điểm trong quá khứ.";
    }
    const start = publisher?.window_start ?? "07:00";
    const end = publisher?.window_end ?? "22:30";
    if (time < start || time > end) {
      return `Ngoài khung giờ đăng của agent (${start}–${end}).`;
    }
    return null;
  };

  const attemptReschedule = async (post: SocialPost, newDate: string, newTime: string) => {
    if (post.scheduled_date === newDate && post.scheduled_time === newTime) return;
    const problem = validateSlot(newDate, newTime);
    if (problem) {
      showToast(problem);
      return;
    }
    if (post.status === "scheduled" && publisher?.require_approval) {
      setPendingMove({ post, newDate, newTime, requiresReapproval: true });
      return;
    }
    try {
      await reschedulePost(post.id, newDate, newTime);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Không thể đổi giờ bài đăng.");
    }
  };

  const confirmPendingMove = async () => {
    if (!pendingMove) return;
    try {
      await reschedulePost(pendingMove.post.id, pendingMove.newDate, pendingMove.newTime);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Không thể đổi giờ bài đăng.");
    } finally {
      setPendingMove(null);
    }
  };

  const handleDragStart = (e: DragEvent, post: SocialPost) => {
    if (!isDraggablePost(post, canApprove)) {
      e.preventDefault();
      return;
    }
    setDraggingId(post.id);
    e.dataTransfer.setData("text/plain", post.id);
    e.dataTransfer.effectAllowed = "move";
  };

  const handleDropSlot = (e: DragEvent, date: string, hour: number) => {
    e.preventDefault();
    const id = e.dataTransfer.getData("text/plain") || draggingId;
    setDraggingId(null);
    setDropTarget(null);
    if (!id) return;
    const post = workspace?.posts.find((p) => p.id === id);
    if (!post) return;
    const time = `${String(hour).padStart(2, "0")}:00`;
    void attemptReschedule(post, date, time);
  };

  const handleCardKeyDown = (e: KeyboardEvent, post: SocialPost) => {
    if (!isDraggablePost(post, canApprove)) return;
    if (!kbGrab || kbGrab.postId !== post.id) {
      if (e.key === " ") {
        e.preventDefault();
        setKbGrab({ postId: post.id, date: post.scheduled_date, time: post.scheduled_time });
        showToast("Đang giữ bài: dùng mũi tên để đổi 15 phút / 1 ngày, Enter để thả, Esc để huỷ.");
      }
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      setKbGrab(null);
      showToast("Đã huỷ đổi giờ.");
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      const target = kbGrab;
      setKbGrab(null);
      void attemptReschedule(post, target.date, target.time);
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setKbGrab((g) => (g ? { ...g, time: shiftMinutes(g.time, -15) } : null));
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setKbGrab((g) => (g ? { ...g, time: shiftMinutes(g.time, 15) } : null));
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      setKbGrab((g) => (g ? { ...g, date: addDays(g.date, -1) } : null));
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      setKbGrab((g) => (g ? { ...g, date: addDays(g.date, 1) } : null));
    }
  };

  const monthLabel = `Tháng ${monthYear.month0 + 1}, ${monthYear.year}`;
  const weekLabel = `${weekDays[0].slice(8, 10)} – ${weekDays[6].slice(8, 10)}/${weekDays[6].slice(5, 7)}/${weekDays[6].slice(0, 4)}`;

  const subtitle =
    view === "week"
      ? `Tuần ${weekLabel} · kéo thả để đổi ngày giờ`
      : `Tháng ${monthYear.month0 + 1}/${monthYear.year} · ${monthPosts.length} bài · màu theo kênh chính của bài`;

  const monthCells = useMemo(() => buildMonthGrid(monthYear.year, monthYear.month0), [monthYear]);

  return (
    <>
      <SocialPageHeader
        breadcrumbs={[{ label: "Lịch đăng" }]}
        title="Lịch đăng"
        subtitle={subtitle}
        actions={
          <div className="hidden md:block">
            <SocialLink href="/social/posts/new" className={buttonClass("primary", "m")}>
              Tạo bài đăng
            </SocialLink>
          </div>
        }
      />

      {unavailable ? (
        <SocialApiUnavailableState onRetry={() => void refresh("calendar")} />
      ) : error ? (
        <SocialErrorState
          title="Không tải được lịch đăng"
          message={error.message}
          onRetry={() => void refresh("calendar")}
        />
      ) : loading || !workspace ? (
        <SocialOverviewSkeleton />
      ) : (
        <>
          {/* Period navigation + View switch */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Kỳ trước"
                onClick={() => navigatePeriod(-1)}
                className="flex size-9 items-center justify-center rounded-sm border border-line bg-surface text-soft hover:border-soft hover:text-fg"
              >
                <SocialChevronLeftIcon size={16} />
              </button>
              <Button variant="secondary" size="s" onClick={goToday}>
                Hôm nay
              </Button>
              <button
                type="button"
                aria-label="Kỳ sau"
                onClick={() => navigatePeriod(1)}
                className="flex size-9 items-center justify-center rounded-sm border border-line bg-surface text-soft hover:border-soft hover:text-fg"
              >
                <ChevronRightIcon size={16} />
              </button>
              <span className="type-h4 ml-1 text-fg">{view === "week" ? weekLabel : monthLabel}</span>
            </div>

            <div role="tablist" aria-label="Chế độ xem lịch" className="flex items-center gap-5 border-b border-line-subtle md:border-b-0">
              {([
                ["month", "Tháng"],
                ["week", "Tuần"],
                ["list", "Danh sách"],
              ] as const).map(([key, label]) => {
                const active = view === key;
                return (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setView(key)}
                    className={`type-micro relative pb-2 transition-colors ${active ? "text-fg" : "text-dim hover:text-soft"}`}
                  >
                    {label}
                    {active && <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-0.5 bg-accent" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Filter row */}
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="type-micro inline-flex items-center gap-1.5 text-dim">
              <SocialFilterIcon size={14} />
              <span className="hidden sm:inline">Kênh</span>
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {SOCIAL_CHANNEL_ORDER.map((ch) => {
                const active = selectedChannels.length === 0 || selectedChannels.includes(ch);
                const chState = workspace.channels.find((c) => c.key === ch);
                const unconnected = chState?.status === "not_connected";
                return (
                  <button
                    key={ch}
                    type="button"
                    aria-pressed={selectedChannels.includes(ch)}
                    onClick={() => toggleChannelFilter(ch)}
                    className={`rounded-full transition-opacity ${active ? "opacity-100" : "opacity-45"}`}
                  >
                    <SocialChannelChip channel={ch} size="xs" dimmed={unconnected && !selectedChannels.includes(ch)} />
                  </button>
                );
              })}
            </div>

            <span aria-hidden="true" className="hidden h-4 w-px bg-line-subtle sm:inline-block" />

            <label className="type-micro inline-flex items-center gap-2 text-dim">
              <span className="hidden sm:inline">Kế hoạch</span>
              <select
                aria-label="Lọc theo kế hoạch"
                value={planFilter}
                onChange={(e) => setPlanFilter(e.target.value)}
                className="type-label-s rounded-md border border-line bg-surface px-3 py-1.5 text-fg outline-none focus-visible:border-accent focus-visible:shadow-[0_0_0_2px_#02040b,0_0_0_4px_var(--yellow)]"
              >
                <option value="all">Tất cả kế hoạch</option>
                {workspace.plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {!canApprove && view === "week" && (
            <SocialPermissionHint text="Bạn có thể xem lịch tuần và kéo đổi giờ các bản nháp. Đổi giờ bài Đã lên lịch chỉ dành cho Chủ nhiệm, Phó CN hoặc Trưởng ban Media." />
          )}

          {/* MONTH VIEW (74:2821 + 80:5120 Empty) */}
          {view === "month" && (
            monthPosts.length === 0 ? (
              <div className="flex min-h-[420px] flex-col items-center justify-center rounded-lg border border-line-subtle bg-surface p-6 text-center">
                <div className="flex w-full max-w-[440px] flex-col items-center gap-3 rounded-lg border border-line-subtle bg-bg/50 px-6 py-10">
                  <SearchIcon size={24} className="text-dim" />
                  <h2 className="type-h4 text-fg">Chưa có bài nào trong tháng {monthYear.month0 + 1}</h2>
                  <p className="type-body-s text-soft">
                    Khi kế hoạch được duyệt, agent Lên lịch sẽ xếp bài vào đây. Bạn cũng có thể tạo bài thủ công.
                  </p>
                </div>
                <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                  <SocialLink href="/social/plans" className={buttonClass("secondary", "s")}>
                    Xem kế hoạch
                  </SocialLink>
                  <Button variant="ghost" size="s" onClick={goToday}>
                    Về tháng {Number(refDate.slice(5, 7)) || 11}
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <div className="overflow-x-auto rounded-lg border border-line-subtle bg-surface">
                  <div className="min-w-[820px]">
                    <div className="grid grid-cols-7 border-b border-line-subtle bg-surface-hover/50">
                      {WEEKDAY_HEADERS.map((wd) => (
                        <div key={wd} className="type-micro px-3 py-2.5 text-dim">
                          {wd}
                        </div>
                      ))}
                    </div>
                    <div className="grid grid-cols-7 divide-x divide-y divide-line-subtle">
                      {monthCells.map((cell) => {
                        const dayPosts = filteredPosts
                          .filter((p) => p.scheduled_date === cell.date)
                          .sort((a, b) => a.scheduled_time.localeCompare(b.scheduled_time));
                        const isToday = cell.date === refDate;
                        return (
                          <div
                            key={cell.date}
                            className={`flex min-h-[118px] flex-col gap-1.5 p-2 ${cell.inMonth ? "bg-bg/30" : "bg-bg/85"}`}
                          >
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`type-micro inline-flex size-6 items-center justify-center rounded-full ${
                                  isToday ? "bg-accent font-bold text-on-accent" : cell.inMonth ? "text-soft" : "text-dim"
                                }`}
                              >
                                {cell.day}
                              </span>
                              {isToday && <span className="type-micro text-accent">Hôm nay</span>}
                            </div>

                            {dayPosts.map((post) => {
                              const borderColor = SOCIAL_CHANNELS_META[post.primary_channel].color;
                              return (
                                <SocialLink
                                  key={post.id}
                                  href={`/social/posts/${post.id}`}
                                  style={{ borderLeftColor: borderColor }}
                                  className={`flex flex-col gap-0.5 rounded-sm border-l-[3px] px-2 py-1 transition-colors hover:brightness-110 ${itemCardClasses(post.status)}`}
                                >
                                  <span
                                    className={`type-micro truncate text-[11px] ${
                                      post.status === "failed"
                                        ? "text-danger"
                                        : post.status === "pending_review"
                                          ? "text-[var(--warning)]"
                                          : "text-dim"
                                    }`}
                                  >
                                    {timeLabelForCard(post)}
                                  </span>
                                  <span className="type-label-s truncate text-[12px] text-fg">{post.title}</span>
                                </SocialLink>
                              );
                            })}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Legend */}
                <div className="flex flex-wrap items-center gap-4 text-soft">
                  <span className="type-micro text-dim">Chú thích</span>
                  <span className="type-body-s inline-flex items-center gap-1.5">
                    <span className="size-3 rounded-xs bg-surface-hover" /> Đã lên lịch
                  </span>
                  <span className="type-body-s inline-flex items-center gap-1.5">
                    <span className="size-3 rounded-xs bg-[var(--warning-bg)] border border-[var(--warning)]/40" /> Chờ duyệt
                  </span>
                  <span className="type-body-s inline-flex items-center gap-1.5">
                    <span className="size-3 rounded-xs border border-dashed border-line bg-surface" /> Nháp
                  </span>
                  <span className="type-body-s inline-flex items-center gap-1.5">
                    <span className="size-3 rounded-xs bg-[var(--danger-bg)] border border-danger/40" /> Lỗi
                  </span>
                  <span className="type-body-s inline-flex items-center gap-1.5">
                    <span className="size-3 rounded-xs border border-line-subtle bg-bg" /> Đã đăng (nền tối)
                  </span>
                  <span className="type-body-s text-dim">Viền trái = màu kênh</span>
                </div>
              </>
            )
          )}

          {/* WEEK VIEW WITH DRAG-DROP (74:3205) */}
          {view === "week" && (
            <>
              <div className="overflow-x-auto rounded-lg border border-line-subtle bg-surface">
                <div className="min-w-[860px]">
                  <div className="grid grid-cols-[64px_repeat(7,1fr)] border-b border-line-subtle bg-surface-hover/50">
                    <div className="px-2 py-3" />
                    {weekDays.map((date, idx) => {
                      const isToday = date === refDate;
                      return (
                        <div key={date} className="border-l border-line-subtle px-3 py-2.5">
                          <p className={`type-micro ${isToday ? "text-accent" : "text-dim"}`}>{WEEKDAY_HEADERS[idx]}</p>
                          <p className={`type-label-s ${isToday ? "text-accent" : "text-fg"}`}>
                            {date.slice(8, 10)}/{date.slice(5, 7)}
                          </p>
                        </div>
                      );
                    })}
                  </div>

                  <div className="divide-y divide-line-subtle">
                    {WEEK_HOURS.map((hour) => {
                      const hourStr = `${String(hour).padStart(2, "0")}:00`;
                      return (
                        <div key={hour} className="grid min-h-[54px] grid-cols-[64px_repeat(7,1fr)]">
                          <div className="type-micro flex items-start justify-end px-2.5 py-2 text-dim">{hourStr}</div>
                          {weekDays.map((date) => {
                            const slotPosts = weekPosts.filter((p) => {
                              const pHour = Number(p.scheduled_time.split(":")[0]);
                              return p.scheduled_date === date && pHour === hour;
                            });
                            const isTarget = dropTarget?.date === date && dropTarget?.time === hourStr;
                            const slotInvalid = isTarget && Boolean(validateSlot(date, hourStr));
                            const isCurrentTimeLine = date === refDate && hour === 15;
                            return (
                              <div
                                key={`${date}-${hour}`}
                                onDragOver={(e) => {
                                  e.preventDefault();
                                  setDropTarget({ date, time: hourStr });
                                }}
                                onDragLeave={() => {
                                  if (dropTarget?.date === date && dropTarget?.time === hourStr) setDropTarget(null);
                                }}
                                onDrop={(e) => handleDropSlot(e, date, hour)}
                                className={`relative flex flex-col gap-1 border-l border-line-subtle p-1 transition-colors ${
                                  isTarget
                                    ? slotInvalid
                                      ? "bg-[var(--danger-bg)] ring-1 ring-inset ring-danger"
                                      : "bg-surface-selected ring-1 ring-inset ring-accent"
                                    : "bg-bg/20"
                                }`}
                              >
                                {isCurrentTimeLine && (
                                  <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-1/2 h-0.5 bg-accent" />
                                )}
                                {slotPosts.map((post) => {
                                  const draggable = isDraggablePost(post, canApprove);
                                  const isGrabbed = kbGrab?.postId === post.id;
                                  const borderColor = SOCIAL_CHANNELS_META[post.primary_channel].color;
                                  return (
                                    <div
                                      key={post.id}
                                      draggable={draggable}
                                      tabIndex={0}
                                      onDragStart={(e) => handleDragStart(e, post)}
                                      onDragEnd={() => {
                                        setDraggingId(null);
                                        setDropTarget(null);
                                      }}
                                      onKeyDown={(e) => handleCardKeyDown(e, post)}
                                      style={{ borderLeftColor: borderColor }}
                                      aria-label={`${post.title}, ${post.scheduled_time}, ${draggable ? "kéo hoặc bấm Space để đổi giờ" : "đã khoá không đổi giờ"}`}
                                      className={`group flex flex-col gap-0.5 rounded-sm border-l-[3px] px-2 py-1.5 ${itemCardClasses(post.status)} ${
                                        draggable ? "cursor-grab active:cursor-grabbing" : "cursor-default"
                                      } ${draggingId === post.id ? "opacity-40" : ""} ${
                                        isGrabbed ? "ring-2 ring-accent" : ""
                                      }`}
                                    >
                                      <div className="flex items-center justify-between gap-1">
                                        <span className="type-micro truncate text-[11px] text-dim">
                                          {isGrabbed ? `${kbGrab.date.slice(8, 10)}/${kbGrab.date.slice(5, 7)} ${kbGrab.time}` : timeLabelForCard(post)}
                                        </span>
                                        {draggable && <GripIcon size={12} className="shrink-0 text-dim opacity-70" />}
                                      </div>
                                      <SocialLink href={`/social/posts/${post.id}`} className="type-label-s truncate text-[12px] text-fg hover:text-accent">
                                        {post.title}
                                      </SocialLink>
                                    </div>
                                  );
                                })}
                              </div>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-2 rounded-lg border border-line-subtle bg-surface p-4">
                <p className="type-label-s flex items-center gap-2 font-medium text-fg">
                  <GripIcon size={16} className="text-accent" />
                  <span>Quy tắc kéo thả & bàn phím</span>
                </p>
                <ul className="type-body-s list-disc space-y-1 pl-5 text-soft">
                  <li>Kéo bài sang ô khác để đổi ngày/giờ. Bài Đã đăng, Đang đăng và Lỗi được khoá.</li>
                  <li>Bài đã duyệt bị đổi giờ: nếu agent Đăng bài bật “bắt buộc duyệt” thì bài quay về Chờ duyệt (có hỏi xác nhận).</li>
                  <li>Thả ngoài khung giờ đăng của agent ({publisher?.window_start ?? "07:00"}–{publisher?.window_end ?? "22:30"}) hoặc vào quá khứ sẽ bị từ chối.</li>
                  <li>Bàn phím: Tab tới bài, Space nhấc, phím mũi tên đổi 15 phút / 1 ngày, Enter thả, Esc huỷ.</li>
                </ul>
              </div>
            </>
          )}

          {/* LIST VIEW (Mobile default 82:2155 + Desktop list) */}
          {view === "list" && (
            <div className="flex flex-col gap-5">
              {groupedListPosts.length === 0 ? (
                <div className="rounded-lg border border-line-subtle bg-surface p-8 text-center">
                  <p className="type-body-s text-soft">Không có bài đăng nào khớp bộ lọc.</p>
                </div>
              ) : (
                groupedListPosts.map(([date, posts]) => {
                  const heading = formatGroupDateHeading(date, refDate);
                  return (
                    <section key={date} className="flex flex-col gap-2.5">
                      <h2 className={`type-micro ${heading.isToday ? "text-accent" : "text-dim"}`}>{heading.label}</h2>
                      <div className="flex flex-col gap-2.5">
                        {posts.map((post) => (
                          <SocialLink
                            key={post.id}
                            href={`/social/posts/${post.id}`}
                            className="flex flex-col gap-2.5 rounded-lg border border-line-subtle bg-surface p-4 transition-colors hover:border-line"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="type-micro text-soft">{post.scheduled_time}</span>
                              <SocialStatusBadge status={post.status} />
                            </div>
                            <p className="type-label-s font-medium text-fg">{post.title}</p>
                            <div className="flex flex-wrap gap-1.5">
                              {post.channels.map((ch) => (
                                <SocialChannelChip key={ch} channel={ch} size="xs" />
                              ))}
                            </div>
                          </SocialLink>
                        ))}
                      </div>
                    </section>
                  );
                })
              )}

              <p className="type-body-s flex items-start gap-2 text-dim md:hidden">
                <InfoIcon size={16} className="mt-0.5 shrink-0" />
                <span>Trên mobile đổi giờ bằng nút Sửa trong chi tiết bài; kéo thả chỉ có trên desktop.</span>
              </p>
            </div>
          )}

          {/* Mobile sticky bottom CTA (Figma 82:2155) */}
          <div className="sticky bottom-0 z-20 -mx-4 mt-2 border-t border-line-subtle bg-bg/95 px-4 py-3 backdrop-blur-sm md:hidden">
            <SocialLink href="/social/posts/new" className={buttonClass("primary", "m", "w-full justify-start")}>
              Tạo bài đăng
            </SocialLink>
          </div>
        </>
      )}

      {/* Confirm reschedule of approved post */}
      <Sheet
        open={pendingMove !== null}
        onClose={() => setPendingMove(null)}
        label="Xác nhận đổi giờ bài đã duyệt"
        variant="confirm"
        bottomOnMobile
      >
        {pendingMove && (
          <div className="flex flex-col gap-4 p-6">
            <h2 className="type-h4 text-fg">Đổi giờ bài đã duyệt?</h2>
            <p className="type-body-s text-soft">
              Chuyển “{pendingMove.post.title}” sang{" "}
              <strong className="text-fg">
                {pendingMove.newDate.slice(8, 10)}/{pendingMove.newDate.slice(5, 7)} · {pendingMove.newTime}
              </strong>
              . Vì Agent Đăng bài đang bật “Bắt buộc duyệt trước khi đăng”, bài sẽ chuyển về trạng thái Chờ duyệt.
            </p>
            <div className="flex justify-end gap-2.5">
              <Button variant="ghost" size="s" onClick={() => setPendingMove(null)}>
                Huỷ
              </Button>
              <Button variant="primary" size="s" onClick={() => void confirmPendingMove()}>
                Đổi giờ
              </Button>
            </div>
          </div>
        )}
      </Sheet>
    </>
  );
}
