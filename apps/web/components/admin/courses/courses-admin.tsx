"use client";

import { AdminLink as Link, useAdminHref } from "@/components/admin/admin-link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { DrawerFrame, saveErrorMessage } from "@/components/admin/content/drawer-frame";
import { AccessBadge, StatusBadge, TrackBadge } from "@/components/admin/courses/course-badges";
import { TrackPanel } from "@/components/admin/courses/track-panel";
import { RowMenu, type RowMenuItem } from "@/components/admin/users/row-menu";
import { Button, buttonClass } from "@/components/ui/button";
import { FilterChip } from "@/components/ui/chip";
import { Field } from "@/components/ui/field";
import { AlertCircleIcon, BookOpenIcon, CloseIcon, ListIcon, PencilIcon, PlusIcon, SearchIcon, TrashIcon } from "@/components/ui/icons";
import { SelectField } from "@/components/ui/select-field";
import { Sheet } from "@/components/ui/sheet";
import { Toast } from "@/components/ui/toast";
import { slugify } from "@/lib/academy/lesson";
import {
  COURSE_VISIBILITIES,
  COURSE_VISIBILITY_LABELS,
  adminCoursesApi,
  contentLine,
  slugError,
  slugFromTitle,
  titleError,
  type AdminCourseRow,
  type AdminTrack,
  type CourseVisibility,
  type CreateCourseInput,
} from "@/lib/admin/courses";
import { apiFetch } from "@/lib/api/client";

const api = adminCoursesApi(apiFetch);

const editHref = (c: Pick<AdminCourseRow, "id">) => `/admin/courses/${encodeURIComponent(c.id)}`;

/** Figma 98:3862 (desktop) / 98:4120 (mobile): courses filtered by track, the track tiles below. */
export function CoursesAdmin() {
  const adminHref = useAdminHref();
  const router = useRouter();
  const params = useSearchParams();
  const trackFilter = params.get("track");
  const [courses, setCourses] = useState<AdminCourseRow[] | null>(null);
  const [tracks, setTracks] = useState<AdminTrack[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [confirm, setConfirm] = useState<{ kind: "delete" | "unpublish"; course: AdminCourseRow } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let alive = true;
    Promise.all([api.list(), api.tracks()]).then(
      ([c, t]) => {
        if (!alive) return;
        setCourses(c);
        setTracks(t);
        setLoadError(null);
      },
      (e: unknown) => alive && setLoadError(e instanceof Error ? e.message : "Lỗi không xác định."),
    );
    return () => {
      alive = false;
    };
  }, [nonce]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  const trackTitle = useCallback((key: string | null) => tracks?.find((t) => t.key === key)?.title ?? key ?? "—", [tracks]);

  const shown = useMemo(() => {
    const q = slugify(query);
    return (courses ?? []).filter((c) => (!trackFilter || c.track_key === trackFilter) && (!q || slugify(c.title).includes(q) || c.slug.includes(q)));
  }, [courses, trackFilter, query]);

  const setTrack = (key: string | null) => router.replace(adminHref(key ? `/admin/courses?track=${encodeURIComponent(key)}` : "/admin/courses"), { scroll: false });

  const act = async (run: () => Promise<unknown>, done: string) => {
    setActionError(null);
    try {
      await run();
      setToast(done);
      reload();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Thao tác không thành công.");
    }
  };

  const menu = (c: AdminCourseRow): RowMenuItem[] => [
    { label: "Sửa khoá", icon: <PencilIcon size={16} />, href: editHref(c) },
    ...(c.status === "published"
      ? [{ label: "Ẩn khoá", icon: <CloseIcon size={16} />, onSelect: () => setConfirm({ kind: "unpublish", course: c }) }]
      : []),
    { label: "Xoá khoá", icon: <TrashIcon size={16} />, danger: true, onSelect: () => setConfirm({ kind: "delete", course: c }) },
  ];

  const actions = (
    <div className="flex w-full gap-3 lg:w-auto">
      <a href="#track" className={buttonClass("secondary", "s", "order-2 lg:order-1")}>
        <span className="lg:hidden">Track</span>
        <span className="max-lg:hidden">Quản lý track</span>
        <ListIcon size={16} />
      </a>
      <Button size="s" onClick={() => setCreating(true)} disabled={!tracks} icon={<PlusIcon size={16} />} className="order-1 flex-1 lg:order-2 lg:flex-none">
        Tạo khoá học
      </Button>
    </div>
  );

  return (
    <>
      <AdminPageHeader
        title="Khoá học"
        description="Tạo khoá, sắp xếp chương và bài, xuất bản cho học viên."
        action={<div className="max-lg:hidden">{actions}</div>}
      />
      {/* Below 1024px the shell hides the h1 for sighted users; Figma 98:4120 still shows a large title, then the buttons. */}
      <div className="-mt-2 flex flex-col gap-4 lg:hidden">
        <p aria-hidden="true" className="type-h2 text-fg">
          Khoá học
        </p>
        {actions}
      </div>

      {actionError && (
        <div role="alert" className="type-body-s flex items-start gap-3 rounded-md border border-danger/50 bg-danger/10 px-4 py-3 text-danger">
          <AlertCircleIcon className="mt-[2px]" />
          <p className="min-w-0 flex-1">{actionError}</p>
          <button type="button" onClick={() => setActionError(null)} aria-label="Đóng thông báo" className="flex rounded-sm">
            <CloseIcon size={16} />
          </button>
        </div>
      )}

      {loadError ? (
        <div role="alert" className="flex flex-col items-center gap-3 rounded-lg border border-line-subtle bg-raised px-6 py-14 text-center">
          <AlertCircleIcon size={24} className="text-danger" />
          <p className="type-body-l font-semibold text-fg">Không tải được danh sách khoá học</p>
          <p className="type-body-s max-w-[520px] text-soft">{loadError}</p>
          <Button variant="secondary" size="s" onClick={reload}>
            Thử lại
          </Button>
        </div>
      ) : !courses || !tracks ? (
        <div aria-busy="true" aria-label="Đang tải" className="flex flex-col gap-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-[61px] animate-pulse rounded-lg bg-raised" />
          ))}
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div role="group" aria-label="Lọc theo track" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:px-0">
              <FilterChip selected={!trackFilter} onClick={() => setTrack(null)}>
                Tất cả · {courses.length}
              </FilterChip>
              {tracks.map((t) => (
                <FilterChip key={t.key} selected={trackFilter === t.key} onClick={() => setTrack(t.key)}>
                  {t.title} · {t.course_count}
                </FilterChip>
              ))}
            </div>
            <label className="relative flex lg:w-[260px]">
              <span className="sr-only">Tìm khoá học</span>
              <SearchIcon size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-dim" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tìm khoá học"
                className="type-body-s h-10 w-full rounded-md border border-line bg-raised pr-3 pl-9 text-fg outline-none placeholder:text-dim focus-visible:border-accent"
              />
            </label>
          </div>

          {shown.length === 0 ? (
            <div className="flex flex-col items-center gap-3 rounded-lg border border-line-subtle bg-raised px-6 py-14 text-center">
              <BookOpenIcon size={24} className="text-dim" />
              <p className="type-body-l font-semibold text-fg">{courses.length ? "Không có khoá nào khớp" : "Chưa có khoá học"}</p>
              <p className="type-body-s max-w-[520px] text-soft">
                {courses.length ? "Thử bỏ bộ lọc track hoặc từ khoá tìm kiếm." : "Tạo khoá đầu tiên, thêm chương và bài rồi xuất bản."}
              </p>
            </div>
          ) : (
            <>
              {/* Desktop table */}
              <div className="hidden overflow-hidden rounded-lg border border-line-subtle lg:block">
                <table className="w-full border-collapse text-left">
                  <thead className="bg-raised">
                    <tr className="type-micro text-dim">
                      <th className="px-4 py-3 font-normal">Khoá học</th>
                      <th className="w-[150px] px-4 py-3 font-normal">Track</th>
                      <th className="w-[170px] px-4 py-3 font-normal">Nội dung</th>
                      <th className="w-[110px] px-4 py-3 font-normal">Học viên</th>
                      <th className="w-[150px] px-4 py-3 font-normal">Trạng thái</th>
                      <th className="w-[96px] px-4 py-3 font-normal">
                        <span className="sr-only">Thao tác</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((c) => (
                      <tr key={c.id} className="border-t border-line-subtle bg-surface">
                        <td className="px-4 py-3">
                          <Link href={editHref(c)} className="group flex items-center gap-3">
                            <span aria-hidden="true" className="flex h-9 w-12 shrink-0 items-center justify-center rounded-md bg-(--blue-muted) text-(--role-member)">
                              <BookOpenIcon size={18} />
                            </span>
                            <span className="flex min-w-0 flex-col">
                              <span className="type-body-m truncate font-semibold text-fg group-hover:text-accent">{c.title}</span>
                              {c.pending_changes > 0 && <span className="type-body-s text-dim">{c.pending_changes} thay đổi chưa xuất bản</span>}
                            </span>
                          </Link>
                        </td>
                        <td className="px-4 py-3">
                          <TrackBadge title={trackTitle(c.track_key)} />
                        </td>
                        <td className="type-body-s px-4 py-3 text-soft">{contentLine(c.chapter_count, c.lesson_count)}</td>
                        <td className="type-body-s px-4 py-3 font-mono text-soft">{c.learner_count}</td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <StatusBadge status={c.status} />
                            <AccessBadge visibility={c.visibility} />
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1">
                            <Link href={editHref(c)} aria-label={`Sửa ${c.title}`} className="flex rounded-md p-1.5 text-soft transition-colors hover:bg-surface-hover hover:text-fg">
                              <PencilIcon size={16} />
                            </Link>
                            <RowMenu label={`Thao tác cho ${c.title}`} items={menu(c)} />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile cards */}
              <ul className="flex flex-col gap-3 lg:hidden">
                {shown.map((c) => (
                  <li key={c.id} className="flex flex-col gap-3 rounded-lg border border-line-subtle bg-surface p-4">
                    <div className="flex items-start gap-2">
                      <Link href={editHref(c)} className="type-body-m min-w-0 flex-1 font-semibold text-fg hover:text-accent">
                        {c.title}
                      </Link>
                      <RowMenu label={`Thao tác cho ${c.title}`} items={menu(c)} />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <TrackBadge title={trackTitle(c.track_key)} />
                      <StatusBadge status={c.status} />
                      <AccessBadge visibility={c.visibility} />
                    </div>
                    <p className="type-micro text-dim">
                      {c.chapter_count} chương · {c.lesson_count} bài · {c.learner_count} học viên
                      {c.pending_changes > 0 && ` · ${c.pending_changes} thay đổi`}
                    </p>
                  </li>
                ))}
              </ul>
            </>
          )}

          <TrackPanel
            tracks={tracks}
            onReorder={async (keys) => {
              const before = tracks;
              setTracks(keys.map((k) => tracks.find((t) => t.key === k)!));
              try {
                setTracks(await api.reorderTracks(keys));
              } catch (e) {
                setTracks(before);
                setActionError(e instanceof Error ? e.message : "Không lưu được thứ tự.");
              }
            }}
            onCreate={async (input) => {
              await api.createTrack(input);
              setToast("Đã thêm track.");
              reload();
            }}
            onUpdate={async (key, input) => {
              await api.updateTrack(key, input);
              setToast("Đã lưu track.");
              reload();
            }}
            onDelete={async (key) => {
              await api.deleteTrack(key);
              setToast("Đã xoá track.");
              if (trackFilter === key) setTrack(null);
              reload();
            }}
          />
        </>
      )}

      <Sheet open={creating} onClose={() => setCreating(false)} label="Tạo khoá học">
        {creating && tracks && (
          <CreateCourseDrawer
            tracks={tracks}
            defaultTrack={trackFilter}
            onClose={() => setCreating(false)}
            onCreate={async (input) => {
              const course = await api.create(input);
              router.push(adminHref(editHref(course)));
            }}
          />
        )}
      </Sheet>

      <Sheet open={confirm !== null} onClose={() => setConfirm(null)} label={confirm?.kind === "delete" ? "Xoá khoá học" : "Ẩn khoá học"} variant="confirm">
        {confirm && (
          <div className="flex flex-col gap-3 p-6">
            <h2 className="type-h3 text-fg">{confirm.kind === "delete" ? "Xoá khoá học?" : "Ẩn khoá học?"}</h2>
            <p className="type-body-s text-soft">
              {confirm.kind === "delete"
                ? `“${confirm.course.title}” và mọi chương, bài của nó sẽ bị xoá. Học viên mất tiến độ của khoá này. Không hoàn tác được.`
                : `Học viên sẽ không thấy “${confirm.course.title}” nữa. Tiến độ vẫn giữ; xuất bản lại để hiện khoá.`}
            </p>
            <div className="mt-3 flex justify-end gap-3">
              <Button variant="ghost" onClick={() => setConfirm(null)} autoFocus>
                Huỷ
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  const { kind, course } = confirm;
                  setConfirm(null);
                  void (kind === "delete"
                    ? act(() => api.remove(course.id), "Đã xoá khoá học.")
                    : act(() => api.unpublish(course.id), "Đã ẩn khoá học."));
                }}
              >
                {confirm.kind === "delete" ? "Xoá" : "Ẩn khoá"}
              </Button>
            </div>
          </div>
        )}
      </Sheet>

      <Toast message={toast} onDone={() => setToast(null)} />
    </>
  );
}

function CreateCourseDrawer({
  tracks,
  defaultTrack,
  onClose,
  onCreate,
}: {
  tracks: AdminTrack[];
  defaultTrack: string | null;
  onClose: () => void;
  onCreate: (input: CreateCourseInput) => Promise<void>;
}) {
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const [track, setTrack] = useState(tracks.some((t) => t.key === defaultTrack) ? (defaultTrack ?? "") : (tracks[0]?.key ?? ""));
  const [visibility, setVisibility] = useState<CourseVisibility>("public");
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const finalSlug = slugEdited ? slug : slugFromTitle(title);
  const errors = { title: titleError(title), slug: slugError(finalSlug), track: track ? null : "Chọn track." };

  const submit = async () => {
    setTouched(true);
    if (errors.title || errors.slug || errors.track) return;
    setSaving(true);
    setError(null);
    try {
      await onCreate({ title: title.trim(), slug: finalSlug, track_key: track, visibility });
    } catch (e) {
      setError(saveErrorMessage(e));
      setSaving(false);
    }
  };

  return (
    <DrawerFrame title="Tạo khoá học" onClose={onClose} onSubmit={submit} saving={saving} error={error}>
      <p className="type-body-s text-soft">Khoá mới là bản nháp: học viên chỉ thấy sau khi bạn xuất bản.</p>
      <Field label="Tên khoá" value={title} onChange={(e) => setTitle(e.target.value)} error={touched ? (errors.title ?? undefined) : undefined} maxLength={120} autoFocus />
      <SelectField
        label="Track"
        value={track}
        onChange={(e) => setTrack(e.target.value)}
        options={tracks.map((t) => ({ value: t.key, label: t.title }))}
        placeholder="Chọn track"
        error={touched ? (errors.track ?? undefined) : undefined}
      />
      <div className="flex flex-col gap-1.5">
        <SelectField
          label="Quyền truy cập"
          value={visibility}
          onChange={(e) => setVisibility(e.target.value === "member_only" ? "member_only" : "public")}
          options={COURSE_VISIBILITIES.map((v) => ({ value: v, label: COURSE_VISIBILITY_LABELS[v] }))}
        />
        <p className="type-body-s text-dim">
          {visibility === "member_only"
            ? "Chỉ Member và Mentor DSUC học được."
            : "Mọi tài khoản đã đăng nhập đều học được."}
        </p>
      </div>
      <Field
        label="Đường dẫn"
        value={finalSlug}
        onChange={(e) => {
          setSlugEdited(true);
          setSlug(e.target.value.toLowerCase());
        }}
        helper={`dsuc.website/academy/${finalSlug || "…"}`}
        error={touched ? (errors.slug ?? undefined) : undefined}
        maxLength={60}
        spellCheck={false}
      />
    </DrawerFrame>
  );
}
