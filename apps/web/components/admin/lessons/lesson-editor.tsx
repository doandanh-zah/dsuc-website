"use client";

import { AdminLink as Link, useAdminHref } from "@/components/admin/admin-link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ReadingLesson } from "@/components/academy/lesson/reading-lesson";
import { SlideLesson } from "@/components/academy/lesson/slide-lesson";
import { VideoLesson } from "@/components/academy/lesson/video-lesson";
import { KIND_TAGS } from "@/components/admin/courses/course-badges";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { AlertCircleIcon, ChevronRightIcon, ClockIcon, CloseIcon, UploadIcon } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { Toast } from "@/components/ui/toast";
import { Toggle } from "@/components/ui/toggle";
import {
  adminCoursesApi,
  findDraftLesson,
  lessonNumbers,
  publishProblems,
  withLessonMeta,
  type AdminCourse,
  type LessonMeta,
} from "@/lib/admin/courses";
import {
  adminLessonsApi,
  contentProblems,
  invalidLessonId,
  isContentKind,
  learnerContent,
  lessonEditPath,
  lessonRouteFromPath,
  parseContentDraft,
  serializeContent,
  tocOf,
  youtubePoster,
  type ContentDraft,
  type ContentKind,
  absoluteUpload,
} from "@/lib/admin/lesson-content";
import { apiFetch, ApiError } from "@/lib/api/client";
import { uploadImage } from "@/lib/api/upload";
import { ACCEPTED_TYPES } from "@/lib/upload/rules";
import { ReadingEditor, type ReadingMode } from "./reading-editor";
import { SaveStatus, type SaveState } from "./save-status";
import { SlideChecklist, SlideEditor, SlidePagePanel } from "./slide-editor";
import { VideoEditor } from "./video-editor";

const courses = adminCoursesApi(apiFetch);
const lessons = adminLessonsApi(apiFetch);

/** Autosave this long after the last edit (Figma 150:6201). */
export const AUTOSAVE_MS = 1500;

type Loaded = { kind: ContentKind; savedContent: ContentDraft; savedMeta: LessonMeta };
type Notice = { text: string; lessonId?: string; items?: string[] };
type MobileTab = "edit" | "preview" | "settings";

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const metaOf = (l: { title: string; visible: boolean; duration_minutes: number | null }): LessonMeta => ({
  title: l.title,
  visible: l.visible,
  duration_minutes: l.duration_minutes,
});

/** What is not saved yet, in words, for the leave-page dialog. */
export function unsavedChanges(savedMeta: LessonMeta, meta: LessonMeta, contentChanged: boolean): string[] {
  const out: string[] = [];
  if (savedMeta.title !== meta.title) out.push("Đổi tiêu đề bài");
  if (savedMeta.duration_minutes !== meta.duration_minutes) {
    out.push(`Đổi thời lượng: ${savedMeta.duration_minutes ?? "—"} → ${meta.duration_minutes ?? "—"} phút`);
  }
  if (savedMeta.visible !== meta.visible) out.push(meta.visible ? "Hiện bài với học viên" : "Ẩn bài với học viên");
  if (contentChanged) out.push("Sửa nội dung bài");
  return out;
}

/**
 * Figma 142:4654 (Đọc), 145:4873 (Video), 146:5074 (Slide), 150:6201 (trạng thái lưu), with their mobile
 * frames. Content goes to PATCH /admin/tables/lessons/<id>; title, duration and visibility go with the
 * course structure (PATCH /admin/courses/<id> + base_updated_at). Edits save themselves 1.5 s after the
 * last change, on Ctrl+S or "Lưu nháp"; learners see them after "Xuất bản".
 */
export function LessonEditor() {
  const route = lessonRouteFromPath(usePathname());
  const router = useRouter();
  const adminHref = useAdminHref();
  const [course, setCourse] = useState<AdminCourse | null>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [content, setContent] = useState<ContentDraft | null>(null);
  const [meta, setMeta] = useState<LessonMeta | null>(null);
  const [loadError, setLoadError] = useState<{ status: number; message: string } | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [touched, setTouched] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [leaveTo, setLeaveTo] = useState<string | null>(null);
  const [mode, setMode] = useState<ReadingMode>("split");
  const [tab, setTab] = useState<MobileTab>("edit");
  const [page, setPage] = useState<number | null>(null);
  const [nonce, setNonce] = useState(0);

  const courseId = route?.courseId ?? null;
  const lessonId = route?.lessonId ?? null;

  useEffect(() => {
    if (!courseId || !lessonId) return;
    let alive = true;
    Promise.all([courses.get(courseId), lessons.list(courseId)]).then(
      ([c, rows]) => {
        if (!alive) return;
        const found = findDraftLesson(c.draft, lessonId);
        const row = rows.find((r) => r.id === lessonId);
        if (!found) {
          setLoadError({ status: 404, message: "Bài này không còn trong bản nháp của khoá." });
          return;
        }
        if (!isContentKind(found.lesson.kind)) {
          setLoadError({ status: 415, message: `Bài ${KIND_TAGS[found.lesson.kind]} soạn câu hỏi ở màn riêng (sắp có).` });
          return;
        }
        const kind = found.lesson.kind;
        const savedContent = parseContentDraft(kind, row?.content ?? null);
        const savedMeta = metaOf(found.lesson);
        setCourse(c);
        setLoaded({ kind, savedContent, savedMeta });
        setContent(savedContent);
        setMeta(savedMeta);
        setSavedAt(c.updated_at);
        setLoadError(null);
      },
      (e: unknown) =>
        alive && setLoadError({ status: e instanceof ApiError ? e.status : 0, message: e instanceof Error ? e.message : "Lỗi không xác định." }),
    );
    return () => {
      alive = false;
    };
  }, [courseId, lessonId, nonce]);

  const contentDirty = Boolean(loaded && content && !sameJson(serializeContent(loaded.savedContent), serializeContent(content)));
  const metaDirty = Boolean(loaded && meta && !sameJson(loaded.savedMeta, meta));
  const dirty = contentDirty || metaDirty;

  // Latest values for the async save, which outlives the render that started it.
  const live = useRef({ course, loaded, content, meta, stale });
  useEffect(() => {
    live.current = { course, loaded, content, meta, stale };
  });
  const inFlight = useRef<Promise<boolean> | null>(null);

  /** Saves what changed; resolves true when everything is saved. One save at a time. */
  const save = useCallback(async (): Promise<boolean> => {
    if (inFlight.current) await inFlight.current;
    const run = (async () => {
      const { course: c, loaded: l, content: draft, meta: m, stale: isStale } = live.current;
      if (!c || !l || !draft || !m || !lessonId) return false;
      const sendContent = !sameJson(serializeContent(l.savedContent), serializeContent(draft));
      const sendMeta = !sameJson(l.savedMeta, m);
      if (!sendContent && !sendMeta) return true;
      setSaveState("saving");
      setSaveError(null);
      let current = c;
      try {
        if (sendContent) {
          await lessons.saveContent(lessonId, serializeContent(draft));
          setLoaded((x) => (x ? { ...x, savedContent: draft } : x));
          // A content write moves the course `updated_at`: reload it before saving the structure.
          current = await courses.get(c.id);
          setCourse(current);
        }
        if (sendMeta) {
          if (isStale) throw new ApiError(409, "stale_draft", "Bản nháp cấu trúc đã cũ.");
          const chapters = withLessonMeta(current.draft, lessonId, m);
          if (!chapters) throw new ApiError(409, "lesson_removed", "Bài này vừa bị gỡ khỏi khoá. Nội dung đã lưu; tiêu đề và thời lượng không lưu được.");
          current = await courses.save(c.id, { base_updated_at: current.updated_at, chapters });
          setCourse(current);
          setLoaded((x) => (x ? { ...x, savedMeta: m } : x));
        }
        setSavedAt(current.updated_at ?? new Date().toISOString());
        setSaveState("saved");
        return true;
      } catch (e) {
        if (e instanceof ApiError && e.code === "stale_draft") setStale(true);
        setSaveState("error");
        setSaveError(
          e instanceof ApiError && e.code === "stale_draft"
            ? "Cấu trúc khoá vừa đổi"
            : e instanceof ApiError && e.status === 0
              ? "Mất kết nối"
              : e instanceof Error
                ? e.message
                : "Không lưu được",
        );
        return false;
      }
    })();
    inFlight.current = run;
    try {
      return await run;
    } finally {
      if (inFlight.current === run) inFlight.current = null;
    }
  }, [lessonId]);

  // Autosave after a pause in typing; never while the structure draft is stale.
  useEffect(() => {
    if (!dirty || stale) return;
    const t = window.setTimeout(() => void save(), AUTOSAVE_MS);
    return () => window.clearTimeout(t);
  }, [content, meta, dirty, stale, save]);

  // Ctrl/⌘+S saves now.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void save();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [save]);

  // Leaving with unsaved edits: the browser asks on reload/close; in-app links open our dialog.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]");
      if (!(a instanceof HTMLAnchorElement) || a.target === "_blank" || a.origin !== window.location.origin) return;
      if (a.pathname === window.location.pathname) return;
      e.preventDefault();
      setLeaveTo(a.pathname + a.search + a.hash);
    };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty]);

  const reloadStructure = async () => {
    if (!courseId || !lessonId) return;
    try {
      const fresh = await courses.get(courseId);
      const found = findDraftLesson(fresh.draft, lessonId);
      setCourse(fresh);
      setStale(false);
      if (found) setLoaded((x) => (x ? { ...x, savedMeta: metaOf(found.lesson) } : x));
      setSaveState("dirty");
      setSaveError(null);
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : "Không tải lại được.");
    }
  };

  const problems = content ? contentProblems(content) : [];
  const errors = new Map(touched ? problems.map((p) => [p.field, p.message]) : []);

  const onPublish = async () => {
    if (!course || !meta || !lessonId) return;
    setTouched(true);
    setNotice(null);
    if (meta.visible && problems.length) {
      setNotice({ text: "Bài này chưa xuất bản được:", items: problems.map((p) => p.message) });
      return;
    }
    if (!meta.title.trim()) {
      setNotice({ text: "Nhập tiêu đề bài trước khi xuất bản." });
      return;
    }
    setPublishing(true);
    try {
      if (!(await save())) {
        setNotice({ text: "Chưa lưu được bản nháp nên chưa xuất bản. Sửa lỗi lưu rồi thử lại." });
        return;
      }
      const published = await courses.publish(course.id);
      setCourse(published);
      setToast("Đã xuất bản. Học viên thấy bản mới ngay.");
    } catch (e) {
      const bad = e instanceof ApiError ? invalidLessonId(e) : null;
      if (bad === lessonId) {
        setNotice({ text: "Máy chủ chưa nhận nội dung bài này. Kiểm tra lại các ô báo đỏ rồi xuất bản lại." });
      } else if (bad) {
        const other = findDraftLesson(live.current.course?.draft ?? course.draft, bad);
        const number = lessonNumbers(course.draft.chapters).get(bad);
        setNotice({ text: `Bài ${number ?? ""} “${other?.lesson.title || "chưa có tên"}” chưa đủ nội dung nên cả khoá chưa xuất bản được.`, lessonId: bad });
      } else if (e instanceof ApiError && e.code === "invalid_course") {
        const items = publishProblems(live.current.course?.draft ?? course.draft);
        setNotice({ text: "Khoá chưa xuất bản được.", items: items.length ? items : ["Mở trang khoá để xem lý do (chứng chỉ cần đúng một bài test cuối khoá đang hiện)."] });
      } else {
        setNotice({ text: e instanceof Error ? e.message : "Xuất bản không thành công." });
      }
    } finally {
      setPublishing(false);
    }
  };

  if (!route || loadError) {
    const missing = !route || loadError?.status === 404;
    return (
      <div role="alert" className="flex flex-col items-center gap-3 rounded-lg border border-line-subtle bg-raised px-6 py-14 text-center">
        <AlertCircleIcon size={24} className="text-danger" />
        <p className="type-body-l font-semibold text-fg">{missing ? "Không tìm thấy bài học" : loadError?.status === 415 ? "Chưa soạn được bài này ở đây" : "Không tải được bài học"}</p>
        {loadError && <p className="type-body-s max-w-[520px] text-soft">{loadError.message}</p>}
        <div className="flex gap-3">
          <Link href={courseId ? `/admin/courses/${encodeURIComponent(courseId)}` : "/admin/courses"} className="type-label-s text-link underline">
            Về trang khoá
          </Link>
          {!missing && loadError?.status !== 415 && (
            <Button variant="secondary" size="s" onClick={() => setNonce((n) => n + 1)}>
              Thử lại
            </Button>
          )}
        </div>
      </div>
    );
  }

  if (!course || !loaded || !content || !meta || !lessonId) {
    return (
      <div aria-busy="true" aria-label="Đang tải" className="flex flex-col gap-4">
        <div className="h-10 w-2/3 animate-pulse rounded-md bg-raised" />
        <div className="h-[320px] animate-pulse rounded-lg bg-raised" />
      </div>
    );
  }

  const found = findDraftLesson(course.draft, lessonId);
  const chapterIndex = found?.chapterIndex ?? 0;
  const number = lessonNumbers(course.draft.chapters).get(lessonId) ?? "";
  const coursePath = `/admin/courses/${encodeURIComponent(course.id)}`;
  const heading = `${number} ${meta.title || "Bài chưa có tên"}`.trim();
  const titleError = touched && !meta.title.trim() ? "Nhập tiêu đề bài." : undefined;
  const state: SaveState = saveState === "saving" || saveState === "error" ? saveState : dirty ? "dirty" : "saved";

  const setDuration = (v: string) => {
    const n = Number(v);
    setMeta({ ...meta, duration_minutes: v.trim() === "" || !Number.isFinite(n) || n <= 0 ? null : Math.min(600, Math.floor(n)) });
  };

  const editor =
    content.type === "reading" ? (
      <ReadingEditor draft={content} onChange={setContent} mode={mode} errors={errors} />
    ) : content.type === "video" ? (
      <VideoEditor draft={content} onChange={setContent} title={meta.title} errors={errors} />
    ) : (
      <SlideEditor draft={content} onChange={setContent} selected={page} onSelect={setPage} errors={errors} />
    );

  const settings = (
    <AsideCard title="Cài đặt bài">
      <Field
        label={content.type === "video" ? "Thời lượng (phút)" : "Thời lượng ước tính (phút)"}
        type="number"
        min={1}
        max={600}
        inputMode="numeric"
        value={meta.duration_minutes ?? ""}
        onChange={(e) => setDuration(e.target.value)}
        helper="Nhập tay."
      />
      <p className="type-micro break-all text-dim">
        Học viên thấy ở /academy/{course.draft.slug}/{lessonId} sau khi xuất bản.
      </p>
    </AsideCard>
  );

  const aside = (
    <>
      {content.type === "video" && (
        <AsideCard title="Ảnh bìa (poster)">
          <PosterPicker url={content.poster_url} videoUrl={content.video_url} error={errors.get("poster_url")} onChange={(poster_url) => setContent({ ...content, poster_url })} />
        </AsideCard>
      )}
      {content.type === "slide" && (
        <>
          <AsideCard>
            <SlidePagePanel draft={content} onChange={setContent} selected={page} onSelect={setPage} errors={errors} />
          </AsideCard>
          <AsideCard title="Kiểm tra trước khi xuất bản">
            <SlideChecklist draft={content} />
          </AsideCard>
        </>
      )}
      {settings}
      {content.type === "reading" && <TocCard markdown={content.markdown} />}
    </>
  );

  const previewButton = (
    <Button variant="ghost" size="s" onClick={() => setPreviewOpen(true)}>
      Xem như học viên
    </Button>
  );
  const actions = (
    <>
      <Button variant="secondary" size="s" onClick={() => void save()} disabled={!dirty || state === "saving"}>
        {state === "saving" ? "Đang lưu" : "Lưu nháp"}
      </Button>
      <Button size="s" onClick={() => void onPublish()} disabled={publishing || (course.status === "published" && course.pending_changes === 0 && !dirty)} icon={<UploadIcon size={16} />}>
        {publishing ? "Đang xuất bản" : "Xuất bản"}
      </Button>
    </>
  );

  return (
    <>
      <nav aria-label="Vị trí" className="type-micro hidden flex-wrap items-center gap-2 text-dim lg:flex">
        <span>Admin</span>
        <ChevronRightIcon size={14} />
        <Link href="/admin/courses" className="hover:text-fg">
          Khoá học
        </Link>
        <ChevronRightIcon size={14} />
        <Link href={coursePath} className="max-w-[240px] truncate hover:text-fg">
          {course.draft.title || "Khoá chưa có tên"}
        </Link>
        <ChevronRightIcon size={14} />
        <span>Chương {chapterIndex + 1}</span>
        <ChevronRightIcon size={14} />
        <span className="text-soft">Bài {number}</span>
      </nav>
      <Link href={coursePath} className="type-micro text-soft hover:text-fg lg:hidden">
        ← {course.draft.title || "Về trang khoá"}
      </Link>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between lg:gap-6">
        <h1 className="type-h2 min-w-0 flex-1 break-words text-fg lg:min-w-[360px]">{heading}</h1>
        <div className="flex min-w-0 flex-wrap items-center gap-3 lg:max-w-[60%] lg:justify-end">
          <SaveStatus state={state} savedAt={savedAt} error={saveError} pending={course.pending_changes} onRetry={() => void save()} />
          <div className="flex items-center gap-3 max-lg:hidden">
            {previewButton}
            {actions}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="type-micro flex flex-wrap items-center gap-2 text-dim">
          <span className="rounded-sm bg-(--blue-muted) px-2 py-1 text-(--role-member)">{KIND_TAGS[loaded.kind]}</span>
          Chương {chapterIndex + 1} · {found?.chapter.title || "Chưa có tên"}
        </p>
        <Toggle checked={meta.visible} onChange={(visible) => setMeta({ ...meta, visible })} label="Hiện với học viên" />
      </div>

      {stale && (
        <div role="alert" className="type-body-s flex flex-col gap-3 rounded-md border border-(--warning)/60 bg-(--warning-bg) px-4 py-3 text-(--warning) md:flex-row md:items-center">
          <ClockIcon size={16} className="shrink-0" />
          <p className="flex-1">
            Cấu trúc khoá (chương, bài, thứ tự) vừa được người khác lưu. Tải lại để xem bản mới; tiêu đề, thời lượng và hiện/ẩn bạn vừa sửa được giữ để lưu lại. Nội dung bài không bị ảnh hưởng.
          </p>
          <Button variant="secondary" size="s" onClick={() => void reloadStructure()}>
            Tải lại bản nháp
          </Button>
        </div>
      )}

      {notice && (
        <div role="alert" className="type-body-s flex items-start gap-3 rounded-md border border-danger/50 bg-danger/10 px-4 py-3 text-danger">
          <AlertCircleIcon className="mt-[2px] shrink-0" />
          <div className="min-w-0 flex-1">
            <p>{notice.text}</p>
            {notice.items && (
              <ul className="list-disc pl-5">
                {notice.items.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            )}
            {notice.lessonId && (
              <Link href={lessonEditPathFor(course, notice.lessonId)} className="mt-1 inline-block text-link underline">
                Mở bài cần sửa
              </Link>
            )}
          </div>
          <button type="button" onClick={() => setNotice(null)} aria-label="Đóng thông báo" className="flex rounded-sm">
            <CloseIcon size={16} />
          </button>
        </div>
      )}

      {/* Mobile tabs (Figma 142:5019) */}
      <div role="group" aria-label="Phần của bài" className="flex gap-6 border-b border-line-subtle lg:hidden">
        {(
          [
            ["edit", "Soạn"],
            ["preview", "Xem trước"],
            ["settings", "Cài đặt"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={tab === key}
            onClick={() => setTab(key)}
            className={`type-micro -mb-px border-b-2 pb-3 ${tab === key ? "border-accent text-fg" : "border-transparent text-dim hover:text-soft"}`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="grid gap-6 pb-24 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start lg:pb-0">
        <div className={`flex min-w-0 flex-col gap-5 ${tab === "edit" ? "" : "max-lg:hidden"}`}>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <Field
              label="Tiêu đề bài"
              value={meta.title}
              onChange={(e) => setMeta({ ...meta, title: e.target.value })}
              error={titleError}
              maxLength={120}
              className="min-w-[240px] flex-1"
            />
            {content.type === "reading" && (
              <div role="group" aria-label="Chế độ soạn" className="flex rounded-md border border-line-subtle p-1 max-lg:hidden">
                {(
                  [
                    ["edit", "Soạn"],
                    ["split", "Chia đôi"],
                    ["preview", "Xem trước"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={mode === key}
                    onClick={() => setMode(key)}
                    className={`type-micro rounded-sm px-3 py-2 ${mode === key ? "bg-surface-selected text-fg" : "text-soft hover:text-fg"}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>
          {editor}
        </div>

        {tab === "preview" && (
          <div className="flex min-w-0 flex-col gap-4 lg:hidden">
            <LearnerPreview kind={loaded.kind} title={meta.title} content={content} />
          </div>
        )}

        <aside className={`flex flex-col gap-4 lg:sticky lg:top-8 ${tab === "settings" ? "" : "max-lg:hidden"}`}>{aside}</aside>
      </div>

      {/* Mobile action bar: the learner view is the "Xem trước" tab, so only save and publish here (390px). */}
      <div className="fixed inset-x-0 bottom-0 z-20 flex items-center justify-end gap-3 border-t border-line-subtle bg-bg/95 px-4 py-3 backdrop-blur lg:hidden">
        {actions}
      </div>

      <Sheet open={previewOpen} onClose={() => setPreviewOpen(false)} label="Xem như học viên" variant="wide">
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between gap-3 border-b border-line-subtle px-5 py-4 md:px-8">
            <p className="type-micro text-(--warning)">Xem như học viên · bản nháp, học viên chưa thấy</p>
            <button type="button" onClick={() => setPreviewOpen(false)} aria-label="Đóng xem trước" className="flex rounded-sm text-soft hover:text-fg" autoFocus>
              <CloseIcon size={20} />
            </button>
          </div>
          <div className="flex flex-1 flex-col gap-6 overflow-y-auto px-5 py-8 md:px-8">
            <div className="flex flex-col gap-2">
              <p className="type-micro text-dim">
                Bài {number} · Chương {chapterIndex + 1} · {found?.chapter.title}
              </p>
              <h2 className="type-h2 text-fg">{meta.title || "Bài chưa có tên"}</h2>
            </div>
            <LearnerPreview kind={loaded.kind} title={meta.title} content={content} />
          </div>
        </div>
      </Sheet>

      <Sheet open={leaveTo !== null} onClose={() => setLeaveTo(null)} label="Rời trang khi chưa lưu" variant="confirm">
        {leaveTo !== null && (
          <div className="flex flex-col gap-3 p-6">
            <h2 className="type-h3 text-fg">Rời trang khi chưa lưu?</h2>
            {(() => {
              const items = unsavedChanges(loaded.savedMeta, meta, contentDirty);
              return (
                <>
                  <p className="type-body-s text-soft">Bạn có {items.length} thay đổi chưa lưu nháp. Rời trang bây giờ sẽ mất các thay đổi này.</p>
                  <ul className="type-body-s list-disc rounded-md bg-surface py-3 pr-3 pl-8 text-fg">
                    {items.map((x) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ul>
                </>
              );
            })()}
            <div className="mt-3 flex flex-wrap justify-end gap-3">
              <Button variant="secondary" onClick={() => setLeaveTo(null)} autoFocus>
                Ở lại trang
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  const to = leaveTo;
                  setLeaveTo(null);
                  // Drop the edits first so the leave guard lets the navigation through.
                  setContent(loaded.savedContent);
                  setMeta(loaded.savedMeta);
                  router.push(to);
                }}
              >
                Rời trang, bỏ thay đổi
              </Button>
            </div>
          </div>
        )}
      </Sheet>

      <Toast message={toast} onDone={() => setToast(null)} />
    </>
  );

  function lessonEditPathFor(c: AdminCourse, id: string): string {
    const target = findDraftLesson(c.draft, id);
    return adminHref(target && isContentKind(target.lesson.kind) ? lessonEditPath(c.id, id) : `/admin/courses/${encodeURIComponent(c.id)}`);
  }
}

function AsideCard({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-lg border border-line-subtle bg-raised p-5">
      {title && <h2 className="type-body-m font-semibold text-fg">{title}</h2>}
      {children}
    </section>
  );
}

/** Generated table of contents (## and ###), as learners will see it. */
function TocCard({ markdown }: { markdown: string }) {
  const toc = tocOf(markdown);
  const [open, setOpen] = useState(false);
  return (
    <section className="flex flex-col gap-3 rounded-lg border border-line-subtle bg-raised p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="type-body-m font-semibold text-fg">Mục lục (tự sinh)</h2>
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="type-micro rounded-sm text-soft lg:hidden">
          {toc.length} mục
        </button>
        <span className="type-micro rounded-sm bg-surface-hover px-2 py-0.5 text-soft max-lg:hidden">H2 · H3</span>
      </div>
      <div className={open ? "" : "max-lg:hidden"}>
        {toc.length ? (
          <ol className="flex flex-col gap-2">
            {toc.map((h, i) => (
              <li key={`${h.id}-${i}`} className={`type-body-s flex gap-2 text-fg ${h.level === 3 ? "pl-4" : ""}`}>
                <span aria-hidden="true" className="type-code text-dim">
                  {h.level === 2 ? "##" : "###"}
                </span>
                {h.title}
              </li>
            ))}
          </ol>
        ) : (
          <p className="type-body-s text-soft">Chưa có tiêu đề ## hoặc ###.</p>
        )}
        <p className="type-micro mt-3 text-dim">Sinh từ tiêu đề ## và ###. Đổi tiêu đề trong bài để đổi mục lục.</p>
      </div>
    </section>
  );
}

/** Poster: from YouTube, or an uploaded PNG/JPG/WebP ≤ 2 MB. */
function PosterPicker({ url, videoUrl, error, onChange }: { url: string; videoUrl: string; error?: string; onChange: (url: string) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fromYoutube = youtubePoster(videoUrl);
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setUploadError(null);
    setBusy(true);
    try {
      onChange(absoluteUpload((await uploadImage(file)).url));
    } catch (e) {
      setUploadError(`${file.name} — ${e instanceof Error ? e.message : "Tải ảnh lên không thành công."}`);
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };
  return (
    <div className="flex flex-col gap-3">
      <input ref={inputRef} type="file" accept={ACCEPTED_TYPES} className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => void pick(e.target.files?.[0])} />
      {url.trim() ? (
        // eslint-disable-next-line @next/next/no-img-element -- admin preview of an uploaded URL
        <img src={url} alt="Ảnh bìa hiện tại" className={`aspect-video w-full rounded-md border border-line-subtle object-cover ${busy ? "animate-pulse" : ""}`} />
      ) : (
        <div className="flex aspect-video w-full items-center justify-center rounded-md bg-surface p-4 text-center">
          <p className="type-micro text-dim">{fromYoutube ? "Chưa chọn: học viên thấy ảnh của YouTube" : "Chưa có ảnh bìa"}</p>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {fromYoutube && url !== fromYoutube && (
          <Button variant="ghost" size="s" onClick={() => onChange(fromYoutube)} disabled={busy}>
            Lấy từ YouTube
          </Button>
        )}
        <Button variant="secondary" size="s" onClick={() => inputRef.current?.click()} disabled={busy}>
          {busy ? "Đang tải" : "Tải ảnh"}
        </Button>
        {url.trim() && (
          <Button variant="ghost" size="s" onClick={() => onChange("")} disabled={busy}>
            Bỏ ảnh
          </Button>
        )}
      </div>
      {(uploadError || error) && (
        <p role="alert" className="type-body-s text-danger">
          {uploadError ?? error}
        </p>
      )}
      <p className="type-micro text-dim">PNG · JPG · WebP ≤ 2 MB · không nhận SVG · 16:9</p>
    </div>
  );
}

/**
 * The draft through the learner components, built in the browser (the learner API only serves the
 * published snapshot; answers and admin-only fields never reach this view).
 */
function LearnerPreview({ kind, title, content }: { kind: ContentKind; title: string; content: ContentDraft }) {
  const c = learnerContent(content);
  if (!c) return <p className="type-body-s rounded-lg border border-dashed border-line px-4 py-10 text-center text-soft">Chưa đủ nội dung để xem trước.</p>;
  if (kind === "video" && c.type === "video") return <VideoLesson content={c} title={title || "Video bài học"} />;
  if (kind === "slide" && c.type === "slide") {
    return c.pages.length ? <SlideLesson content={c} title={title} /> : <p className="type-body-s text-soft">Slide chưa có trang nào.</p>;
  }
  if (c.type === "reading") return <ReadingLesson content={c} />;
  return null;
}
