"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { FilterChip } from "@/components/ui/chip";
import { AdminLink as Link } from "@/components/admin/admin-link";
import { Button, buttonClass } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { AlertCircleIcon, CopyIcon, GripIcon, InfoIcon, LockIcon, PlusIcon, SearchIcon, TrashIcon } from "@/components/ui/icons";
import { SelectField } from "@/components/ui/select-field";
import { Sheet } from "@/components/ui/sheet";
import { Toggle } from "@/components/ui/toggle";
import type { LessonKind } from "@/lib/academy/catalog";
import { moveItem } from "@/lib/admin/courses";
import {
  QUESTION_KINDS,
  QUESTION_KIND_LABELS,
  QUESTION_LIMITS,
  adminQuestionsApi,
  emptyQuestion,
  nextOptionId,
  questionDraft,
  questionProblems,
  questionSummary,
  reorderPatches,
  sameQuestion,
  withKind,
  type AdminExerciseRow,
  type AdminQuestionRow,
  type QuestionDraft,
  type QuestionKind,
} from "@/lib/admin/lesson-questions";
import { exerciseEditPath } from "@/lib/admin/exercise-config";
import { apiFetch, ApiError } from "@/lib/api/client";
import { useReorder } from "./use-reorder";

const api = adminQuestionsApi(apiFetch);

export type CourseLessonRef = { id: string; number: string; title: string; kind: LessonKind };

/** A failed question write in words; 409/422 codes from BE-ACADEMY-AUTHORING §7b. */
export function questionWriteError(e: unknown): { message: string; field?: string } {
  if (e instanceof ApiError) {
    if (e.code === "record_in_use") return { message: "Câu đã nằm trong bản xuất bản hoặc đã có bài nộp nên không xoá được. Sửa nội dung hoặc ẩn bài." };
    if (e.code === "content_retained") return { message: "Bài này đã bị gỡ khỏi bản nháp; câu hỏi chỉ còn để đọc." };
    if (e.code === "id_conflict") return { message: "Câu hỏi không chuyển sang bài khác được." };
    if (e.code === "invalid_field" && e.field) return { message: "Máy chủ chưa nhận ô này. Kiểm tra lại rồi lưu.", field: e.field };
    if (e.code === "unknown_field") return { message: "Máy chủ không nhận một trường của câu hỏi. Báo nhóm Frontend." };
  }
  return { message: e instanceof Error ? e.message : "Không lưu được câu hỏi." };
}

type Selected = string | "new" | null;

/**
 * Figma 147:5414 / 147:5759 "Câu hỏi trong bài" (and the question list of 148:5679): the questions of
 * one lesson in order (drag ⋮⋮ or ↑↓ on the grip, saved as `sort_order`), an editor for the selected
 * question (Một đáp án / Điền / Bài code), and "Sao chép câu từ bài khác". Each question saves on its own
 * ("Lưu câu"); every write calls `onWrote` so the course `updated_at` and `pending_changes` are reloaded.
 */
export function QuestionsPanel({
  courseId,
  lessonId,
  lessonKind,
  lessons,
  rows,
  onRows,
  onWrote,
  onDirty,
}: {
  courseId: string;
  lessonId: string;
  lessonKind: LessonKind;
  /** Every lesson of the course, for copying (this one is left out). */
  lessons: CourseLessonRef[];
  rows: AdminQuestionRow[];
  onRows: (rows: AdminQuestionRow[]) => void;
  onWrote: () => Promise<void>;
  /** A description of the unsaved question edit, or null; used by the leave-page guard. */
  onDirty: (change: string | null) => void;
}) {
  const [selected, setSelected] = useState<Selected>(rows[0]?.id ?? null);
  const [draft, setDraft] = useState<QuestionDraft | null>(rows[0] ? questionDraft(rows[0]) : null);
  const [exerciseId, setExerciseId] = useState<string>("");
  const [exercises, setExercises] = useState<AdminExerciseRow[] | null>(null);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ message: string; field?: string } | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [copyOpen, setCopyOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const isTest = lessonKind === "test";
  const otherLessons = useMemo(() => lessons.filter((l) => l.id !== lessonId), [lessons, lessonId]);

  const row = typeof selected === "string" && selected !== "new" ? rows.find((r) => r.id === selected) : undefined;
  const linked = row ? exercises?.find((x) => x.question_id === row.id) : undefined;
  const dirty = Boolean(
    draft && (selected === "new" ? draft.prompt.trim() !== "" : row ? !sameQuestion(draft, row) || (draft.kind === "code" && !linked && exerciseId !== "") : false),
  );
  const number = selected === "new" ? rows.length + 1 : row ? rows.indexOf(row) + 1 : 0;

  useEffect(() => {
    onDirty(dirty ? `Sửa câu ${number}` : null);
  }, [dirty, number, onDirty]);

  // Exercises of this lesson, loaded when a code question is on screen.
  const needExercises = draft?.kind === "code" || rows.some((r) => r.kind === "code");
  useEffect(() => {
    if (!needExercises || exercises !== null) return;
    let alive = true;
    api.exercises(lessonId).then(
      (list) => alive && setExercises(list),
      () => alive && setExercises([]),
    );
    return () => {
      alive = false;
    };
  }, [needExercises, exercises, lessonId]);

  const select = (next: Selected) => {
    if (dirty && next !== selected) {
      setBlocked(true);
      return;
    }
    setBlocked(false);
    setTouched(false);
    setError(null);
    setSelected(next);
    const r = typeof next === "string" && next !== "new" ? rows.find((x) => x.id === next) : undefined;
    setDraft(next === "new" ? emptyQuestion("choice") : r ? questionDraft(r) : null);
    setExerciseId(r ? (exercises?.find((x) => x.question_id === r.id)?.id ?? "") : "");
  };

  const reorder = useReorder("question", (from, to) => {
    const next = moveItem(rows, from, to);
    onRows(next);
    void (async () => {
      try {
        const saved = new Map<string, AdminQuestionRow>();
        for (const p of reorderPatches(next)) saved.set(p.id, await api.setOrder(p.id, p.sort_order));
        onRows(next.map((r) => saved.get(r.id) ?? r));
        await onWrote();
      } catch (e) {
        setError(questionWriteError(e));
        onRows(await api.list(lessonId).catch(() => rows));
      }
    })();
  });

  const problems = draft ? questionProblems(draft) : [];
  const fieldError = (f: string) => (touched ? problems.find((p) => p.field === f)?.message : undefined) ?? (error?.field === f ? error.message : undefined);

  const save = async () => {
    if (!draft) return;
    setTouched(true);
    setError(null);
    if (problems.length) return;
    setBusy("save");
    try {
      let saved: AdminQuestionRow;
      if (selected === "new" || !row) {
        const order = Math.max(0, ...rows.map((r) => r.sort_order ?? 0)) + 1;
        saved = await api.create(lessonId, draft, order);
        onRows([...rows, saved]);
      } else {
        saved = await api.update(row.id, draft);
        onRows(rows.map((r) => (r.id === saved.id ? saved : r)));
      }
      // A code question points at one exercise of this lesson (public_config.question_id). The link is set
      // once: the backend refuses to change it (409 id_conflict), so only a free exercise can be linked.
      const current = exercises?.find((x) => x.question_id === saved.id);
      const want = draft.kind === "code" && !current ? exercises?.find((x) => x.id === exerciseId && !x.question_id) : undefined;
      if (exercises && want) {
        const linkedRow = await api.link(want, saved.id);
        setExercises(exercises.map((x) => (x.id === want.id && linkedRow ? linkedRow : x)));
      }
      setSelected(saved.id);
      setDraft(questionDraft(saved));
      setTouched(false);
      await onWrote();
    } catch (e) {
      setError(questionWriteError(e));
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!row) return;
    setConfirmDelete(false);
    setBusy("delete");
    setError(null);
    try {
      // The backend refuses to delete a question an exercise still points at, and the link cannot be
      // removed: the exercise goes first (the dialog says so).
      if (linked) {
        await api.removeExercise(linked.id);
        setExercises((list) => list?.filter((x) => x.id !== linked.id) ?? list);
      }
      await api.remove(row.id);
      const next = rows.filter((r) => r.id !== row.id);
      onRows(next);
      setSelected(next[0]?.id ?? null);
      setDraft(next[0] ? questionDraft(next[0]) : null);
      setExerciseId("");
      await onWrote();
    } catch (e) {
      setError(questionWriteError(e));
    } finally {
      setBusy(null);
    }
  };

  const full = rows.length >= QUESTION_LIMITS.perLesson;

  return (
    <section aria-labelledby="questions-title" className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,300px)_minmax(0,1fr)] xl:items-start">
      <div className="flex flex-col gap-3 rounded-lg border border-line-subtle bg-raised p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h2 id="questions-title" className="type-body-m font-semibold text-fg">
            {isTest ? "Câu hỏi trong bài test" : "Câu hỏi của bài"} · {rows.length}
          </h2>
          {rows.length > 1 && (
            <span className="type-micro flex items-center gap-1 whitespace-nowrap text-dim">
              Kéo <GripIcon size={12} /> đổi thứ tự
            </span>
          )}
        </div>
        {rows.length === 0 && selected !== "new" && (
          <p className="type-body-s text-soft">{isTest ? "Bài test cần ít nhất một câu hỏi để xuất bản." : "Chưa có câu hỏi."}</p>
        )}
        <ol className="flex flex-col gap-2">
          {rows.map((r, i) => {
            const over = reorder.over?.index === i ? reorder.over : null;
            return (
              <li key={r.id} {...reorder.dropProps(i)} className={`relative ${reorder.dragging === i ? "opacity-60" : ""}`}>
                {over && <span aria-hidden="true" className={`absolute inset-x-2 h-[2px] bg-accent ${over.after ? "-bottom-[5px]" : "-top-[5px]"}`} />}
                <div
                  className={`flex items-start gap-2 rounded-md border px-2 py-2.5 ${selected === r.id ? "border-[var(--blue-hover)] bg-[var(--blue-muted)]" : "border-line-subtle bg-surface"}`}
                >
                  <button
                    type="button"
                    {...reorder.gripProps(i, rows.length)}
                    aria-label={`Đổi thứ tự câu ${i + 1}: kéo, hoặc dùng phím mũi tên lên và xuống`}
                    className="mt-1 flex cursor-grab touch-none rounded-sm text-dim hover:text-fg"
                  >
                    <GripIcon size={14} />
                  </button>
                  <button type="button" onClick={() => select(r.id)} aria-current={selected === r.id ? "true" : undefined} className="flex min-w-0 flex-1 flex-col gap-1 rounded-sm text-left">
                    <span className="type-micro flex flex-wrap items-center gap-2 text-dim">
                      {i + 1} · {QUESTION_KIND_LABELS[r.kind]}
                      {r.kind === "code" && <span className="rounded-sm bg-(--warning-bg) px-1.5 text-(--warning)">Cần duyệt</span>}
                    </span>
                    <span className="type-body-s line-clamp-2 text-fg">{questionSummary(r)}</span>
                  </button>
                </div>
              </li>
            );
          })}
          {selected === "new" && (
            <li className="rounded-md border border-dashed border-accent px-3 py-2.5">
              <span className="type-micro text-accent">Câu mới · chưa lưu</span>
            </li>
          )}
        </ol>
        {blocked && (
          <p role="alert" className="type-body-s text-(--warning)">
            Lưu hoặc huỷ thay đổi của câu đang sửa trước.
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="s" icon={<PlusIcon size={16} />} onClick={() => select("new")} disabled={full || selected === "new"}>
            Thêm câu
          </Button>
          <Button variant="ghost" size="s" icon={<CopyIcon size={16} />} onClick={() => setCopyOpen(true)} disabled={full || dirty}>
            Sao chép từ bài khác
          </Button>
        </div>
        <p aria-live="polite" className="sr-only">
          {reorder.announcement}
        </p>
      </div>

      {draft ? (
        <QuestionForm
          number={number}
          isNew={selected === "new"}
          draft={draft}
          onChange={setDraft}
          fieldError={fieldError}
          exercises={exercises}
          exerciseId={exerciseId}
          onExercise={setExerciseId}
          courseId={courseId}
          lessonId={lessonId}
          questionId={row?.id ?? null}
          busy={busy}
          dirty={dirty}
          error={error && !error.field ? error.message : null}
          onSave={() => void save()}
          onCancel={() => {
            setTouched(false);
            setError(null);
            setBlocked(false);
            if (selected === "new") {
              setSelected(rows[0]?.id ?? null);
              setDraft(rows[0] ? questionDraft(rows[0]) : null);
            } else if (row) {
              setDraft(questionDraft(row));
              setExerciseId(linked?.id ?? "");
            }
          }}
          onDelete={row ? () => setConfirmDelete(true) : undefined}
        />
      ) : (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-line px-6 py-12 text-center">
          <p className="type-body-m text-fg">Chọn một câu để sửa, hoặc thêm câu mới.</p>
          <Button size="s" icon={<PlusIcon size={16} />} onClick={() => select("new")} disabled={full}>
            Thêm câu
          </Button>
        </div>
      )}

      <CopySheet
        open={copyOpen}
        onClose={() => setCopyOpen(false)}
        lessons={otherLessons}
        room={QUESTION_LIMITS.perLesson - rows.length}
        onCopy={async (sources) => {
          let order = Math.max(0, ...rows.map((r) => r.sort_order ?? 0));
          const added: AdminQuestionRow[] = [];
          try {
            for (const src of sources) {
              order += 1;
              added.push(await api.copy(src, lessonId, order));
            }
          } finally {
            if (added.length) {
              onRows([...rows, ...added]);
              setSelected(added[0].id);
              setDraft(questionDraft(added[0]));
              await onWrote();
            }
          }
          return added.length;
        }}
      />

      <Sheet open={confirmDelete} onClose={() => setConfirmDelete(false)} label="Xoá câu hỏi" variant="confirm">
        <div className="flex flex-col gap-3 p-6">
          <h2 className="type-h3 text-fg">Xoá câu {number}?</h2>
          <p className="type-body-s text-soft">
            Câu hỏi bị xoá khỏi bản nháp của bài.
            {linked ? ` Bài Playground “${linked.title}” gắn với câu này cũng bị xoá (liên kết không gỡ riêng được).` : ""} Câu hoặc bài Playground đã xuất bản, đã có bài nộp thì không xoá được.
          </p>
          <div className="mt-3 flex justify-end gap-3">
            <Button variant="ghost" onClick={() => setConfirmDelete(false)} autoFocus>
              Huỷ
            </Button>
            <Button variant="danger" onClick={() => void remove()}>
              Xoá câu
            </Button>
          </div>
        </div>
      </Sheet>
    </section>
  );
}

function QuestionForm({
  number,
  isNew,
  draft,
  onChange,
  fieldError,
  exercises,
  exerciseId,
  onExercise,
  courseId,
  lessonId,
  questionId,
  busy,
  dirty,
  error,
  onSave,
  onCancel,
  onDelete,
}: {
  number: number;
  isNew: boolean;
  draft: QuestionDraft;
  onChange: (d: QuestionDraft) => void;
  fieldError: (field: string) => string | undefined;
  exercises: AdminExerciseRow[] | null;
  exerciseId: string;
  onExercise: (id: string) => void;
  courseId: string;
  lessonId: string;
  questionId: string | null;
  busy: string | null;
  dirty: boolean;
  error: string | null;
  onSave: () => void;
  onCancel: () => void;
  onDelete?: () => void;
}) {
  const promptId = useId();
  const explanationId = useId();
  const set = (patch: Partial<QuestionDraft>) => onChange({ ...draft, ...patch });
  const optionReorder = useReorder("option", (from, to) => set({ options: moveItem(draft.options, from, to) }));
  const promptError = fieldError("prompt");
  const explanationError = fieldError("explanation");
  const linkedHere = questionId ? exercises?.find((x) => x.question_id === questionId) : undefined;
  const free = exercises?.filter((x) => !x.question_id) ?? [];

  return (
    <div className="flex flex-col gap-5 rounded-lg border border-line-subtle bg-raised p-4 md:p-5">
      <div className="flex items-center justify-between gap-3">
        <h3 className="type-body-m font-semibold text-fg">{isNew ? "Câu mới" : `Câu ${number}`}</h3>
        {onDelete && (
          <Button variant="ghost" size="s" icon={<TrashIcon size={16} />} onClick={onDelete} disabled={busy !== null}>
            Xoá khỏi bài
          </Button>
        )}
      </div>

      <div role="radiogroup" aria-label="Loại câu hỏi" className="flex flex-wrap gap-x-6 gap-y-2 border-b border-line-subtle">
        {QUESTION_KINDS.map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={draft.kind === k}
            onClick={() => onChange(withKind(draft, k))}
            className={`type-micro -mb-px border-b-2 pb-3 ${draft.kind === k ? "border-accent text-fg" : "border-transparent text-dim hover:text-soft"}`}
          >
            {QUESTION_KIND_LABELS[k]}
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor={promptId} className="type-label-s text-soft">
          Nội dung câu hỏi
        </label>
        <textarea
          id={promptId}
          value={draft.prompt}
          onChange={(e) => set({ prompt: e.target.value })}
          rows={3}
          maxLength={QUESTION_LIMITS.prompt}
          aria-invalid={promptError ? true : undefined}
          aria-describedby={promptError ? `${promptId}-error` : undefined}
          className={`type-body-m w-full resize-y rounded-md border bg-surface px-[14px] py-3 text-fg outline-none focus-visible:border-accent focus-visible:shadow-[0_0_0_2px_#02040b,0_0_0_4px_var(--yellow)] ${promptError ? "border-danger" : "border-line"}`}
        />
        {promptError && (
          <p id={`${promptId}-error`} className="type-body-s text-danger">
            {promptError}
          </p>
        )}
      </div>

      {(draft.kind === "choice" || draft.kind === "multi_choice") && (
        <fieldset className="flex min-w-0 flex-col gap-2">
          <legend className="type-label-s mb-2 flex w-full items-baseline justify-between gap-2 text-soft">
            <span>
              {draft.kind === "multi_choice"
                ? `Phương án · chọn một hoặc nhiều đáp án đúng (${QUESTION_LIMITS.minOptions}–${QUESTION_LIMITS.maxOptions} phương án)`
                : `Phương án · chọn một đáp án đúng (${QUESTION_LIMITS.minOptions}–${QUESTION_LIMITS.maxOptions} phương án)`}
            </span>
          </legend>
          <ol className="flex flex-col gap-2">
            {draft.options.map((o, i) => {
              const letter = String.fromCharCode(65 + i);
              const isMulti = draft.kind === "multi_choice";
              const isRight = isMulti ? draft.correctMany.includes(o.id) : draft.correct === o.id;
              const over = optionReorder.over?.index === i ? optionReorder.over : null;
              const err = fieldError(`options.${i}`);
              return (
                <li key={o.id} {...optionReorder.dropProps(i)} className="relative">
                  {over && <span aria-hidden="true" className={`absolute inset-x-2 h-[2px] bg-accent ${over.after ? "-bottom-[5px]" : "-top-[5px]"}`} />}
                  <div className={`flex items-center gap-2 rounded-md border px-2 py-1.5 ${isRight ? "border-success/60 bg-success/10" : err ? "border-danger" : "border-line-subtle bg-surface"}`}>
                    <button
                      type="button"
                      {...optionReorder.gripProps(i, draft.options.length)}
                      aria-label={`Đổi thứ tự phương án ${letter}: kéo, hoặc dùng phím mũi tên lên và xuống`}
                      className="flex cursor-grab touch-none rounded-sm text-dim hover:text-fg"
                    >
                      <GripIcon size={14} />
                    </button>
                    {isMulti ? (
                      <input
                        type="checkbox"
                        checked={isRight}
                        onChange={() =>
                          set({
                            correctMany: isRight ? draft.correctMany.filter((x) => x !== o.id) : [...draft.correctMany, o.id],
                          })
                        }
                        aria-label={`Phương án ${letter} là đáp án đúng`}
                        className="size-4 accent-[var(--success)]"
                      />
                    ) : (
                      <input
                        type="radio"
                        name={`correct-${number}`}
                        checked={isRight}
                        onChange={() => set({ correct: o.id })}
                        aria-label={`Phương án ${letter} là đáp án đúng`}
                        className="size-4 accent-[var(--success)]"
                      />
                    )}
                    <span aria-hidden="true" className="type-micro w-4 text-dim">
                      {letter}
                    </span>
                    <input
                      value={o.text}
                      onChange={(e) => set({ options: draft.options.map((x) => (x.id === o.id ? { ...x, text: e.target.value } : x)) })}
                      aria-label={`Phương án ${letter}`}
                      aria-invalid={err ? true : undefined}
                      maxLength={QUESTION_LIMITS.option}
                      className="type-body-s min-w-0 flex-1 rounded-sm bg-transparent px-1 py-1.5 text-fg outline-none focus-visible:shadow-[0_0_0_2px_var(--yellow)]"
                    />
                    {isRight && <span className="type-micro rounded-sm bg-success/15 px-2 py-0.5 text-(--success-text)">Đúng</span>}
                    <button
                      type="button"
                      onClick={() =>
                        set({
                          options: draft.options.filter((x) => x.id !== o.id),
                          correct: !isMulti && isRight ? null : draft.correct,
                          correctMany: isMulti ? draft.correctMany.filter((x) => x !== o.id) : draft.correctMany,
                        })
                      }
                      disabled={draft.options.length <= QUESTION_LIMITS.minOptions}
                      aria-label={`Xoá phương án ${letter}`}
                      className="flex rounded-sm text-dim hover:text-danger disabled:opacity-40"
                    >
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
            onClick={() => set({ options: [...draft.options, { id: nextOptionId(draft.options), text: "" }] })}
            disabled={draft.options.length >= QUESTION_LIMITS.maxOptions}
            className="type-body-s flex items-center gap-2 rounded-md border border-dashed border-line px-3 py-2.5 text-soft hover:border-accent hover:text-accent disabled:opacity-50"
          >
            <PlusIcon size={14} /> Thêm phương án
          </button>
          {(fieldError("correct_answer") || fieldError("options")) && (
            <p className="type-body-s text-danger">{fieldError("correct_answer") ?? fieldError("options")}</p>
          )}
          <p aria-live="polite" className="sr-only">
            {optionReorder.announcement}
          </p>
        </fieldset>
      )}

      {draft.kind === "text" && (
        <fieldset className="flex min-w-0 flex-col gap-2">
          <legend className="type-label-s mb-2 text-soft">Đáp án được chấp nhận · không phân biệt hoa thường, bỏ khoảng trắng thừa</legend>
          {draft.answers.map((a, i) => (
            <div key={i} className="flex items-start gap-2">
              <Field
                label={`Đáp án ${i + 1}`}
                value={a}
                onChange={(e) => set({ answers: draft.answers.map((x, j) => (j === i ? e.target.value : x)) })}
                error={fieldError(`answers.${i}`)}
                maxLength={QUESTION_LIMITS.answer}
                className="flex-1"
              />
              <button
                type="button"
                onClick={() => set({ answers: draft.answers.filter((_, j) => j !== i) })}
                disabled={draft.answers.length <= 1}
                aria-label={`Xoá đáp án ${i + 1}`}
                className="mt-[42px] flex rounded-sm text-dim hover:text-danger disabled:opacity-40"
              >
                <TrashIcon size={16} />
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() => set({ answers: [...draft.answers, ""] })}
            disabled={draft.answers.length >= QUESTION_LIMITS.answers}
            className="type-body-s flex items-center gap-2 rounded-md border border-dashed border-line px-3 py-2.5 text-soft hover:border-accent hover:text-accent disabled:opacity-50"
          >
            <PlusIcon size={14} /> Thêm đáp án
          </button>
          {fieldError("correct_answer") && <p className="type-body-s text-danger">{fieldError("correct_answer")}</p>}
        </fieldset>
      )}

      {draft.kind === "code" && (
        <div className="flex flex-col gap-3 rounded-md border border-line-subtle bg-surface p-4">
          <p className="type-body-s flex items-start gap-2 rounded-md bg-(--warning-bg) px-3 py-2 text-(--warning)">
            <AlertCircleIcon size={16} className="mt-[2px] shrink-0" />
            Cần duyệt: câu Bài code chỉ xuất bản được khi Chủ nhiệm hoặc Phó chủ nhiệm đã duyệt program và bộ test chính thức của bài Playground (Admin · Duyệt bài code). Chưa duyệt thì nút Xuất bản báo lỗi cho bài này.
          </p>
          {exercises === null ? (
            <p className="type-body-s text-soft">Đang tải bài Playground…</p>
          ) : linkedHere ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="type-body-s text-fg">
                Bài Playground: <span className="font-semibold">{linkedHere.title}</span>
                {linkedHere.test_count ? <span className="text-soft"> · {linkedHere.test_count} test công khai</span> : null}
                <span className="type-micro block text-dim">Đã gắn với câu này; không đổi sang bài khác được.</span>
              </p>
              <Link href={exerciseEditPath(courseId, lessonId, linkedHere.id)} className={buttonClass("secondary", "s")}>
                Cấu hình Playground
              </Link>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {free.length > 0 && (
                <SelectField
                  label="Gắn bài Playground có sẵn của bài"
                  value={exerciseId}
                  onChange={(e) => onExercise(e.target.value)}
                  placeholder="Chưa gắn"
                  options={free.map((x) => ({ value: x.id, label: `${x.title}${x.test_count ? ` · ${x.test_count} test công khai` : ""}` }))}
                />
              )}
              {free.length > 0 && <p className="type-body-s text-dim">Gắn một lần, không đổi được sau khi lưu.</p>}
              {questionId ? (
                <Link href={exerciseEditPath(courseId, lessonId, "new", questionId)} className={`${buttonClass("secondary", "s")} self-start`}>
                  Tạo bài Playground mới cho câu này
                </Link>
              ) : (
                <p className="type-body-s text-soft">Lưu câu trước, rồi tạo bài Playground cho câu này.</p>
              )}
            </div>
          )}
        </div>
      )}

      <div className="flex flex-col gap-2">
        <label htmlFor={explanationId} className="type-label-s text-soft">
          Giải thích (tuỳ chọn)
        </label>
        <textarea
          id={explanationId}
          value={draft.explanation}
          onChange={(e) => set({ explanation: e.target.value })}
          rows={3}
          maxLength={QUESTION_LIMITS.explanation}
          aria-invalid={explanationError ? true : undefined}
          className={`type-body-m w-full resize-y rounded-md border bg-surface px-[14px] py-3 text-fg outline-none focus-visible:border-accent focus-visible:shadow-[0_0_0_2px_#02040b,0_0_0_4px_var(--yellow)] ${explanationError ? "border-danger" : "border-line"}`}
        />
        <p className={`type-body-s ${explanationError ? "text-danger" : "text-dim"}`}>{explanationError ?? "Lưu cùng câu hỏi; trang học viên hiện chưa nhận giải thích."}</p>
      </div>

      {(draft.kind === "choice" || draft.kind === "multi_choice") && (
        <div className="flex flex-col gap-1">
          <Toggle checked={draft.shuffle} onChange={(shuffle) => set({ shuffle })} label="Xáo thứ tự phương án" />
          <p className="type-body-s text-dim">Máy chủ xáo cho từng học viên; đáp án đúng vẫn theo id phương án.</p>
        </div>
      )}

      <p className="type-body-s flex items-start gap-2 rounded-md bg-(--warning-bg) px-3 py-2 text-(--warning)">
        <LockIcon size={16} className="mt-[2px] shrink-0" />
        Đáp án đúng và giải thích chỉ hiện ở Admin. Học viên chỉ nhận kết quả đúng/sai sau khi trả lời (server chấm).
      </p>

      {error && (
        <p role="alert" className="type-body-s flex items-start gap-2 rounded-md bg-danger/10 px-3 py-2 text-danger">
          <AlertCircleIcon size={16} className="mt-[2px] shrink-0" />
          {error}
        </p>
      )}

      <div className="flex flex-wrap justify-end gap-3">
        <Button variant="ghost" size="s" onClick={onCancel} disabled={busy !== null || (!dirty && !isNew)}>
          Huỷ thay đổi
        </Button>
        <Button variant="secondary" size="s" onClick={onSave} disabled={busy !== null || (!dirty && !isNew)}>
          {busy === "save" ? "Đang lưu" : isNew ? "Thêm câu" : "Lưu câu"}
        </Button>
      </div>
    </div>
  );
}

/**
 * "Sao chép câu từ bài khác": questions of the other lessons of the course; the chosen ones become new
 * questions of this lesson (POST), never shared rows.
 */
function CopySheet({
  open,
  onClose,
  lessons,
  room,
  onCopy,
}: {
  open: boolean;
  onClose: () => void;
  lessons: CourseLessonRef[];
  room: number;
  onCopy: (rows: AdminQuestionRow[]) => Promise<number>;
}) {
  return (
    <Sheet open={open} onClose={onClose} label="Sao chép câu từ bài khác" variant="responsive">
      <CopyForm lessons={lessons} room={room} onClose={onClose} onCopy={onCopy} />
    </Sheet>
  );
}

function CopyForm({ lessons, room, onClose, onCopy }: { lessons: CourseLessonRef[]; room: number; onClose: () => void; onCopy: (rows: AdminQuestionRow[]) => Promise<number> }) {
  const [all, setAll] = useState<AdminQuestionRow[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<QuestionKind | "all">("all");
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    Promise.all(lessons.map((l) => api.list(l.id).catch(() => [] as AdminQuestionRow[]))).then(
      (lists) => alive && setAll(lists.flat()),
      () => alive && setLoadError(true),
    );
    return () => {
      alive = false;
    };
  }, [lessons]);

  const byLesson = useMemo(() => new Map(lessons.map((l) => [l.id, l])), [lessons]);
  const needle = q.trim().toLowerCase();
  const shown = (all ?? []).filter((r) => (kind === "all" || r.kind === kind) && (!needle || r.prompt.toLowerCase().includes(needle)));

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-col gap-4 border-b border-line-subtle p-6">
        <h2 className="type-h3 text-fg">Sao chép câu từ bài khác</h2>
        <p className="type-body-s text-soft">Câu được chép thành câu mới của bài này. Sửa bản chép không đổi câu gốc.</p>
        <div className="relative">
          <Field label="Tìm câu hỏi" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm theo nội dung câu" data-autofocus />
          <SearchIcon size={16} className="pointer-events-none absolute top-[44px] right-3 text-dim" />
        </div>
        <div role="group" aria-label="Lọc theo loại" className="flex flex-wrap gap-2">
          <FilterChip selected={kind === "all"} onClick={() => setKind("all")}>
            Tất cả
          </FilterChip>
          {QUESTION_KINDS.map((k) => (
            <FilterChip key={k} selected={kind === k} onClick={() => setKind(k)}>
              {QUESTION_KIND_LABELS[k]}
            </FilterChip>
          ))}
        </div>
      </div>
      <div className="flex-1 overflow-y-auto p-6">
        {loadError ? (
          <p role="alert" className="type-body-s text-danger">
            Không tải được câu hỏi của khoá.
          </p>
        ) : all === null ? (
          <p aria-busy="true" className="type-body-s text-soft">
            Đang tải câu hỏi của khoá…
          </p>
        ) : shown.length === 0 ? (
          <p className="type-body-s text-soft">{all.length ? "Không có câu nào khớp." : "Các bài khác trong khoá chưa có câu hỏi."}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {shown.map((r) => {
              const lesson = byLesson.get(r.lesson_id);
              const checked = picked.includes(r.id);
              return (
                <li key={r.id}>
                  <label className={`flex cursor-pointer items-start gap-3 rounded-md border px-3 py-3 ${checked ? "border-[var(--blue-hover)] bg-[var(--blue-muted)]" : "border-line-subtle bg-surface"}`}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => setPicked((p) => (checked ? p.filter((x) => x !== r.id) : [...p, r.id]))}
                      className="mt-1 size-4 accent-[var(--yellow)]"
                    />
                    <span className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="type-micro text-dim">
                        {QUESTION_KIND_LABELS[r.kind]} · Bài {lesson?.number ?? ""} {lesson?.title ?? ""}
                      </span>
                      <span className="type-body-s text-fg">{questionSummary(r)}</span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <div className="flex flex-col gap-2 border-t border-line-subtle px-6 py-4">
        {picked.length > room && <p className="type-body-s text-danger">Bài chỉ còn chỗ cho {room} câu.</p>}
        {error && (
          <p role="alert" className="type-body-s text-danger">
            {error}
          </p>
        )}
        <div className="flex items-center justify-end gap-3">
          <span className="type-micro flex-1 text-dim">
            <InfoIcon size={12} className="mr-1 inline" />
            Đã chọn {picked.length}
          </span>
          <Button variant="ghost" onClick={onClose}>
            Huỷ
          </Button>
          <Button
            disabled={!picked.length || picked.length > room || busy}
            onClick={async () => {
              setBusy(true);
              setError(null);
              const sources = (all ?? []).filter((r) => picked.includes(r.id));
              let done = 0;
              try {
                done = await onCopy(sources);
                onClose();
              } catch (e) {
                setError(`${questionWriteError(e).message}${done ? ` Đã chép ${done} câu.` : ""}`);
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "Đang sao chép" : `Sao chép ${picked.length || ""} câu`.replace("  ", " ")}
          </Button>
        </div>
      </div>
    </div>
  );
}
