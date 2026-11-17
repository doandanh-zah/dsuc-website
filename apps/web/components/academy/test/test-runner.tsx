"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { AlertCircleIcon, ArrowLeftIcon, ArrowRightIcon, ClockIcon, CloseIcon, FlagIcon, ListIcon } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { apiFetch } from "@/lib/api/client";
import { OPTION_LETTERS, TEST_PATHS, attemptSummary, formatClock, isAnswered, type Attempt, type TestInfo } from "@/lib/academy/test";

const SAVE_DELAY_MS = 800;
const WARN_SECONDS = 5 * 60;

type SaveState = { status: "idle" | "saving" | "saved" | "error"; at: number | null };

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
}

function savedLabel(save: SaveState, now: number): string {
  if (save.status === "saving") return "Đang lưu…";
  if (save.status === "error") return "Chưa lưu được, đang thử lại";
  if (!save.at) return "Đáp án tự lưu";
  const s = Math.max(0, Math.round((now - save.at) / 1000));
  return `Đáp án tự lưu · ${s < 5 ? "vừa xong" : s < 60 ? `${s} giây trước` : `${Math.floor(s / 60)} phút trước`}`;
}

/** Number grid: blue = answered, yellow = current, orange = flagged, dark = not yet. */
function QuestionGrid({
  attempt,
  answers,
  flagged,
  current,
  onPick,
}: {
  attempt: Attempt;
  answers: Record<string, string>;
  flagged: string[];
  current: number;
  onPick: (i: number) => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      <ol className="grid grid-cols-7 gap-2 md:grid-cols-5">
        {attempt.questions.map((q, i) => {
          const isCurrent = i === current;
          const isFlagged = flagged.includes(q.id);
          const answered = isAnswered(answers[q.id]);
          const look = isCurrent
            ? "border-accent text-accent bg-[rgba(249,254,77,0.08)]"
            : isFlagged
              ? "border-[var(--warning)] text-[var(--warning)] bg-[var(--warning-bg)]"
              : answered
                ? "border-blue-hover text-fg bg-surface-hover"
                : "border-line-subtle text-dim bg-bg";
          const state = [answered ? "đã làm" : "chưa làm", isFlagged && "đánh dấu", isCurrent && "đang xem"].filter(Boolean).join(", ");
          return (
            <li key={q.id}>
              <button
                type="button"
                onClick={() => onPick(i)}
                aria-label={`Câu ${i + 1}: ${state}`}
                aria-current={isCurrent ? "step" : undefined}
                className={`type-code flex h-11 w-full items-center justify-center rounded-md border transition-colors hover:border-soft md:h-10 ${look}`}
              >
                {i + 1}
              </button>
            </li>
          );
        })}
      </ol>
      <ul aria-hidden="true" className="type-micro flex flex-wrap gap-x-3 gap-y-1 text-dim">
        <li className="flex items-center gap-1.5"><span className="size-2 rounded-full border border-blue-hover" />Đã làm</li>
        <li className="flex items-center gap-1.5"><span className="size-2 rounded-full border border-accent" />Đang xem</li>
        <li className="flex items-center gap-1.5"><span className="size-2 rounded-full border border-[var(--warning)]" />Đánh dấu</li>
        <li className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-surface-hover" />Chưa làm</li>
      </ul>
    </div>
  );
}

/**
 * Figma "Bài test · Đang làm" (84:3672 / 84:3798, sheet 84:3866) and "Xác nhận nộp" (84:4008 / 84:4162).
 * Full-screen focus mode. Answers save automatically; when time runs out the attempt is submitted.
 */
export function TestRunner({
  info,
  attempt,
  onExit,
  onSubmit,
}: {
  info: TestInfo;
  attempt: Attempt;
  onExit: () => void;
  /** Called once with the final answers; the parent submits and shows the result. */
  onSubmit: (reason: "user" | "timeout") => Promise<void>;
}) {
  const [answers, setAnswers] = useState<Record<string, string>>(attempt.answers);
  const [flagged, setFlagged] = useState<string[]>(attempt.flagged);
  const [current, setCurrent] = useState(() => Math.max(0, attempt.questions.findIndex((q) => !isAnswered(attempt.answers[q.id]))));
  const [save, setSave] = useState<SaveState>({ status: "idle", at: attempt.saved_at ? Date.parse(attempt.saved_at) : null });
  const [now, setNow] = useState(() => Date.now());
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const dirty = useRef(false);
  const latest = useRef({ answers, flagged });
  const submittedRef = useRef(false);

  const questions = attempt.questions;
  const total = questions.length;
  const q = questions[current];
  const remaining = Math.max(0, Math.floor((Date.parse(attempt.expires_at) - now) / 1000));
  const summary = attemptSummary(questions, answers, flagged);

  // One clock for the countdown and the "saved x seconds ago" label.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const flush = useCallback(async () => {
    if (!dirty.current) return true;
    dirty.current = false;
    setSave((s) => ({ ...s, status: "saving" }));
    try {
      const res = await apiFetch<{ saved_at?: string }>(TEST_PATHS.attempt(attempt.id), {
        method: "PATCH",
        body: JSON.stringify(latest.current),
      });
      setSave({ status: "saved", at: res?.saved_at ? Date.parse(res.saved_at) : Date.now() });
      return true;
    } catch {
      dirty.current = true;
      setSave((s) => ({ ...s, status: "error" }));
      return false;
    }
  }, [attempt.id]);

  // Autosave a moment after the last change; retry every few seconds after a failure.
  useEffect(() => {
    latest.current = { answers, flagged };
    if (!dirty.current) return;
    const t = setTimeout(() => void flush(), save.status === "error" ? 4000 : SAVE_DELAY_MS);
    return () => clearTimeout(t);
  }, [answers, flagged, flush, save.status]);

  const submit = useCallback(
    async (reason: "user" | "timeout") => {
      if (submittedRef.current) return;
      submittedRef.current = true;
      setSubmitting(true);
      setSubmitError(null);
      await flush();
      try {
        await onSubmit(reason);
      } catch {
        submittedRef.current = false;
        setSubmitting(false);
        setSubmitError("Chưa nộp được. Kiểm tra kết nối rồi thử lại.");
      }
    },
    [flush, onSubmit],
  );

  // Time is up: submit what is saved. Checked on the clock tick, outside React's render.
  const submitRef = useRef(submit);
  useEffect(() => {
    submitRef.current = submit;
  }, [submit]);
  useEffect(() => {
    const expires = Date.parse(attempt.expires_at);
    const check = () => {
      if (Date.now() >= expires) void submitRef.current("timeout");
    };
    const t = setInterval(check, 1000);
    const first = setTimeout(check, 0);
    return () => {
      clearInterval(t);
      clearTimeout(first);
    };
  }, [attempt.expires_at]);

  const answer = (questionId: string, value: string) => {
    dirty.current = true;
    setAnswers((a) => ({ ...a, [questionId]: value }));
  };
  const toggleFlag = useCallback((questionId: string) => {
    dirty.current = true;
    setFlagged((f) => (f.includes(questionId) ? f.filter((x) => x !== questionId) : [...f, questionId]));
  }, []);
  const go = useCallback((i: number) => setCurrent(Math.min(total - 1, Math.max(0, i))), [total]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (confirmOpen || listOpen || e.altKey || e.ctrlKey || e.metaKey || isTyping(e.target)) return;
      const qq = questions[current];
      if (qq.type === "choice" && /^[1-9]$/.test(e.key)) {
        const opt = qq.options[Number(e.key) - 1];
        if (opt) {
          e.preventDefault();
          dirty.current = true;
          setAnswers((a) => ({ ...a, [qq.id]: opt.id }));
        }
      } else if (e.key === "f" || e.key === "F") {
        e.preventDefault();
        toggleFlag(qq.id);
      } else if (e.key === "ArrowRight") {
        go(current + 1);
      } else if (e.key === "ArrowLeft") {
        go(current - 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirmOpen, listOpen, current, questions, toggleFlag, go]);

  const warn = remaining <= WARN_SECONDS;
  const isFlagged = flagged.includes(q.id);
  const progressPct = (summary.answered / total) * 100;
  const numbers = (list: number[]) => (list.length ? `${list.length} câu · ${list.join(", ")}` : "0");

  const submitButton = (extra = "") => (
    <Button onClick={() => setConfirmOpen(true)} disabled={submitting} className={extra}>
      Nộp bài
    </Button>
  );

  // Rendered into <body> so the focus mode covers the app header (the page <main> is its own stacking context).
  return createPortal(
    <div className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-bg" role="region" aria-label={`Đang làm ${info.title}`}>
      <header className="sticky top-0 z-10 border-b border-line-subtle bg-overlay backdrop-blur-[9px]">
        <div className="flex items-center gap-3 px-4 py-3 md:gap-4 md:px-12 md:py-4">
          <Button variant="secondary" size="s" onClick={onExit} className="max-md:size-9 max-md:px-0" aria-label="Thoát (đáp án vẫn được giữ, đồng hồ vẫn chạy)">
            <CloseIcon size={14} />
            <span className="max-md:hidden">Thoát</span>
          </Button>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <p className="type-label-s truncate text-fg">
              <span className="md:hidden">{info.title}</span>
              <span className="max-md:hidden">
                {info.title} · {info.chapter.title}
              </span>
            </p>
            <p className={`type-micro truncate max-md:hidden ${save.status === "error" ? "text-danger" : "text-dim"}`} aria-live="polite">
              {savedLabel(save, now)}
            </p>
          </div>
          <p
            role="timer"
            aria-label={`Còn ${formatClock(remaining)}`}
            className={`type-code inline-flex items-center gap-2 rounded-full border px-3 py-1.5 md:px-4 md:py-2 ${
              warn ? "border-danger/70 bg-danger/10 text-danger" : "border-accent text-accent"
            }`}
          >
            <ClockIcon size={16} />
            {formatClock(remaining)}
          </p>
        </div>
        <div aria-hidden="true" className="h-[3px] bg-surface-hover">
          <div className="h-full bg-accent transition-[width]" style={{ width: `${progressPct}%` }} />
        </div>
      </header>

      <div aria-hidden="true" className="halo halo-soft pointer-events-none fixed top-0 left-1/2 -z-10 h-[200px] w-[900px] -translate-x-1/2" />

      <main className="mx-auto flex w-full max-w-[1344px] flex-1 gap-8 px-4 pt-4 pb-28 md:px-12 md:pt-10 lg:pb-10">
        <div className="flex min-w-0 flex-1 flex-col gap-4 md:gap-5">
          <section aria-labelledby="test-q" className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-4 md:gap-5 md:p-8">
            <div className="flex items-center justify-between gap-3">
              <p className="type-micro text-[var(--accent-text)]">
                Câu {current + 1} / {total} · {q.type === "choice" ? "Trắc nghiệm" : "Điền đáp án"}
              </p>
              <Button variant="secondary" size="s" onClick={() => toggleFlag(q.id)} aria-pressed={isFlagged} className={isFlagged ? "border-[var(--warning)] text-[var(--warning)]" : ""}>
                <FlagIcon size={14} />
                {isFlagged ? "Đã đánh dấu" : "Đánh dấu"}
              </Button>
            </div>
            <h2 id="test-q" className="text-[18px] leading-[1.4] font-semibold text-fg md:text-[22px]">
              {q.prompt}
            </h2>
            {q.type === "choice" ? (
              <div role="radiogroup" aria-labelledby="test-q" className="flex flex-col gap-3 md:gap-4">
                {q.options.map((o, i) => {
                  const selected = answers[q.id] === o.id;
                  return (
                    <button
                      key={o.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => answer(q.id, o.id)}
                      className={`type-body-m flex items-center gap-3 rounded-lg border px-3 py-3 text-left transition-colors md:px-4 md:py-[14px] ${
                        selected ? "border-blue-hover bg-surface-hover text-fg" : "border-line-subtle bg-bg text-fg hover:border-line"
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`type-code flex size-7 shrink-0 items-center justify-center rounded-sm ${selected ? "bg-blue text-fg" : "bg-surface-hover text-soft"}`}
                      >
                        {OPTION_LETTERS[i]}
                      </span>
                      {o.text}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                <label htmlFor={`ans-${q.id}`} className="type-body-s text-soft">
                  Đáp án của bạn
                </label>
                <input
                  id={`ans-${q.id}`}
                  key={q.id}
                  value={answers[q.id] ?? ""}
                  onChange={(e) => answer(q.id, e.target.value)}
                  maxLength={200}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="Nhập đáp án"
                  className="type-body-m h-[50px] w-full rounded-md border border-line bg-raised px-[14px] text-fg outline-none placeholder:text-dim focus:border-accent focus:shadow-[0_0_0_2px_#02040b,0_0_0_4px_var(--yellow)]"
                />
              </div>
            )}
          </section>

          <nav aria-label="Chuyển câu" className="flex items-center justify-between gap-3">
            <Button variant="ghost" onClick={() => go(current - 1)} disabled={current === 0}>
              <ArrowLeftIcon size={16} />
              <span className="max-md:hidden">Câu trước</span>
              <span className="md:hidden">Câu {current}</span>
            </Button>
            <p className="type-micro text-dim max-md:hidden">Phím 1–{q.type === "choice" ? q.options.length : 4} chọn đáp án · F đánh dấu</p>
            <Button variant="secondary" onClick={() => go(current + 1)} disabled={current >= total - 1}>
              <span className="max-md:hidden">Câu tiếp</span>
              <span className="md:hidden">Câu {current + 2 > total ? total : current + 2}</span>
              <ArrowRightIcon size={16} />
            </Button>
          </nav>
        </div>

        <aside aria-label="Tiến độ bài test" className="w-[320px] shrink-0 max-lg:hidden">
          <div className="sticky top-[120px] flex flex-col gap-5 rounded-xl border border-line bg-surface p-5">
            <div className="flex items-baseline justify-between">
              <h2 className="type-label-s text-fg">Tiến độ</h2>
              <p className="type-micro text-dim">
                {summary.answered} / {total} đã làm
              </p>
            </div>
            <QuestionGrid attempt={attempt} answers={answers} flagged={flagged} current={current} onPick={go} />
            {submitButton("w-full justify-start")}
            <p className="type-micro text-dim">
              Còn {summary.unanswered.length} câu chưa làm · {summary.flagged.length} câu đánh dấu
            </p>
          </div>
        </aside>
      </main>

      {/* Mobile bottom bar (84:3798). */}
      <div className="fixed inset-x-0 bottom-0 z-10 flex items-center justify-between gap-3 border-t border-line-subtle bg-overlay px-4 py-3 backdrop-blur-[9px] lg:hidden">
        <Button variant="secondary" onClick={() => setListOpen(true)} aria-label={`Danh sách câu: ${summary.answered} / ${total} đã làm`}>
          <ListIcon size={16} />
          {summary.answered}/{total}
        </Button>
        {submitButton()}
      </div>

      <Sheet open={listOpen} onClose={() => setListOpen(false)} label="Danh sách câu" variant="responsive" fit>
        <div className="flex flex-col gap-5 p-4 md:p-6">
          <div className="flex items-baseline justify-between">
            <h2 className="type-h4 text-fg">Danh sách câu</h2>
            <p className="type-micro text-dim">
              {summary.answered} / {total} đã làm
            </p>
          </div>
          <QuestionGrid
            attempt={attempt}
            answers={answers}
            flagged={flagged}
            current={current}
            onPick={(i) => {
              go(i);
              setListOpen(false);
            }}
          />
          {warn && (
            <p className="type-body-s flex items-center gap-2 rounded-lg border border-danger/60 bg-danger/10 px-3 py-3 text-danger">
              <ClockIcon size={16} />
              Còn dưới 5 phút. Hết giờ sẽ tự nộp.
            </p>
          )}
          <Button
            onClick={() => {
              setListOpen(false);
              setConfirmOpen(true);
            }}
            className="w-full justify-start"
          >
            Nộp bài
          </Button>
        </div>
      </Sheet>

      <Sheet open={confirmOpen} onClose={() => setConfirmOpen(false)} label="Nộp bài test?" variant="confirm">
        <div className="flex flex-col gap-4 p-5 md:p-7">
          <h2 className="type-h4 text-fg">Nộp bài test?</h2>
          <p className="type-body-s text-soft">
            Sau khi nộp không sửa được đáp án. Lượt này tính là lượt {attempt.attempt_number} / {info.max_attempts}.
          </p>
          <dl className="type-body-s flex flex-col gap-2 rounded-lg border border-line-subtle bg-bg p-4">
            <div className="flex justify-between gap-4">
              <dt className="text-soft">Đã làm</dt>
              <dd className="type-code text-fg">
                {summary.answered} / {total}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-soft">Chưa làm</dt>
              <dd className={`type-code text-right ${summary.unanswered.length ? "text-danger" : "text-fg"}`}>{numbers(summary.unanswered)}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-soft">Đánh dấu</dt>
              <dd className={`type-code text-right ${summary.flagged.length ? "text-[var(--warning)]" : "text-fg"}`}>{numbers(summary.flagged)}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-soft">Thời gian còn</dt>
              <dd className="type-code text-accent">{formatClock(remaining)}</dd>
            </div>
          </dl>
          {submitError && (
            <p role="alert" className="type-body-s flex items-center gap-2 text-danger">
              <AlertCircleIcon size={16} />
              {submitError}
            </p>
          )}
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={() => setConfirmOpen(false)} disabled={submitting}>
              Xem lại
            </Button>
            <Button onClick={() => void submit("user")} disabled={submitting} data-autofocus>
              {submitting ? "Đang nộp…" : "Nộp bài"}
            </Button>
          </div>
        </div>
      </Sheet>
      {submitError && !confirmOpen && (
        <p role="alert" className="type-body-s fixed inset-x-4 bottom-20 z-20 rounded-lg border border-danger/60 bg-surface px-4 py-3 text-danger lg:inset-x-auto lg:right-12 lg:bottom-6">
          {submitError}{" "}
          <button type="button" className="underline" onClick={() => void submit("user")}>
            Thử lại
          </button>
        </p>
      )}
    </div>,
    document.body,
  );
}
