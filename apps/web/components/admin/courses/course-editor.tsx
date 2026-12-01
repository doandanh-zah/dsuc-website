"use client";

import { AdminLink as Link, useAdminHref } from "@/components/admin/admin-link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChapterEditor } from "@/components/admin/courses/chapter-editor";
import { AccessBadge, StatusBadge } from "@/components/admin/courses/course-badges";
import { RowMenu } from "@/components/admin/users/row-menu";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { AlertCircleIcon, ChevronRightIcon, CloseIcon, GripIcon, TrashIcon, UploadIcon } from "@/components/ui/icons";
import { SelectField } from "@/components/ui/select-field";
import { Sheet } from "@/components/ui/sheet";
import { TextareaField } from "@/components/ui/textarea-field";
import { Toast } from "@/components/ui/toast";
import { Toggle } from "@/components/ui/toggle";
import {
  COURSE_VISIBILITIES,
  COURSE_VISIBILITY_LABELS,
  MAX_DESCRIPTION_LENGTH,
  adminCoursesApi,
  countChanges,
  lessonNumbers,
  publishProblems,
  sameDraft,
  slugError,
  titleError,
  type AdminCourse,
  type AdminTrack,
  type CourseDraft,
  type CourseVisibility,
} from "@/lib/admin/courses";
import { formatPublishEmailNotice } from "@/lib/admin/emails";
import { invalidLessonId, lessonEditPath } from "@/lib/admin/lesson-content";
import { apiFetch, ApiError } from "@/lib/api/client";
import { uploadImage } from "@/lib/api/upload";
import { ACCEPTED_TYPES } from "@/lib/upload/rules";

const api = adminCoursesApi(apiFetch);

/** Admin-host "/courses/<id>" or legacy "/admin/courses/<id>" → id. */
export function courseIdFromPath(pathname: string): string | null {
  const m = /^(?:\/admin)?\/courses\/([^/]+)\/?$/.exec(pathname);
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return null;
  }
}

const timeOf = (iso: string | null) =>
  iso ? new Intl.DateTimeFormat("vi-VN", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(iso)) : "";

type Tab = "content" | "info" | "settings";

/**
 * Figma 98:4196 (desktop) / 98:4575 (mobile): one course. Edits stay in the browser until
 * "Lưu nháp"; "Xuất bản" saves and publishes. Learners keep seeing the published version until then.
 */
export function CourseEditor() {
  const adminHref = useAdminHref();
  const courseId = courseIdFromPath(usePathname());
  const router = useRouter();
  const [course, setCourse] = useState<AdminCourse | null>(null);
  const [draft, setDraft] = useState<CourseDraft | null>(null);
  const [tracks, setTracks] = useState<AdminTrack[]>([]);
  const [loadError, setLoadError] = useState<{ status: number; message: string } | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  /** Lesson a publish error points at (`field = lessons.<id>`), linked from the alert. */
  const [problemLesson, setProblemLesson] = useState<string | null>(null);
  const [busy, setBusy] = useState<"save" | "publish" | null>(null);
  const [confirm, setConfirm] = useState<"delete" | "unpublish" | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [notifyLearners, setNotifyLearners] = useState(true);
  const [tab, setTab] = useState<Tab>("content");
  const [touched, setTouched] = useState(false);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!courseId) return;
    let alive = true;
    Promise.all([api.get(courseId), api.tracks()]).then(
      ([c, t]) => {
        if (!alive) return;
        setCourse(c);
        setDraft(c.draft);
        setNotifyLearners(!c.published_at);
        setTracks(t);
        setLoadError(null);
      },
      (e: unknown) =>
        alive &&
        setLoadError({ status: e instanceof ApiError ? e.status : 0, message: e instanceof Error ? e.message : "Lỗi không xác định." }),
    );
    return () => {
      alive = false;
    };
  }, [courseId, nonce]);

  const dirty = Boolean(course && draft && !sameDraft(course.draft, draft));

  // Warn before leaving with unsaved edits.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const update = useCallback((patch: Partial<CourseDraft>) => setDraft((d) => (d ? { ...d, ...patch } : d)), []);

  const saveDraft = async (): Promise<AdminCourse | null> => {
    if (!course || !draft) return null;
    if (!dirty) return course;
    const saved = await api.save(course.id, { ...draft, base_updated_at: course.updated_at });
    setCourse(saved);
    setDraft(saved.draft);
    return saved;
  };

  const errorText = (e: unknown) => {
    if (e instanceof ApiError && e.code === "stale_draft") return `${e.message} Các sửa đổi chưa lưu sẽ mất khi tải lại.`;
    return e instanceof Error ? e.message : "Thao tác không thành công.";
  };

  const onSave = async () => {
    setTouched(true);
    setProblems([]);
    setProblemLesson(null);
    setBusy("save");
    try {
      await saveDraft();
      setToast("Đã lưu nháp.");
    } catch (e) {
      setProblems([errorText(e)]);
    } finally {
      setBusy(null);
    }
  };

  const onPublish = async () => {
    if (!draft) return;
    setTouched(true);
    const found = publishProblems(draft);
    setProblems(found);
    setProblemLesson(null);
    if (found.length) return;
    setBusy("publish");
    try {
      const saved = await saveDraft();
      if (!saved) return;
      const published = await api.publish(saved.id, { notify_learners: notifyLearners });
      setCourse(published);
      setDraft(published.draft);
      setNotifyLearners(false);
      setToast(formatPublishEmailNotice(published.email_notification));
    } catch (e) {
      const bad = e instanceof ApiError ? invalidLessonId(e) : null;
      const lesson = bad ? draft.chapters.flatMap((c) => c.lessons).find((l) => l.id === bad) : undefined;
      if (bad && lesson) {
        const number = lessonNumbers(draft.chapters).get(bad);
        setProblems([`Bài ${number} “${lesson.title || "chưa có tên"}” chưa đủ nội dung để xuất bản.`]);
        setProblemLesson(bad);
      } else {
        setProblems([errorText(e)]);
      }
    } finally {
      setBusy(null);
    }
  };

  if (!courseId || loadError) {
    const missing = !courseId || loadError?.status === 404;
    return (
      <div role="alert" className="flex flex-col items-center gap-3 rounded-lg border border-line-subtle bg-raised px-6 py-14 text-center">
        <AlertCircleIcon size={24} className="text-danger" />
        <p className="type-body-l font-semibold text-fg">{missing ? "Không tìm thấy khoá học" : "Không tải được khoá học"}</p>
        {!missing && <p className="type-body-s max-w-[520px] text-soft">{loadError?.message}</p>}
        <div className="flex gap-3">
          <Link href="/admin/courses" className="type-label-s text-link underline">
            Về danh sách khoá
          </Link>
          {!missing && (
            <Button variant="secondary" size="s" onClick={() => setNonce((n) => n + 1)}>
              Thử lại
            </Button>
          )}
        </div>
      </div>
    );
  }

  if (!course || !draft) {
    return (
      <div aria-busy="true" aria-label="Đang tải" className="flex flex-col gap-4">
        <div className="h-10 w-2/3 animate-pulse rounded-md bg-raised" />
        <div className="h-[220px] animate-pulse rounded-lg bg-raised" />
        <div className="h-[220px] animate-pulse rounded-lg bg-raised" />
      </div>
    );
  }

  const pending = countChanges(course.published, draft);
  const canPublish = course.status !== "published" || pending > 0;
  const statusLine = [
    course.status === "draft" ? "Chưa xuất bản" : pending > 0 ? `Có ${pending} thay đổi chưa xuất bản` : "Không có thay đổi chưa xuất bản",
    dirty ? "Chưa lưu nháp" : course.updated_at ? `Lưu lúc ${timeOf(course.updated_at)}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const errors = touched ? { title: titleError(draft.title), slug: slugError(draft.slug) } : { title: null, slug: null };

  const info = (
    <div className="flex flex-col gap-5">
      <Field label="Tên khoá" value={draft.title} onChange={(e) => update({ title: e.target.value })} error={errors.title ?? undefined} maxLength={120} />
      <SelectField
        label="Track"
        value={draft.track_key ?? ""}
        onChange={(e) => update({ track_key: e.target.value || null })}
        options={tracks.map((t) => ({ value: t.key, label: t.title }))}
        placeholder="Chọn track"
      />
      <TextareaField
        label="Mô tả ngắn"
        value={draft.description}
        onChange={(e) => update({ description: e.target.value })}
        rows={3}
        maxLength={MAX_DESCRIPTION_LENGTH}
        helper={`${draft.description.length}/${MAX_DESCRIPTION_LENGTH}`}
      />
      <Field
        label="Đường dẫn"
        value={draft.slug}
        onChange={(e) => update({ slug: e.target.value.toLowerCase() })}
        error={errors.slug ?? undefined}
        helper={course.published && course.published.slug !== draft.slug ? "Đổi đường dẫn làm hỏng link cũ đã chia sẻ." : `/academy/${draft.slug}`}
        maxLength={60}
        spellCheck={false}
      />
      <CoverUpload url={draft.cover_url} onChange={(cover_url) => update({ cover_url })} />
    </div>
  );

  const settings = (
    <div className="flex flex-col gap-4">
      <SettingToggle
        checked={draft.certificate}
        onChange={(certificate) => update({ certificate })}
        label="Cấp chứng chỉ khi đạt test cuối khoá"
      />
      <SettingToggle
        checked={draft.sequential}
        onChange={(sequential) => update({ sequential })}
        label="Bắt buộc học theo thứ tự"
        help="Chương sau mở khi đạt bài test của chương trước."
      />
      <div className="flex flex-col gap-1.5">
        <SelectField
          label="Quyền truy cập"
          value={draft.visibility}
          onChange={(e) => {
            const visibility = (e.target.value === "member_only" ? "member_only" : "public") as CourseVisibility;
            update({ visibility, members_only: visibility === "member_only" });
          }}
          options={COURSE_VISIBILITIES.map((v) => ({ value: v, label: COURSE_VISIBILITY_LABELS[v] }))}
        />
        <p className="type-body-s text-dim">
          {draft.visibility === "member_only"
            ? "Chỉ Member và Mentor DSUC học được. Tài khoản community chỉ xem trước giáo trình bị khoá."
            : "Mọi tài khoản đã đăng nhập đều học được khoá này."}
        </p>
      </div>
    </div>
  );

  const tabs: { key: Tab; label: string }[] = [
    { key: "content", label: "Nội dung" },
    { key: "info", label: "Thông tin" },
    { key: "settings", label: "Cài đặt" },
  ];

  return (
    <>
      <nav aria-label="Vị trí" className="type-micro hidden items-center gap-2 text-dim lg:flex">
        <span>Admin</span>
        <ChevronRightIcon size={14} />
        <Link href="/admin/courses" className="hover:text-fg">
          Khoá học
        </Link>
        <ChevronRightIcon size={14} />
        <span className="truncate text-soft">{draft.title || "Khoá chưa có tên"}</span>
      </nav>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between lg:gap-6">
        <div className="flex min-w-0 flex-col gap-3">
          <h1 className="type-h2 break-words text-fg">{draft.title || "Khoá chưa có tên"}</h1>
          <p className="type-micro flex flex-wrap items-center gap-2 text-dim" aria-live="polite">
            <StatusBadge status={course.status} />
            <AccessBadge visibility={draft.visibility} />
            {statusLine}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-3 max-lg:hidden">
          <Button variant="secondary" size="s" onClick={() => void onSave()} disabled={!dirty || busy !== null}>
            {busy === "save" ? "Đang lưu" : "Lưu nháp"}
          </Button>
          <Button size="s" onClick={() => void onPublish()} disabled={!canPublish || busy !== null} icon={<UploadIcon size={16} />}>
            {busy === "publish" ? "Đang xuất bản" : "Xuất bản"}
          </Button>
          <RowMenu
            label="Thao tác khác cho khoá"
            items={[
              ...(course.status === "published"
                ? [{ label: "Ẩn khoá với học viên", icon: <CloseIcon size={16} />, onSelect: () => setConfirm("unpublish") }]
                : []),
              { label: "Xoá khoá", icon: <TrashIcon size={16} />, danger: true, onSelect: () => setConfirm("delete") },
            ]}
          />
        </div>
      </div>

      <div className="rounded-lg border border-line-subtle bg-raised px-4 py-3">
        <label className="flex cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            checked={notifyLearners}
            onChange={(e) => setNotifyLearners(e.target.checked)}
            disabled={busy !== null}
            className="mt-1 size-4 shrink-0 cursor-pointer accent-accent"
          />
          <span className="flex flex-col gap-0.5">
            <span className="type-label-s text-fg">Gửi email thông báo cho học viên</span>
            <span className="type-body-s text-dim">
              {draft.visibility === "member_only"
                ? "Chỉ gửi tới Member & Mentor đang hoạt động có email."
                : "Gửi tới toàn bộ tài khoản đang hoạt động có email."}
            </span>
          </span>
        </label>
      </div>

      {problems.length > 0 && (
        <div role="alert" className="type-body-s flex items-start gap-3 rounded-md border border-danger/50 bg-danger/10 px-4 py-3 text-danger">
          <AlertCircleIcon className="mt-[2px]" />
          <div className="min-w-0 flex-1">
            {problems.length === 1 ? (
              <p>
                {problems[0]}
                {problemLesson && (
                  <>
                    {" "}
                    <Link href={lessonEditPath(course.id, problemLesson)} className="text-link underline">
                      Mở bài để sửa
                    </Link>
                  </>
                )}
              </p>
            ) : (
              <>
                <p>Chưa xuất bản được:</p>
                <ul className="list-disc pl-5">
                  {problems.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              </>
            )}
          </div>
          <button type="button" onClick={() => (setProblems([]), setProblemLesson(null))} aria-label="Đóng thông báo" className="flex rounded-sm">
            <CloseIcon size={16} />
          </button>
        </div>
      )}

      {/* Mobile tabs (Figma 98:4575) */}
      <div role="group" aria-label="Phần của khoá" className="flex rounded-lg bg-raised p-1 lg:hidden">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            aria-pressed={tab === t.key}
            onClick={() => setTab(t.key)}
            className={`type-label-s flex-1 rounded-md py-2 transition-colors ${tab === t.key ? "bg-surface-selected text-fg" : "text-soft hover:text-fg"}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="grid gap-6 pb-24 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start lg:pb-0">
        <section
          id="panel-content"
          aria-labelledby="content-title"
          className={`flex flex-col gap-3 ${tab === "content" ? "" : "max-lg:hidden"}`}
        >
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="content-title" className="type-h4 text-fg">
              Chương và bài
            </h2>
            <p className="type-micro flex items-center gap-1 text-dim">
              <span className="lg:hidden">Giữ</span>
              <span className="max-lg:hidden">Kéo</span>
              <GripIcon size={12} />
              <span>để đổi thứ tự</span>
            </p>
          </div>
          <ChapterEditor
            chapters={draft.chapters}
            onChange={(chapters) => update({ chapters })}
            renderLessonTitle={(l) => {
              const title = l.title || <span className="text-dim">Bài chưa có tên</span>;
              // Only saved lessons exist on the server.
              const saved = course.draft.chapters.some((c) => c.lessons.some((x) => x.id === l.id));
              if (!saved) return title;
              return (
                <Link
                  href={lessonEditPath(course.id, l.id)}
                  onClick={(e) => {
                    if (!dirty) return;
                    e.preventDefault();
                    setProblemLesson(null);
                    setProblems(["Lưu nháp cấu trúc khoá trước khi mở bài để soạn nội dung."]);
                  }}
                  className="rounded-sm underline-offset-4 hover:text-accent hover:underline"
                >
                  {title}
                </Link>
              );
            }}
          />
        </section>

        <aside className="flex flex-col gap-5 lg:sticky lg:top-8 lg:rounded-lg lg:border lg:border-line-subtle lg:bg-raised lg:p-5">
          <section id="panel-info" aria-labelledby="info-title" className={`flex flex-col gap-5 ${tab === "info" ? "" : "max-lg:hidden"}`}>
            <h2 id="info-title" className="type-h4 text-fg">
              Thông tin khoá
            </h2>
            {info}
          </section>
          <section
            id="panel-settings"
            aria-labelledby="settings-title"
            className={`flex flex-col gap-4 lg:border-t lg:border-line-subtle lg:pt-5 ${tab === "settings" ? "" : "max-lg:hidden"}`}
          >
            <h2 id="settings-title" className="type-h4 text-fg">
              Cài đặt
            </h2>
            {settings}
            <div className="flex flex-col gap-2 border-t border-line-subtle pt-4 lg:hidden">
              {course.status === "published" && (
                <Button variant="secondary" size="s" onClick={() => setConfirm("unpublish")}>
                  Ẩn khoá với học viên
                </Button>
              )}
              <Button variant="danger" size="s" onClick={() => setConfirm("delete")} icon={<TrashIcon size={16} />}>
                Xoá khoá
              </Button>
            </div>
          </section>
        </aside>
      </div>

      {/* Mobile action bar */}
      <div className="fixed inset-x-0 bottom-0 z-20 flex items-center gap-3 border-t border-line-subtle bg-bg/95 px-4 py-3 backdrop-blur lg:hidden">
        <Button variant="ghost" size="s" onClick={() => void onSave()} disabled={!dirty || busy !== null}>
          {busy === "save" ? "Đang lưu" : "Lưu nháp"}
        </Button>
        <span className="flex-1" />
        <Button size="s" onClick={() => void onPublish()} disabled={!canPublish || busy !== null} icon={<UploadIcon size={16} />}>
          {busy === "publish" ? "Đang xuất bản" : "Xuất bản"}
        </Button>
      </div>

      <Sheet open={confirm !== null} onClose={() => setConfirm(null)} label={confirm === "delete" ? "Xoá khoá học" : "Ẩn khoá học"} variant="confirm">
        {confirm && (
          <div className="flex flex-col gap-3 p-6">
            <h2 className="type-h3 text-fg">{confirm === "delete" ? "Xoá khoá học?" : "Ẩn khoá học?"}</h2>
            <p className="type-body-s text-soft">
              {confirm === "delete"
                ? "Khoá, mọi chương và bài sẽ bị xoá. Học viên mất tiến độ của khoá này. Không hoàn tác được."
                : "Học viên sẽ không thấy khoá này nữa. Tiến độ vẫn giữ; xuất bản lại để hiện khoá."}
            </p>
            <div className="mt-3 flex justify-end gap-3">
              <Button variant="ghost" onClick={() => setConfirm(null)} autoFocus>
                Huỷ
              </Button>
              <Button
                variant="danger"
                onClick={async () => {
                  const kind = confirm;
                  setConfirm(null);
                  try {
                    if (kind === "delete") {
                      await api.remove(course.id);
                      router.push(adminHref("/admin/courses"));
                    } else {
                      const hidden = await api.unpublish(course.id);
                      setCourse(hidden);
                      setToast("Đã ẩn khoá với học viên.");
                    }
                  } catch (e) {
                    setProblemLesson(null);
                    setProblems([errorText(e)]);
                  }
                }}
              >
                {confirm === "delete" ? "Xoá" : "Ẩn khoá"}
              </Button>
            </div>
          </div>
        )}
      </Sheet>

      <Toast message={toast} onDone={() => setToast(null)} />
    </>
  );
}

function SettingToggle({ checked, onChange, label, help }: { checked: boolean; onChange: (v: boolean) => void; label: string; help?: string }) {
  return (
    <div className="flex flex-col gap-1">
      <Toggle checked={checked} onChange={onChange} label={label} className="w-full flex-row-reverse justify-between" />
      {help && <p className="type-body-s text-dim">{help}</p>}
    </div>
  );
}

/** Figma "Ảnh bìa": dashed drop box; the file goes to /api/upload and the draft keeps the URL. */
function CoverUpload({ url, onChange }: { url: string | null; onChange: (url: string | null) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      onChange((await uploadImage(file)).url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Tải ảnh lên không thành công.");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <span id="cover-label" className="type-label-s text-soft">
        Ảnh bìa
      </span>
      <input ref={inputRef} type="file" accept={ACCEPTED_TYPES} className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => void pick(e.target.files?.[0])} />
      {url ? (
        <div className="flex flex-col gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element -- admin preview of an uploaded URL */}
          <img src={url} alt="Ảnh bìa hiện tại" className={`aspect-[1200/630] w-full rounded-md border border-line-subtle object-cover ${busy ? "animate-pulse" : ""}`} />
          <div className="flex gap-2">
            <Button variant="secondary" size="s" onClick={() => inputRef.current?.click()} disabled={busy}>
              {busy ? "Đang tải" : "Đổi ảnh"}
            </Button>
            <Button variant="ghost" size="s" onClick={() => onChange(null)} disabled={busy}>
              Bỏ ảnh
            </Button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          aria-labelledby="cover-label cover-hint"
          onClick={() => inputRef.current?.click()}
          disabled={busy}
          className="flex flex-col items-center gap-2 rounded-md border border-dashed border-line px-4 py-6 text-soft transition-colors hover:border-accent hover:text-accent"
        >
          <UploadIcon size={18} />
          <span id="cover-hint" className="type-micro">
            {busy ? "Đang tải lên…" : "Tải ảnh lên · 1200×630"}
          </span>
        </button>
      )}
      {error && (
        <p role="alert" className="type-body-s text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
