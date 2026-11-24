"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { AlertCircleIcon, ArrowLeftIcon, ArrowRightIcon, CheckIcon, ClockIcon, CloseIcon, FlagIcon, ListIcon } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { apiFetch } from "@/lib/api/client";
import { OPTION_LETTERS, TEST_PATHS, attemptSummary, formatClock, isAnswered, type Attempt, type TestInfo } from "@/lib/academy/test";
import { getAcademyCopy, useLocale } from "@/lib/i18n";

const SAVE_DELAY_MS = 800;
const WARN_SECONDS = 5 * 60;

type SaveState = { status: "idle" | "pending" | "saving" | "saved" | "error" | "expired"; at: number | null };

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
}

function savedLabel(save: SaveState, now: number, t: ReturnType<typeof getAcademyCopy>["test"]): string {
  if (save.status === "expired") return t.saveExpired;
  if (save.status === "pending") return t.savePending;
  if (save.status === "saving") return t.saveSaving;
  if (save.status === "error") return t.saveError;
  if (!save.at) return t.saveAuto;
  const s = Math.max(0, Math.round((now - save.at) / 1000));
  return s < 5 ? t.saveJustNow : s < 60 ? t.saveSecondsAgo(s) : t.saveMinutesAgo(Math.floor(s / 60));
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
  answers: Record<string, string | string[]>;
  flagged: string[];
  current: number;
  onPick: (i: number) => void;
}) {
  const { locale } = useLocale();
  const t = getAcademyCopy(locale).test;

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
          const state = [answered ? t.stateAnswered : t.stateUnanswered, isFlagged && t.stateFlagged, isCurrent && t.stateCurrent].filter(Boolean).join(", ");
          return (
            <li key={q.id}>
              <button
                type="button"
                onClick={() => onPick(i)}
                aria-label={t.questionGridAria(i + 1, state)}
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
        <li className="flex items-center gap-1.5"><span className="size-2 rounded-full border border-blue-hover" />{t.legendAnswered}</li>
        <li className="flex items-center gap-1.5"><span className="size-2 rounded-full border border-accent" />{t.legendCurrent}</li>
        <li className="flex items-center gap-1.5"><span className="size-2 rounded-full border border-[var(--warning)]" />{t.legendFlagged}</li>
        <li className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-surface-hover" />{t.legendUnanswered}</li>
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
  /** The parent submits persisted answers and shows the server result. */
  onSubmit: (reason: "user" | "timeout") => Promise<void>;
}) {
  const { locale } = useLocale();
  const copy = getAcademyCopy(locale);
  const t = copy.test;
  const [answers, setAnswers] = useState<Record<string, string | string[]>>(attempt.answers);
  const [flagged, setFlagged] = useState<string[]>(attempt.flagged);
  const [current, setCurrent] = useState(() => Math.max(0, attempt.questions.findIndex((q) => !isAnswered(attempt.answers[q.id]))));
  const [save, setSave] = useState<SaveState>({ status: "idle", at: attempt.saved_at ? Date.parse(attempt.saved_at) : null });
  const [now, setNow] = useState(() => Date.now());
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [finalizing, setFinalizing] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const latest = useRef({ answers, flagged });
  const revision = useRef(0);
  const savedRevision = useRef(0);
  const pendingSave = useRef<Promise<boolean> | null>(null);
  const submittedRef = useRef(false);
  const timeoutRequested = useRef(false);
  const active = useRef(true);

  const questions = attempt.questions;
  const total = questions.length;
  const q = questions[current];
  const remaining = Math.max(0, Math.floor((Date.parse(attempt.expires_at) - now) / 1000));
  const summary = attemptSummary(questions, answers, flagged);
  const expired = now >= Date.parse(attempt.expires_at);

  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  // One clock for the countdown and the "saved x seconds ago" label.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const flush = useCallback(async function flushPending(): Promise<boolean> {
    if (!active.current) return false;
    // Share the current write, then save any edits made while it was in flight.
    if (pendingSave.current) {
      if (!(await pendingSave.current)) return false;
      return flushPending();
    }
    if (revision.current === savedRevision.current) return true;
    if (Date.now() >= Date.parse(attempt.expires_at)) return false;
    const writingRevision = revision.current;
    const payload = latest.current;
    setSave((s) => ({ ...s, status: "saving" }));
    pendingSave.current = (async () => {
      try {
        const res = await apiFetch<{ saved_at: string }>(TEST_PATHS.attempt(attempt.id), {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        if (!active.current) return false;
        savedRevision.current = writingRevision;
        setSave({
          status: Date.now() >= Date.parse(attempt.expires_at) ? "expired" : revision.current === writingRevision ? "saved" : "pending",
          at: Date.parse(res.saved_at),
        });
        return true;
      } catch {
        if (active.current) setSave((s) => ({ ...s, status: Date.now() >= Date.parse(attempt.expires_at) ? "expired" : "error" }));
        return false;
      } finally {
        pendingSave.current = null;
      }
    })();
    if (!(await pendingSave.current)) return false;
    return flushPending();
  }, [attempt.id, attempt.expires_at]);

  // Autosave a moment after the last change; retry every few seconds after a failure.
  useEffect(() => {
    if (submitting || finalizing || expired || revision.current === savedRevision.current) return;
    const timer = setTimeout(() => void flush(), save.status === "error" ? 4000 : SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [answers, flagged, flush, save.status, submitting, finalizing, expired]);

  const submit = useCallback(
    async (reason: "user" | "timeout") => {
      if (submittedRef.current) return;
      submittedRef.current = true;
      setSubmitting(true);
      const deadlineReached = reason === "timeout" || Date.now() >= Date.parse(attempt.expires_at);
      setSubmitError(deadlineReached ? t.timeoutNotice : null);
      if (deadlineReached) setSave((s) => ({ ...s, status: "expired" }));
      const saved = await flush();
      if (!active.current) return;
      const timedOut = reason === "timeout" || Date.now() >= Date.parse(attempt.expires_at);
      if (!saved && !timedOut) {
        submittedRef.current = false;
        setSubmitting(false);
        setSubmitError(t.saveBeforeSubmitError);
        return;
      }
      if (timedOut) {
        timeoutRequested.current = true;
        setNow(Date.now());
        setSave((s) => ({ ...s, status: "expired" }));
        setSubmitError(t.timeoutNotice);
      }
      try {
        // A lost response may still mean the server accepted submission. Freeze edits until its result is recovered.
        setFinalizing(true);
        await onSubmit(timedOut ? "timeout" : "user");
      } catch {
        if (!active.current) return;
        submittedRef.current = false;
        setSubmitting(false);
        setSubmitError(Date.now() >= Date.parse(attempt.expires_at)
          ? t.submitResultLostTimeout(t.timeoutNotice)
          : t.submitResultLost);
      }
    },
    [flush, onSubmit, attempt.expires_at, t],
  );

  // Time is up: submit what is saved. Checked on the clock tick, outside React's render.
  const submitRef = useRef(submit);
  const timeoutNoticeRef = useRef(t.timeoutNotice);
  useEffect(() => {
    submitRef.current = submit;
    timeoutNoticeRef.current = t.timeoutNotice;
  }, [submit, t.timeoutNotice]);
  useEffect(() => {
    const expires = Date.parse(attempt.expires_at);
    const check = () => {
      if (Date.now() >= expires && !timeoutRequested.current) {
        timeoutRequested.current = true;
        setSave((s) => ({ ...s, status: "expired" }));
        setSubmitError(timeoutNoticeRef.current);
        void submitRef.current("timeout");
      }
    };
    const timer = setInterval(check, 1000);
    const first = setTimeout(check, 0);
    return () => {
      clearInterval(timer);
      clearTimeout(first);
    };
  }, [attempt.expires_at]);

  const answer = useCallback((questionId: string, value: string | string[]) => {
    if (submittedRef.current || finalizing || Date.now() >= Date.parse(attempt.expires_at)) return;
    const answers = { ...latest.current.answers, [questionId]: value };
    latest.current = { ...latest.current, answers };
    revision.current += 1;
    setAnswers(answers);
    setSave((s) => ({ ...s, status: "pending" }));
  }, [attempt.expires_at, finalizing]);
  const toggleMultiOption = useCallback((questionId: string, optionId: string) => {
    if (submittedRef.current || finalizing || Date.now() >= Date.parse(attempt.expires_at)) return;
    const prev = latest.current.answers[questionId];
    const currentList = Array.isArray(prev) ? prev : [];
    const next = currentList.includes(optionId) ? currentList.filter((x) => x !== optionId) : [...currentList, optionId];
    answer(questionId, next);
  }, [answer, attempt.expires_at, finalizing]);
  const toggleFlag = useCallback((questionId: string) => {
    if (submittedRef.current || finalizing || Date.now() >= Date.parse(attempt.expires_at)) return;
    const previous = latest.current.flagged;
    const flagged = previous.includes(questionId) ? previous.filter((x) => x !== questionId) : [...previous, questionId];
    latest.current = { ...latest.current, flagged };
    revision.current += 1;
    setFlagged(flagged);
    setSave((s) => ({ ...s, status: "pending" }));
  }, [attempt.expires_at, finalizing]);
  const go = useCallback((i: number) => setCurrent(Math.min(total - 1, Math.max(0, i))), [total]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (submittedRef.current || finalizing || Date.now() >= Date.parse(attempt.expires_at) || confirmOpen || listOpen || e.altKey || e.ctrlKey || e.metaKey || isTyping(e.target)) return;
      const qq = questions[current];
      if ((qq.type === "choice" || qq.type === "multi_choice") && /^[1-9]$/.test(e.key)) {
        const opt = qq.options[Number(e.key) - 1];
        if (opt) {
          e.preventDefault();
          if (qq.type === "multi_choice") toggleMultiOption(qq.id, opt.id);
          else answer(qq.id, opt.id);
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
  }, [confirmOpen, listOpen, current, questions, toggleFlag, toggleMultiOption, go, answer, attempt.expires_at, finalizing]);

  const warn = remaining <= WARN_SECONDS;
  const isFlagged = flagged.includes(q.id);
  const progressPct = (summary.answered / total) * 100;
  const numbers = (list: number[]) => (list.length ? t.questionCountList(list.length, list.join(", ")) : "0");

  const submitButton = (extra = "") => (
    <Button onClick={() => setConfirmOpen(true)} disabled={submitting} className={extra}>
      {t.submitBtn}
    </Button>
  );

  // Rendered into <body> so the focus mode covers the app header (the page <main> is its own stacking context).
  return createPortal(
    <div className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-bg" role="region" aria-label={t.runnerRegionAria(info.title)}>
      <header className="sticky top-0 z-10 border-b border-line-subtle bg-overlay backdrop-blur-[9px]">
        <div className="flex items-center gap-3 px-4 py-3 md:gap-4 md:px-12 md:py-4">
          <Button variant="secondary" size="s" onClick={onExit} className="max-md:size-9 max-md:px-0" aria-label={t.exitAria}>
            <CloseIcon size={14} />
            <span className="max-md:hidden">{t.exitBtn}</span>
          </Button>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <p className="type-label-s truncate text-fg">
              <span className="md:hidden">{info.title}</span>
              <span className="max-md:hidden">
                {info.title} · {info.chapter.title}
              </span>
            </p>
            <p className={`type-micro truncate max-md:hidden ${save.status === "error" ? "text-danger" : "text-dim"}`} aria-live="polite">
              {savedLabel(save, now, t)}
            </p>
          </div>
          <p
            role="timer"
            aria-label={t.timerAria(formatClock(remaining))}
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
                {t.questionOf(current + 1, total, q.type === "choice" ? copy.lesson.questionTypes.choice : q.type === "multi_choice" ? copy.lesson.questionTypes.multi_choice : copy.lesson.questionTypes.text)}
              </p>
              <Button variant="secondary" size="s" onClick={() => toggleFlag(q.id)} disabled={submitting || finalizing || expired} aria-pressed={isFlagged} className={isFlagged ? "border-[var(--warning)] text-[var(--warning)]" : ""}>
                <FlagIcon size={14} />
                {isFlagged ? t.flaggedBtn : t.flagBtn}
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
                      disabled={submitting || finalizing || expired}
                      onClick={() => answer(q.id, o.id)}
                      className={`type-body-m flex items-center gap-3 rounded-lg border px-3 py-3 text-left transition-colors md:px-4 md:py-[14px] ${
                        selected ? "border-blue-hover bg-surface-hover text-fg" : "border-line-subtle bg-bg text-fg hover:border-line"
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`type-code flex size-7 shrink-0 items-center justify-center rounded-sm ${selected ? "bg-blue text-fg" : "bg-surface-hover text-soft"}`}
                      >
                        {OPTION_LETTERS[i] ?? String(i + 1)}
                      </span>
                      {o.text}
                    </button>
                  );
                })}
              </div>
            ) : q.type === "multi_choice" ? (
              <div className="flex flex-col gap-3 md:gap-4">
                <p className="type-micro text-dim">{t.selectMultipleHint}</p>
                <div role="group" aria-labelledby="test-q" className="flex flex-col gap-3 md:gap-4">
                  {q.options.map((o, i) => {
                    const selected = Array.isArray(answers[q.id]) && (answers[q.id] as string[]).includes(o.id);
                    return (
                      <button
                        key={o.id}
                        type="button"
                        role="checkbox"
                        aria-checked={selected}
                        disabled={submitting || finalizing || expired}
                        onClick={() => toggleMultiOption(q.id, o.id)}
                        className={`type-body-m flex items-center gap-3 rounded-lg border px-3 py-3 text-left transition-colors md:px-4 md:py-[14px] ${
                          selected ? "border-blue-hover bg-surface-hover text-fg" : "border-line-subtle bg-bg text-fg hover:border-line"
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`flex size-5 shrink-0 items-center justify-center rounded-[4px] border ${
                            selected ? "border-blue-hover bg-blue text-fg" : "border-line bg-raised text-transparent"
                          }`}
                        >
                          <CheckIcon size={12} />
                        </span>
                        <span
                          aria-hidden="true"
                          className={`type-code flex size-7 shrink-0 items-center justify-center rounded-sm ${selected ? "bg-blue text-fg" : "bg-surface-hover text-soft"}`}
                        >
                          {OPTION_LETTERS[i] ?? String(i + 1)}
                        </span>
                        {o.text}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                <label htmlFor={`ans-${q.id}`} className="type-body-s text-soft">
                  {copy.lesson.yourAnswer}
                </label>
                <input
                  id={`ans-${q.id}`}
                  key={q.id}
                  value={typeof answers[q.id] === "string" ? (answers[q.id] as string) : ""}
                  disabled={submitting || finalizing || expired}
                  onChange={(e) => answer(q.id, e.target.value)}
                  maxLength={200}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={copy.lesson.enterAnswer}
                  className="type-body-m h-[50px] w-full rounded-md border border-line bg-raised px-[14px] text-fg outline-none placeholder:text-dim focus:border-accent focus:shadow-[0_0_0_2px_#02040b,0_0_0_4px_var(--yellow)]"
                />
              </div>
            )}
          </section>

          <nav aria-label={t.questionNavAria} className="flex items-center justify-between gap-3">
            <Button variant="ghost" onClick={() => go(current - 1)} disabled={current === 0}>
              <ArrowLeftIcon size={16} />
              <span className="max-md:hidden">{t.prevQuestion}</span>
              <span className="md:hidden">{t.questionShort(current)}</span>
            </Button>
            <p className="type-micro text-dim max-md:hidden">
              {q.type === "multi_choice"
                ? t.shortcutsMultiHint(Math.min(q.options.length, 9))
                : t.shortcutsHint(q.type === "choice" ? Math.min(q.options.length, 9) : 4)}
            </p>
            <Button variant="secondary" onClick={() => go(current + 1)} disabled={current >= total - 1}>
              <span className="max-md:hidden">{t.nextQuestion}</span>
              <span className="md:hidden">{t.questionShort(current + 2 > total ? total : current + 2)}</span>
              <ArrowRightIcon size={16} />
            </Button>
          </nav>
        </div>

        <aside aria-label={t.progressAsideAria} className="w-[320px] shrink-0 max-lg:hidden">
          <div className="sticky top-[120px] flex flex-col gap-5 rounded-xl border border-line bg-surface p-5">
            <div className="flex items-baseline justify-between">
              <h2 className="type-label-s text-fg">{t.progressHeading}</h2>
              <p className="type-micro text-dim">
                {t.answeredCount(summary.answered, total)}
              </p>
            </div>
            <QuestionGrid attempt={attempt} answers={answers} flagged={flagged} current={current} onPick={go} />
            {submitButton("w-full justify-start")}
            <p className="type-micro text-dim">
              {t.remainingSummary(summary.unanswered.length, summary.flagged.length)}
            </p>
          </div>
        </aside>
      </main>

      {/* Mobile bottom bar (84:3798). */}
      <div className="fixed inset-x-0 bottom-0 z-10 flex items-center justify-between gap-3 border-t border-line-subtle bg-overlay px-4 py-3 backdrop-blur-[9px] lg:hidden">
        <Button variant="secondary" onClick={() => setListOpen(true)} aria-label={t.questionListBtnAria(summary.answered, total)}>
          <ListIcon size={16} />
          {summary.answered}/{total}
        </Button>
        {submitButton()}
      </div>

      <Sheet open={listOpen} onClose={() => setListOpen(false)} label={t.questionListTitle} variant="responsive" fit>
        <div className="flex flex-col gap-5 p-4 md:p-6">
          <div className="flex items-baseline justify-between">
            <h2 className="type-h4 text-fg">{t.questionListTitle}</h2>
            <p className="type-micro text-dim">
              {t.answeredCount(summary.answered, total)}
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
              {t.underFiveMinWarning}
            </p>
          )}
          <Button
            onClick={() => {
              setListOpen(false);
              setConfirmOpen(true);
            }}
            className="w-full justify-start"
          >
            {t.submitBtn}
          </Button>
        </div>
      </Sheet>

      <Sheet open={confirmOpen} onClose={() => setConfirmOpen(false)} label={t.confirmSubmitTitle} variant="confirm">
        <div className="flex flex-col gap-4 p-5 md:p-7">
          <h2 className="type-h4 text-fg">{t.confirmSubmitTitle}</h2>
          <p className="type-body-s text-soft">
            {t.confirmSubmitBody(attempt.attempt_number, info.max_attempts)}
          </p>
          <dl className="type-body-s flex flex-col gap-2 rounded-lg border border-line-subtle bg-bg p-4">
            <div className="flex justify-between gap-4">
              <dt className="text-soft">{t.legendAnswered}</dt>
              <dd className="type-code text-fg">
                {summary.answered} / {total}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-soft">{t.legendUnanswered}</dt>
              <dd className={`type-code text-right ${summary.unanswered.length ? "text-danger" : "text-fg"}`}>{numbers(summary.unanswered)}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-soft">{t.legendFlagged}</dt>
              <dd className={`type-code text-right ${summary.flagged.length ? "text-[var(--warning)]" : "text-fg"}`}>{numbers(summary.flagged)}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-soft">{t.timeRemaining}</dt>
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
              {t.reviewAgain}
            </Button>
            <Button onClick={() => void submit("user")} disabled={submitting} data-autofocus>
              {submitting ? t.submittingBtn : t.submitBtn}
            </Button>
          </div>
        </div>
      </Sheet>
      {submitError && !confirmOpen && (
        <p role="alert" className="type-body-s fixed inset-x-4 bottom-20 z-20 rounded-lg border border-danger/60 bg-surface px-4 py-3 text-danger lg:inset-x-auto lg:right-12 lg:bottom-6">
          {submitError}{" "}
          <button type="button" className="underline" disabled={submitting} onClick={() => void submit("user")}>
            {copy.lesson.retry}
          </button>
        </p>
      )}
    </div>,
    document.body,
  );
}
