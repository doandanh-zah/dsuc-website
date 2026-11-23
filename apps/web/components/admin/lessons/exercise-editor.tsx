"use client";

import { AdminLink as Link, useAdminHref } from "@/components/admin/admin-link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { CodeEditor } from "@/components/academy/playground/code-editor";
import dynamic from "next/dynamic";
import { RowMenu } from "@/components/admin/users/row-menu";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { AlertCircleIcon, CheckCircleIcon, ChevronRightIcon, CloseIcon, FileTextIcon, GripIcon, LockIcon, PencilIcon, PlusIcon, TrashIcon, UploadIcon } from "@/components/ui/icons";
import { SelectField } from "@/components/ui/select-field";
import { Sheet } from "@/components/ui/sheet";
import { Toast } from "@/components/ui/toast";
import { adminCoursesApi, findDraftLesson, lessonNumbers, moveItem, type AdminCourse } from "@/lib/admin/courses";
import {
  EXERCISE_LIMITS,
  FILE_LANGUAGES,
  FILE_ROLE_LABELS,
  adminExercisesApi,
  emptyExercise,
  exerciseEditPath,
  exerciseProblems,
  exerciseRouteFromPath,
  isProgramAddress,
  languageOfPath,
  publicConfig,
  sameExercise,
  solutionFiles,
  withSolution,
  type ExerciseDraft,
  type FileLanguage,
  type FileRole,
  type SampleFile,
} from "@/lib/admin/exercise-config";
import { approvalsPath, exerciseApprovalsApi, type ApprovalStatus } from "@/lib/admin/exercise-approvals";
import { invalidLessonId, lessonEditPath } from "@/lib/admin/lesson-content";
import { adminQuestionsApi, questionSummary, type AdminQuestionRow } from "@/lib/admin/lesson-questions";
import { apiFetch, ApiError } from "@/lib/api/client";
import { API_MOCK } from "@/lib/env";
import { createDevnetChain } from "@/lib/playground/chain";
import type { Exercise } from "@/lib/playground/exercise";
import { parseIdl } from "@/lib/playground/idl";
import { SaveStatus, type SaveState } from "./save-status";
import { useReorder } from "./use-reorder";

// The learner Playground (sandbox, compiler, chain) loads only when "Xem như học viên" opens.
const Playground = dynamic(() => import("@/components/academy/playground/playground-editor").then((m) => m.Playground), {
  ssr: false,
  loading: () => <p className="type-body-s p-6 text-soft">Đang mở Playground…</p>,
});

const courses = adminCoursesApi(apiFetch);
const exercisesApi = adminExercisesApi(apiFetch);
const questionsApi = adminQuestionsApi(apiFetch);
const approvalsApi = exerciseApprovalsApi(apiFetch);

const ROLE_STYLES: Record<FileRole, string> = {
  editable: "bg-success/12 text-(--success-text)",
  readonly: "bg-(--warning-bg) text-(--warning)",
  test: "bg-(--warning-bg) text-(--warning)",
  brief: "bg-surface-hover text-soft",
};

type ProgramCheck = { state: "idle" | "checking" | "found" | "missing" | "not_program" | "error"; message?: string };

/** Looks the program up on devnet only (the chain refuses any other genesis). Mock mode simulates it. */
async function checkOnDevnet(programId: string): Promise<ProgramCheck> {
  if (API_MOCK) return { state: "found", message: "Mô phỏng (mock): coi như đã deploy trên devnet." };
  try {
    const account = await createDevnetChain().getAccountInfo(programId);
    if (!account) return { state: "missing", message: "Không thấy account này trên devnet." };
    if (!account.executable) return { state: "not_program", message: "Account có trên devnet nhưng không phải chương trình (không executable)." };
    return { state: "found", message: "Tìm thấy chương trình trên devnet." };
  } catch (e) {
    return { state: "error", message: e instanceof Error ? e.message : "Không gọi được RPC devnet." };
  }
}

/** The draft as the learner Playground receives it, for "Xem như học viên" (built in the browser). */
export function previewExercise(id: string, d: ExerciseDraft): Exercise {
  const pc = publicConfig(d) as { files: Exercise["files"]; test_files: string[]; tests: { name: string }[]; hints: string[]; entry: string };
  let idl: unknown = null;
  try {
    idl = JSON.parse(d.idl);
  } catch {
    idl = null;
  }
  return {
    id: `preview-${id}`,
    title: d.title || "Bài Playground",
    description: d.description,
    course_slug: null,
    course_title: null,
    chapter: null,
    lesson: null,
    question_id: d.question_id,
    cluster: "devnet",
    program: { id: isProgramAddress(d.program_id.trim()) ? d.program_id.trim() : "11111111111111111111111111111111", name: d.program_name || "program", idl: parseIdl(idl) ?? { instructions: [], accounts: [], errors: [] } },
    files: pc.files,
    entry: pc.entry,
    test_files: pc.test_files,
    tests: pc.tests,
    hints: pc.hints,
    submission: null,
  };
}

/**
 * "Chạy test với lời giải mẫu": the learner exercise with each editable file replaced by its solution. The id
 * carries a hash of the files so a changed solution never reopens an older playground draft.
 */
export function solutionRun(id: string, d: ExerciseDraft): Exercise {
  const run = previewExercise(id, withSolution(d));
  const all = JSON.stringify(run.files);
  let h = 0;
  for (let i = 0; i < all.length; i++) h = (Math.imul(31, h) + all.charCodeAt(i)) | 0;
  return { ...run, id: `solution-${id}-${(h >>> 0).toString(36)}` };
}

/**
 * Figma 149:5901 / 149:6274 "Cấu hình Playground": the exercise of a code question. Saved with "Lưu nháp"
 * (or Ctrl+S) through /admin/tables/exercises; "Xuất bản" saves, then publishes the course, which the
 * server refuses (422 `invalid_course`, `field = lessons.<id>`) until operators approve the program and
 * the hidden tests. Hidden tests live in `official_tests` only, never in `public_config`.
 */
export function ExerciseEditor() {
  const route = exerciseRouteFromPath(usePathname());
  const search = useSearchParams();
  const router = useRouter();
  const adminHref = useAdminHref();
  const [course, setCourse] = useState<AdminCourse | null>(null);
  const [questions, setQuestions] = useState<AdminQuestionRow[]>([]);
  const [exerciseId, setExerciseId] = useState<string | null>(null);
  const [saved, setSaved] = useState<ExerciseDraft | null>(null);
  const [draft, setDraft] = useState<ExerciseDraft | null>(null);
  const [loadError, setLoadError] = useState<{ status: number; message: string } | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [notice, setNotice] = useState<{ text: string; lessonId?: string } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [selected, setSelected] = useState(0);
  const [check, setCheck] = useState<ProgramCheck>({ state: "idle" });
  // "learner": Xem như học viên (code mẫu); "solution": Chạy test với lời giải mẫu.
  const [previewOpen, setPreviewOpen] = useState<"learner" | "solution" | false>(false);
  const [codeView, setCodeView] = useState<"sample" | "solution">("sample");
  const [leaveTo, setLeaveTo] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [editingFile, setEditingFile] = useState<number | "new" | null>(null);
  const questionParam = search.get("question");
  /** Approval state of the saved exercise ("Duyệt bài code"); null while unknown or unsaved. */
  const [approval, setApproval] = useState<ApprovalStatus | null>(null);

  useEffect(() => {
    if (!route) return;
    let alive = true;
    (async () => {
      try {
        const [c, qs] = await Promise.all([courses.get(route.courseId), questionsApi.list(route.lessonId)]);
        if (!findDraftLesson(c.draft, route.lessonId)) throw new ApiError(404, "not_found", "Bài không còn trong bản nháp của khoá.");
        let d: ExerciseDraft;
        let eid: string | null = null;
        if (route.exerciseId === "new") {
          const q = qs.find((x) => x.id === questionParam && x.kind === "code");
          d = { ...emptyExercise(q?.id ?? null), title: q ? questionSummary(q).slice(0, EXERCISE_LIMITS.title) : "" };
        } else {
          const ex = await exercisesApi.get(route.exerciseId);
          if (!ex || ex.lesson_id !== route.lessonId) throw new ApiError(404, "not_found", "Không tìm thấy bài Playground.");
          d = ex.draft;
          eid = ex.id;
        }
        if (!alive) return;
        setCourse(c);
        setQuestions(qs);
        setExerciseId(eid);
        setSaved(eid ? d : null);
        setDraft(d);
        setSavedAt(eid ? c.updated_at : null);
      } catch (e) {
        if (alive) setLoadError({ status: e instanceof ApiError ? e.status : 0, message: e instanceof Error ? e.message : "Lỗi không xác định." });
      }
    })();
    return () => {
      alive = false;
    };
    // The route identifies the record; the query only matters when creating.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route?.courseId, route?.lessonId, route?.exerciseId]);

  // The queue says whether the saved program + official tests pair is approved; refreshed after each save.
  useEffect(() => {
    if (!exerciseId) return;
    let alive = true;
    approvalsApi.queue().then(
      (q) => alive && setApproval(q.exercises.find((x) => x.exercise_id === exerciseId)?.status ?? null),
      () => alive && setApproval(null),
    );
    return () => {
      alive = false;
    };
  }, [exerciseId, savedAt]);

  const dirty = Boolean(draft && (saved ? !sameExercise(saved, draft) : true));
  const problems = useMemo(() => (draft ? exerciseProblems(draft) : []), [draft]);
  const saveBlockers = problems.filter((p) => p.save);
  const errorOf = (field: string) => (touched ? problems.find((p) => p.field === field)?.message : undefined);

  const live = useRef({ draft, exerciseId, saveBlockers });
  useEffect(() => {
    live.current = { draft, exerciseId, saveBlockers };
  });

  const save = useCallback(async (): Promise<boolean> => {
    const { draft: d, exerciseId: eid, saveBlockers: blockers } = live.current;
    if (!d || !route) return false;
    setTouched(true);
    if (blockers.length) {
      setSaveState("error");
      setSaveError(blockers[0].message);
      return false;
    }
    setSaveState("saving");
    setSaveError(null);
    try {
      const row = eid ? await exercisesApi.update(eid, d) : await exercisesApi.create(route.lessonId, d);
      setSaved(d);
      setExerciseId(row.id);
      const fresh = await courses.get(route.courseId);
      setCourse(fresh);
      setSavedAt(fresh.updated_at);
      setSaveState("saved");
      if (!eid) router.replace(adminHref(exerciseEditPath(route.courseId, route.lessonId, row.id)));
      return true;
    } catch (e) {
      setSaveState("error");
      setSaveError(
        e instanceof ApiError && e.code === "id_conflict"
          ? "Câu Bài code của bài Playground không đổi được"
          : e instanceof ApiError && e.field
            ? `Máy chủ chưa nhận ô ${e.field}`
            : e instanceof Error
              ? e.message
              : "Không lưu được",
      );
      return false;
    }
  }, [route, router, adminHref]);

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

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]");
      if (!(a instanceof HTMLAnchorElement) || a.target === "_blank" || a.origin !== window.location.origin || a.pathname === window.location.pathname) return;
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

  const onPublish = async () => {
    if (!course || !route) return;
    setTouched(true);
    setNotice(null);
    setPublishing(true);
    try {
      if (!(await save())) return;
      const published = await courses.publish(course.id);
      setCourse(published);
      setToast("Đã xuất bản. Học viên thấy bản mới ngay.");
    } catch (e) {
      const bad = e instanceof ApiError ? invalidLessonId(e) : null;
      setNotice(
        bad === route.lessonId
          ? { text: "Chưa xuất bản được: câu Bài code của bài này cần Chủ nhiệm hoặc Phó chủ nhiệm duyệt program và bộ test ẩn ở Duyệt bài code (hoặc cấu hình còn thiếu).", lessonId: bad }
          : bad
            ? { text: "Một bài khác trong khoá chưa đủ điều kiện xuất bản.", lessonId: bad }
            : { text: e instanceof Error ? e.message : "Xuất bản không thành công." },
      );
    } finally {
      setPublishing(false);
    }
  };

  const remove = async () => {
    if (!route || !exerciseId) return;
    setConfirmDelete(false);
    try {
      await exercisesApi.remove(exerciseId);
      setSaved(draft);
      router.push(adminHref(lessonEditPath(route.courseId, route.lessonId)));
    } catch (e) {
      setNotice({
        text: e instanceof ApiError && e.code === "record_in_use" ? "Bài Playground đã xuất bản hoặc đã có bài nộp nên không xoá được." : e instanceof Error ? e.message : "Không xoá được.",
      });
    }
  };

  if (!route || loadError) {
    return (
      <div role="alert" className="flex flex-col items-center gap-3 rounded-lg border border-line-subtle bg-raised px-6 py-14 text-center">
        <AlertCircleIcon size={24} className="text-danger" />
        <p className="type-body-l font-semibold text-fg">{!route || loadError?.status === 404 ? "Không tìm thấy bài Playground" : "Không tải được bài Playground"}</p>
        {loadError && <p className="type-body-s max-w-[520px] text-soft">{loadError.message}</p>}
        {route && (
          <Link href={lessonEditPath(route.courseId, route.lessonId)} className="type-label-s text-link underline">
            Về bài học
          </Link>
        )}
      </div>
    );
  }

  if (!course || !draft) {
    return (
      <div aria-busy="true" aria-label="Đang tải" className="flex flex-col gap-4">
        <div className="h-10 w-2/3 animate-pulse rounded-md bg-raised" />
        <div className="h-[320px] animate-pulse rounded-lg bg-raised" />
      </div>
    );
  }

  const lesson = findDraftLesson(course.draft, route.lessonId);
  const number = lessonNumbers(course.draft.chapters).get(route.lessonId) ?? "";
  const lessonPath = lessonEditPath(route.courseId, route.lessonId);
  const question = draft.question_id ? questions.find((q) => q.id === draft.question_id) : undefined;
  const questionNumber = question ? questions.indexOf(question) + 1 : null;
  // Code questions of this lesson; the backend rejects a question another exercise already grades only at publish.
  const freeCodeQuestions = questions.filter((q) => q.kind === "code");
  const set = (patch: Partial<ExerciseDraft>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  const state: SaveState = saveState === "saving" || saveState === "error" ? saveState : dirty ? "dirty" : "saved";
  const file = draft.files[selected] ?? draft.files[0];
  const showSolution = codeView === "solution" && file?.role === "editable";
  const solution = solutionFiles(draft);
  const solutionErrors = problems.filter((p) => p.field === "solution");
  const publishBlockers = problems;

  const actions = (
    <>
      <Button variant="secondary" size="s" onClick={() => void save()} disabled={!dirty || state === "saving"}>
        {state === "saving" ? "Đang lưu" : "Lưu nháp"}
      </Button>
      <Button size="s" onClick={() => void onPublish()} disabled={publishing} icon={<UploadIcon size={16} />}>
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
        <Link href={`/admin/courses/${encodeURIComponent(course.id)}`} className="max-w-[200px] truncate hover:text-fg">
          {course.draft.title}
        </Link>
        <ChevronRightIcon size={14} />
        <Link href={lessonPath} className="hover:text-fg">
          Bài {number}
        </Link>
        <ChevronRightIcon size={14} />
        <span className="text-soft">{questionNumber ? `Câu ${questionNumber} · Bài code` : "Bài Playground"}</span>
      </nav>
      <Link href={lessonPath} className="type-micro text-soft hover:text-fg lg:hidden">
        ← Bài {number} {lesson?.lesson.title}
      </Link>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between lg:gap-6">
        <h1 className="type-h2 min-w-0 flex-1 break-words text-fg lg:min-w-[360px]">Playground · {draft.title || "Chưa có tên"}</h1>
        <div className="flex min-w-0 flex-wrap items-center gap-3 lg:max-w-[60%] lg:justify-end">
          <SaveStatus state={state} savedAt={savedAt} error={saveError} pending={course.pending_changes} onRetry={() => void save()} />
          <div className="flex items-center gap-3 max-lg:hidden">
            <Button variant="ghost" size="s" onClick={() => setPreviewOpen("learner")}>
              Xem như học viên
            </Button>
            {actions}
          </div>
        </div>
      </div>

      <p className="type-micro flex flex-wrap items-center gap-2 text-dim">
        <span className="rounded-sm bg-(--blue-muted) px-2 py-1 text-(--role-member)">Devnet</span>
        {approval === "approved" ? (
          <span className="rounded-sm bg-success/12 px-2 py-1 text-(--success-text)">Đã duyệt</span>
        ) : (
          <span className="rounded-sm bg-(--warning-bg) px-2 py-1 text-(--warning)">Cần duyệt</span>
        )}
        {questionNumber ? `Gắn với câu ${questionNumber} của bài ${number}` : "Chưa gắn với câu Bài code"}
      </p>

      {/* Figma 164:7393: the banner leads to "Duyệt bài code". */}
      <div
        role="note"
        className={`type-body-s flex flex-col gap-3 rounded-md border px-4 py-3 md:flex-row md:items-center ${
          approval === "approved" ? "border-success/40 bg-success/10 text-(--success-text)" : "border-(--warning)/60 bg-(--warning-bg) text-(--warning)"
        }`}
      >
        <div className="flex flex-1 items-start gap-3">
          {approval === "approved" ? <CheckCircleIcon size={18} className="mt-[2px] shrink-0" /> : <AlertCircleIcon size={18} className="mt-[2px] shrink-0" />}
          <p>
            <span className="type-micro block">{approval === "approved" ? "Đã duyệt" : approval === "incomplete" ? "Cần duyệt · chưa đủ" : "Cần duyệt · đang chờ"}</span>
            {approval === "approved"
              ? "Cặp program + bộ test chính thức đang lưu đã được duyệt; khoá xuất bản được câu code này. Sửa program hay bộ test ẩn là phải duyệt lại."
              : "Chủ nhiệm hoặc Phó chủ nhiệm phải duyệt cặp program + bộ test chính thức trước khi xuất bản câu code. Chưa duyệt: Xuất bản báo lỗi 422 và trỏ tới bài này."}
          </p>
        </div>
        {exerciseId ? (
          <Link href={approvalsPath(exerciseId)} className="type-micro shrink-0 self-start rounded-sm border border-line bg-graphite px-4 py-2 text-fg hover:border-accent md:self-center">
            Mở Duyệt bài code
          </Link>
        ) : (
          <span className="type-micro shrink-0 text-soft">Lưu nháp để gửi duyệt</span>
        )}
      </div>

      {notice && (
        <div role="alert" className="type-body-s flex items-start gap-3 rounded-md border border-danger/50 bg-danger/10 px-4 py-3 text-danger">
          <AlertCircleIcon className="mt-[2px] shrink-0" />
          <div className="min-w-0 flex-1">
            <p>{notice.text}</p>
            {notice.lessonId && (
              <Link href={lessonEditPath(route.courseId, notice.lessonId)} className="mt-1 inline-block text-link underline">
                Mở bài
              </Link>
            )}
          </div>
          <button type="button" onClick={() => setNotice(null)} aria-label="Đóng thông báo" className="flex rounded-sm">
            <CloseIcon size={16} />
          </button>
        </div>
      )}

      <p className="type-body-s rounded-md border border-line-subtle bg-raised px-4 py-3 text-soft lg:hidden">Sửa code mẫu tốt nhất trên máy tính. Trên điện thoại vẫn sửa được cấu hình.</p>

      <div className="grid grid-cols-1 gap-6 pb-24 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)] lg:items-start lg:pb-0">
        <div className="flex min-w-0 flex-col gap-5">
          <Card title="Bài Playground">
            <Field label="Tên bài" value={draft.title} onChange={(e) => set({ title: e.target.value })} error={errorOf("title")} maxLength={EXERCISE_LIMITS.title} />
            {saved?.question_id ? (
              <p className="type-body-s text-soft">
                Câu Bài code: {question ? `Câu ${questionNumber} · ${questionSummary(question)}` : "câu của bài khác hoặc đã xoá"}
                <span className="type-micro block text-dim">Không đổi được sau khi lưu.</span>
              </p>
            ) : (
              <SelectField
                label="Gắn với câu Bài code"
                value={draft.question_id ?? ""}
                onChange={(e) => set({ question_id: e.target.value || null })}
                placeholder="Chưa gắn"
                options={freeCodeQuestions.map((q) => ({ value: q.id, label: `Câu ${questions.indexOf(q) + 1} · ${questionSummary(q)}` }))}
              />
            )}
            <TextArea label="Đề bài (mô tả hiện cho học viên)" value={draft.description} onChange={(description) => set({ description })} rows={5} error={errorOf("description")} />
          </Card>

          <Card title="Chương trình trên devnet">
            <div className="flex items-end gap-2">
              <Field
                label="Program Id (devnet)"
                value={draft.program_id}
                onChange={(e) => {
                  set({ program_id: e.target.value.trim() });
                  setCheck({ state: "idle" });
                }}
                error={errorOf("program_id") ?? (draft.program_id && !isProgramAddress(draft.program_id) ? "Không phải địa chỉ Solana hợp lệ." : undefined)}
                spellCheck={false}
                className="flex-1"
              />
              <Button
                variant="secondary"
                size="s"
                className="mb-[2px] h-[46px]"
                disabled={!isProgramAddress(draft.program_id) || check.state === "checking"}
                onClick={async () => {
                  setCheck({ state: "checking" });
                  setCheck(await checkOnDevnet(draft.program_id));
                }}
              >
                {check.state === "checking" ? "Đang kiểm tra" : "Kiểm tra"}
              </Button>
            </div>
            {check.state !== "idle" && check.state !== "checking" && (
              <p role="status" className={`type-body-s flex items-center gap-2 ${check.state === "found" ? "text-(--success-text)" : "text-danger"}`}>
                {check.state === "found" ? <CheckCircleIcon size={16} /> : <AlertCircleIcon size={16} />}
                {check.message}
              </p>
            )}
            <Field label="Tên chương trình" value={draft.program_name} onChange={(e) => set({ program_name: e.target.value })} error={errorOf("program_name")} maxLength={EXERCISE_LIMITS.programName} />
            <TextArea label="IDL rút gọn (JSON)" value={draft.idl} onChange={(idl) => set({ idl })} rows={8} code error={errorOf("idl") ?? (problems.find((p) => p.field === "idl" && p.save)?.message)} />
            <p className="type-body-s flex items-start gap-2 text-soft">
              <span className="type-micro rounded-sm bg-(--blue-muted) px-2 py-0.5 text-(--role-member)">Devnet</span>
              Rust không build trên web: file .rs chỉ đọc, chương trình đã deploy sẵn. Chỉ kiểm tra trên devnet, không bao giờ mainnet.
            </p>
          </Card>

          <FilesCard draft={draft} set={set} selected={selected} onSelect={setSelected} onEdit={setEditingFile} errorOf={errorOf} />

          <ListCard
            title="Gợi ý cho học viên"
            addLabel="Thêm gợi ý"
            items={draft.hints}
            max={EXERCISE_LIMITS.hints}
            placeholder="Gợi ý"
            group="hint"
            onChange={(hints) => set({ hints })}
            errorOf={(i) => errorOf(`hints.${i}`)}
          />
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          {file && (
            <section aria-label="Trình sửa file mẫu" className="overflow-hidden rounded-lg border border-line-subtle bg-[var(--code-bg)]">
              <div role="group" aria-label="File đang mở" className="flex flex-wrap items-center gap-1 border-b border-line-subtle px-2 py-1.5">
                {draft.files.map((f, i) => (
                  <button
                    key={`${f.path}-${i}`}
                    type="button"
                    aria-current={i === selected ? "true" : undefined}
                    onClick={() => setSelected(i)}
                    className={`type-micro flex items-center gap-1.5 rounded-sm px-2.5 py-2 ${i === selected ? "bg-surface-selected text-fg" : "text-soft hover:text-fg"}`}
                  >
                    {f.role !== "editable" && <LockIcon size={12} />}
                    {f.path || "chưa đặt tên"}
                  </button>
                ))}
              </div>
              {file.role === "editable" && (
                <div role="group" aria-label="Nội dung file" className="flex items-center gap-1 border-b border-line-subtle px-2 py-1.5">
                  {(
                    [
                      ["sample", "Code mẫu"],
                      ["solution", "Lời giải"],
                    ] as const
                  ).map(([v, label]) => (
                    <button
                      key={v}
                      type="button"
                      aria-pressed={showSolution === (v === "solution")}
                      onClick={() => setCodeView(v)}
                      className={`type-micro whitespace-nowrap rounded-sm px-2.5 py-1.5 ${showSolution === (v === "solution") ? "bg-surface-selected text-fg" : "text-soft hover:text-fg"}`}
                    >
                      {label}
                    </button>
                  ))}
                  <span className="type-micro ml-auto min-w-0 truncate px-2 text-dim">{showSolution ? "Chỉ admin thấy, học viên không nhận" : "Học viên nhận file này"}</span>
                </div>
              )}
              <CodeEditor
                path={`${selected}:${showSolution ? "solution" : "sample"}:${file.path}`}
                value={showSolution ? (draft.solution[file.path] ?? "") : file.content}
                language={file.language}
                onChange={(_, content) =>
                  showSolution
                    ? set({ solution: { ...draft.solution, [file.path]: content } })
                    : set({ files: draft.files.map((f, i) => (i === selected ? { ...f, content } : f)) })
                }
                className="h-[360px]"
              />
              <p className="type-micro border-t border-line-subtle px-3 py-2 text-dim">
                {showSolution ? "Lời giải mẫu" : FILE_ROLE_LABELS[file.role]} · {file.language} ·{" "}
                {new TextEncoder().encode(showSolution ? (draft.solution[file.path] ?? "") : file.content).length.toLocaleString("vi-VN")} / 32 768 byte
                {!showSolution && errorOf(`files.${selected}.content`) ? ` · ${errorOf(`files.${selected}.content`)}` : ""}
              </p>
            </section>
          )}

          <Card title="Lời giải mẫu">
            <p className="type-body-s text-soft">
              Viết lời giải ở tab Lời giải của từng file sửa được. Lưu cùng bản nháp (solution_files), chỉ admin thấy: không vào cấu hình học viên, không vào bản xuất bản.
            </p>
            <p className="type-body-s text-fg">
              {solution ? `${Object.keys(solution).length} file có lời giải: ${Object.keys(solution).join(", ")}` : "Chưa có lời giải."}
            </p>
            {solutionErrors.map((p) => (
              <p key={p.message} className="type-body-s text-danger">
                {p.message}
              </p>
            ))}
            <Button variant="secondary" size="s" className="self-start" disabled={!solution} onClick={() => setPreviewOpen("solution")}>
              Chạy test với lời giải mẫu
            </Button>
            <p className="type-body-s text-dim">Chạy trong sandbox Playground trên devnet bằng ví playground của bạn; không nộp bài, không ghi gì lên máy chủ.</p>
          </Card>

          <TestsCard draft={draft} set={set} errorOf={errorOf} />

          <Card title="Kiểm tra trước khi xuất bản">
            {publishBlockers.length === 0 ? (
              <p className="type-body-s flex items-center gap-2 text-(--success-text)">
                <CheckCircleIcon size={16} /> {approval === "approved" ? "Cấu hình đủ và đã được duyệt." : "Cấu hình đủ. Còn chờ Chủ nhiệm hoặc Phó chủ nhiệm duyệt program và bộ test ẩn."}
              </p>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {publishBlockers.map((p) => (
                  <li key={`${p.field}-${p.message}`} className="type-body-s flex items-start gap-2 text-soft">
                    <AlertCircleIcon size={14} className="mt-[3px] shrink-0 text-(--warning)" />
                    {p.message}
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {exerciseId && (
            <Button variant="danger" size="s" icon={<TrashIcon size={16} />} onClick={() => setConfirmDelete(true)} className="self-start">
              Xoá bài Playground
            </Button>
          )}
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 flex items-center justify-end gap-3 border-t border-line-subtle bg-bg/95 px-4 py-3 backdrop-blur lg:hidden">{actions}</div>

      <FileSheet
        open={editingFile !== null}
        file={typeof editingFile === "number" ? draft.files[editingFile] : null}
        taken={draft.files.filter((_, i) => i !== editingFile).map((f) => f.path)}
        onClose={() => setEditingFile(null)}
        onSave={(f) => {
          if (editingFile === "new") {
            set({ files: [...draft.files, f] });
            setSelected(draft.files.length);
          } else if (typeof editingFile === "number") {
            const old = draft.files[editingFile];
            const { [old.path]: moved, ...rest } = draft.solution;
            set({
              files: draft.files.map((x, i) => (i === editingFile ? f : x)),
              entry: draft.entry === old.path ? f.path : draft.entry,
              solution: moved !== undefined && f.role === "editable" ? { ...rest, [f.path]: moved } : rest,
            });
          }
          setEditingFile(null);
        }}
      />

      <Sheet open={previewOpen !== false} onClose={() => setPreviewOpen(false)} label={previewOpen === "solution" ? "Chạy test với lời giải mẫu" : "Xem như học viên"} variant="wide">
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between gap-3 border-b border-line-subtle px-5 py-4">
            <p className="type-micro text-(--warning)">
              {previewOpen === "solution" ? "Chạy test với lời giải mẫu · chỉ admin, không nộp bài được" : "Xem như học viên · bản nháp, không nộp bài được"}
            </p>
            <button type="button" onClick={() => setPreviewOpen(false)} aria-label="Đóng xem trước" className="flex rounded-sm text-soft hover:text-fg" autoFocus>
              <CloseIcon size={20} />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto">
            {previewOpen === "learner" && <Playground exercise={previewExercise(exerciseId ?? "new", draft)} preview />}
            {previewOpen === "solution" && <Playground exercise={solutionRun(exerciseId ?? "new", draft)} preview autoTest />}
          </div>
        </div>
      </Sheet>

      <Sheet open={leaveTo !== null} onClose={() => setLeaveTo(null)} label="Rời trang khi chưa lưu" variant="confirm">
        <div className="flex flex-col gap-3 p-6">
          <h2 className="type-h3 text-fg">Rời trang khi chưa lưu?</h2>
          <p className="type-body-s text-soft">Cấu hình Playground có thay đổi chưa lưu nháp. Rời trang bây giờ sẽ mất các thay đổi này.</p>
          <div className="mt-3 flex flex-wrap justify-end gap-3">
            <Button variant="secondary" onClick={() => setLeaveTo(null)} autoFocus>
              Ở lại trang
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                const to = leaveTo;
                setLeaveTo(null);
                setSaved(draft);
                if (to) router.push(to);
              }}
            >
              Rời trang, bỏ thay đổi
            </Button>
          </div>
        </div>
      </Sheet>

      <Sheet open={confirmDelete} onClose={() => setConfirmDelete(false)} label="Xoá bài Playground" variant="confirm">
        <div className="flex flex-col gap-3 p-6">
          <h2 className="type-h3 text-fg">Xoá bài Playground?</h2>
          <p className="type-body-s text-soft">Cấu hình, file mẫu và bộ test ẩn bị xoá. Câu Bài code vẫn còn nhưng không xuất bản được tới khi có bài Playground mới. Bài đã xuất bản hoặc đã có bài nộp thì không xoá được.</p>
          <div className="mt-3 flex justify-end gap-3">
            <Button variant="ghost" onClick={() => setConfirmDelete(false)} autoFocus>
              Huỷ
            </Button>
            <Button variant="danger" onClick={() => void remove()}>
              Xoá
            </Button>
          </div>
        </div>
      </Sheet>

      <Toast message={toast} onDone={() => setToast(null)} />
    </>
  );
}

function Card({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-lg border border-line-subtle bg-raised p-4 md:p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="type-body-m font-semibold text-fg">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function TextArea({ label, value, onChange, rows, code = false, error }: { label: string; value: string; onChange: (v: string) => void; rows: number; code?: boolean; error?: string }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="type-label-s text-soft">
        {label}
      </label>
      <textarea
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={rows}
        spellCheck={!code}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className={`${code ? "type-code bg-[var(--code-bg)]" : "type-body-m bg-surface"} w-full resize-y rounded-md border px-[14px] py-3 text-fg outline-none focus-visible:border-accent focus-visible:shadow-[0_0_0_2px_#02040b,0_0_0_4px_var(--yellow)] ${error ? "border-danger" : "border-line"}`}
      />
      {error && (
        <p id={`${id}-error`} className="type-body-s text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

function FilesCard({
  draft,
  set,
  selected,
  onSelect,
  onEdit,
  errorOf,
}: {
  draft: ExerciseDraft;
  set: (p: Partial<ExerciseDraft>) => void;
  selected: number;
  onSelect: (i: number) => void;
  onEdit: (i: number | "new") => void;
  errorOf: (f: string) => string | undefined;
}) {
  const reorder = useReorder("sample-file", (from, to) => {
    set({ files: moveItem(draft.files, from, to) });
    if (selected === from) onSelect(to);
  });
  const editable = draft.files.filter((f) => f.role === "editable" && f.path.trim());
  return (
    <Card
      title="File mẫu"
      action={
        <Button variant="ghost" size="s" icon={<PlusIcon size={16} />} onClick={() => onEdit("new")} disabled={draft.files.length >= EXERCISE_LIMITS.files}>
          Thêm file
        </Button>
      }
    >
      <ol className="flex flex-col gap-2">
        {draft.files.map((f, i) => {
          const over = reorder.over?.index === i ? reorder.over : null;
          const err = errorOf(`files.${i}.path`) ?? errorOf(`files.${i}.role`);
          return (
            <li key={`${f.path}-${i}`} {...reorder.dropProps(i)} className={`relative ${reorder.dragging === i ? "opacity-60" : ""}`}>
              {over && <span aria-hidden="true" className={`absolute inset-x-2 h-[2px] bg-accent ${over.after ? "-bottom-[5px]" : "-top-[5px]"}`} />}
              <div className={`flex items-center gap-2 rounded-md border px-2 py-2 ${i === selected ? "border-[var(--blue-hover)] bg-[var(--blue-muted)]" : err ? "border-danger" : "border-line-subtle bg-surface"}`}>
                <button
                  type="button"
                  {...reorder.gripProps(i, draft.files.length)}
                  aria-label={`Đổi thứ tự file ${f.path || i + 1}: kéo, hoặc dùng phím mũi tên lên và xuống`}
                  className="flex cursor-grab touch-none rounded-sm text-dim hover:text-fg"
                >
                  <GripIcon size={14} />
                </button>
                <button type="button" onClick={() => onSelect(i)} className="flex min-w-0 flex-1 items-center gap-2 rounded-sm text-left">
                  {f.role === "editable" || f.role === "brief" ? <FileTextIcon size={14} className="shrink-0 text-soft" /> : <LockIcon size={14} className="shrink-0 text-(--warning)" />}
                  <span className="type-code min-w-0 flex-1 truncate text-fg">{f.path || "chưa đặt tên"}</span>
                </button>
                <span className={`type-micro shrink-0 rounded-sm px-2 py-0.5 ${ROLE_STYLES[f.role]}`}>{FILE_ROLE_LABELS[f.role]}</span>
                <RowMenu
                  label={`Thao tác cho file ${f.path || i + 1}`}
                  items={[
                    { label: "Đổi tên, vai trò", icon: <PencilIcon size={16} />, onSelect: () => onEdit(i) },
                    {
                      label: "Xoá file",
                      icon: <TrashIcon size={16} />,
                      danger: true,
                      onSelect: () => {
                        const solution = { ...draft.solution };
                        delete solution[f.path];
                        set({ files: draft.files.filter((_, j) => j !== i), entry: draft.entry === f.path ? "" : draft.entry, solution });
                        onSelect(0);
                      },
                    },
                  ]}
                />
              </div>
              {err && <p className="type-body-s mt-1 text-danger">{err}</p>}
            </li>
          );
        })}
      </ol>
      {errorOf("files") && <p className="type-body-s text-danger">{errorOf("files")}</p>}
      <SelectField
        label="File mở đầu tiên (entry)"
        value={draft.entry}
        onChange={(e) => set({ entry: e.target.value })}
        placeholder="Chọn file sửa được"
        options={editable.map((f) => ({ value: f.path, label: f.path }))}
        error={errorOf("entry")}
      />
      <p aria-live="polite" className="sr-only">
        {reorder.announcement}
      </p>
    </Card>
  );
}

function FileSheet({ open, file, taken, onClose, onSave }: { open: boolean; file: SampleFile | null; taken: string[]; onClose: () => void; onSave: (f: SampleFile) => void }) {
  return (
    <Sheet open={open} onClose={onClose} label={file ? "Sửa file mẫu" : "Thêm file mẫu"} variant="responsive" fit>
      <FileForm file={file} taken={taken} onCancel={onClose} onSave={onSave} />
    </Sheet>
  );
}

function FileForm({ file, taken, onCancel, onSave }: { file: SampleFile | null; taken: string[]; onCancel: () => void; onSave: (f: SampleFile) => void }) {
  const [path, setPath] = useState(file?.path ?? "");
  const [role, setRole] = useState<FileRole>(file?.role ?? "editable");
  const [language, setLanguage] = useState<FileLanguage>(file?.language ?? "typescript");
  const [touched, setTouched] = useState(false);
  const p = path.trim();
  const error = !p ? "Nhập đường dẫn file." : taken.includes(p) ? "Trùng đường dẫn với file khác." : null;
  return (
    <form
      className="flex flex-col gap-5 p-6"
      onSubmit={(e) => {
        e.preventDefault();
        setTouched(true);
        if (!error) onSave({ path: p, role, language, content: file?.content ?? "" });
      }}
    >
      <h2 className="type-h3 text-fg">{file ? "Sửa file mẫu" : "Thêm file mẫu"}</h2>
      <Field
        label="Đường dẫn"
        value={path}
        onChange={(e) => {
          setPath(e.target.value);
          setLanguage(languageOfPath(e.target.value));
        }}
        placeholder="client/increment.ts"
        error={touched ? (error ?? undefined) : undefined}
        spellCheck={false}
        data-autofocus
      />
      <SelectField label="Vai trò" value={role} onChange={(e) => setRole(e.target.value as FileRole)} options={(Object.keys(FILE_ROLE_LABELS) as FileRole[]).map((r) => ({ value: r, label: FILE_ROLE_LABELS[r] }))} />
      <SelectField label="Ngôn ngữ" value={language} onChange={(e) => setLanguage(e.target.value as FileLanguage)} options={FILE_LANGUAGES.map((l) => ({ value: l, label: l }))} />
      <p className="type-body-s text-dim">File .rs và .toml luôn khoá. File test được tải khi học viên bấm Test; đề bài là README chỉ đọc.</p>
      <div className="flex justify-end gap-3">
        <Button variant="ghost" onClick={onCancel}>
          Huỷ
        </Button>
        <Button type="submit">{file ? "Lưu" : "Thêm file"}</Button>
      </div>
    </form>
  );
}

function TestsCard({ draft, set, errorOf }: { draft: ExerciseDraft; set: (p: Partial<ExerciseDraft>) => void; errorOf: (f: string) => string | undefined }) {
  return (
    <Card title="Test chấm bài" action={<span className="type-micro rounded-sm bg-surface-hover px-2 py-1 text-soft">Đủ test mới nộp được</span>}>
      <ListCard
        title="Công khai · học viên thấy tên, chạy trên trình duyệt"
        addLabel="Thêm test công khai"
        items={draft.tests}
        max={EXERCISE_LIMITS.tests}
        placeholder="Tên test"
        group="public-test"
        onChange={(tests) => set({ tests })}
        errorOf={(i) => errorOf(`tests.${i}`)}
        bare
      />
      {errorOf("tests") && <p className="type-body-s text-danger">{errorOf("tests")}</p>}
      <div className="flex flex-col gap-3 rounded-md border border-(--warning)/50 bg-(--warning-bg) p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="type-micro flex items-center gap-1.5 text-(--warning)">
            <LockIcon size={12} /> Test ẩn · chỉ Admin thấy · server chạy khi nộp
          </p>
          <Button variant="ghost" size="s" icon={<PlusIcon size={16} />} onClick={() => set({ hidden: [...draft.hidden, { name: "", data: "" }] })} disabled={draft.hidden.length >= 200}>
            Thêm test ẩn
          </Button>
        </div>
        {draft.hidden.length === 0 && <p className="type-body-s text-soft">Chưa có test ẩn. Số test ẩn phải bằng số test công khai.</p>}
        {draft.hidden.map((t, i) => (
          <div key={i} className="flex flex-col gap-2 rounded-md border border-line-subtle bg-bg/60 p-3">
            <div className="flex items-end gap-2">
              <Field
                label={`Test ẩn ${i + 1}`}
                value={t.name}
                onChange={(e) => set({ hidden: draft.hidden.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })}
                className="flex-1"
              />
              <button
                type="button"
                onClick={() => set({ hidden: draft.hidden.filter((_, j) => j !== i) })}
                aria-label={`Xoá test ẩn ${i + 1}`}
                className="mb-3 flex rounded-sm text-dim hover:text-danger"
              >
                <TrashIcon size={16} />
              </button>
            </div>
            <TextArea
              label="Dữ liệu cho máy chấm (object JSON, tuỳ chọn)"
              value={t.data}
              onChange={(data) => set({ hidden: draft.hidden.map((x, j) => (j === i ? { ...x, data } : x)) })}
              rows={2}
              code
              error={errorOf(`hidden.${i}`)}
            />
          </div>
        ))}
        {errorOf("hidden") && <p className="type-body-s text-danger">{errorOf("hidden")}</p>}
      </div>
    </Card>
  );
}

/** A reorderable list of short texts (hints, public test names). */
function ListCard({
  title,
  addLabel,
  items,
  max,
  placeholder,
  group,
  onChange,
  errorOf,
  bare = false,
}: {
  title: string;
  addLabel: string;
  items: string[];
  max: number;
  placeholder: string;
  group: string;
  onChange: (items: string[]) => void;
  errorOf: (i: number) => string | undefined;
  bare?: boolean;
}) {
  const reorder = useReorder(group, (from, to) => onChange(moveItem(items, from, to)));
  const body = (
    <>
      <ol className="flex flex-col gap-2">
        {items.map((item, i) => {
          const over = reorder.over?.index === i ? reorder.over : null;
          const err = errorOf(i);
          return (
            <li key={i} {...reorder.dropProps(i)} className={`relative ${reorder.dragging === i ? "opacity-60" : ""}`}>
              {over && <span aria-hidden="true" className={`absolute inset-x-2 h-[2px] bg-accent ${over.after ? "-bottom-[5px]" : "-top-[5px]"}`} />}
              <div className={`flex items-center gap-2 rounded-md border bg-surface px-2 py-1 ${err ? "border-danger" : "border-line-subtle"}`}>
                <button
                  type="button"
                  {...reorder.gripProps(i, items.length)}
                  aria-label={`Đổi thứ tự ${placeholder.toLowerCase()} ${i + 1}: kéo, hoặc dùng phím mũi tên lên và xuống`}
                  className="flex cursor-grab touch-none rounded-sm text-dim hover:text-fg"
                >
                  <GripIcon size={14} />
                </button>
                <span aria-hidden="true" className="type-micro w-5 text-dim">
                  {i + 1}
                </span>
                <input
                  value={item}
                  onChange={(e) => onChange(items.map((x, j) => (j === i ? e.target.value : x)))}
                  aria-label={`${placeholder} ${i + 1}`}
                  aria-invalid={err ? true : undefined}
                  className="type-body-s min-w-0 flex-1 rounded-sm bg-transparent px-1 py-2 text-fg outline-none focus-visible:shadow-[0_0_0_2px_var(--yellow)]"
                />
                <button type="button" onClick={() => onChange(items.filter((_, j) => j !== i))} aria-label={`Xoá ${placeholder.toLowerCase()} ${i + 1}`} className="flex rounded-sm text-dim hover:text-danger">
                  <TrashIcon size={14} />
                </button>
              </div>
              {err && <p className="type-body-s mt-1 text-danger">{err}</p>}
            </li>
          );
        })}
      </ol>
      <button
        type="button"
        onClick={() => onChange([...items, ""])}
        disabled={items.length >= max}
        className="type-body-s flex items-center gap-2 rounded-md border border-dashed border-line px-3 py-2.5 text-soft hover:border-accent hover:text-accent disabled:opacity-50"
      >
        <PlusIcon size={14} /> {addLabel}
      </button>
      <p aria-live="polite" className="sr-only">
        {reorder.announcement}
      </p>
    </>
  );
  if (bare) {
    return (
      <div className="flex flex-col gap-2">
        <p className="type-micro text-dim">{title}</p>
        {body}
      </div>
    );
  }
  return <Card title={title}>{body}</Card>;
}
