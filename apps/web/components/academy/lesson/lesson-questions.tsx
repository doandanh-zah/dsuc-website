"use client";

import { useState, type FormEvent } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { AlertCircleIcon, CheckCircleIcon, CheckIcon, CodeIcon, ExternalLinkIcon, FileTextIcon } from "@/components/ui/icons";
import { apiFetch } from "@/lib/api/client";
import { useLocale } from "@/lib/i18n";
import { getAcademyCopy, type AcademyCopy } from "@/lib/i18n/academy";
import {
  LESSON_PATHS,
  parseAnswerResult,
  type AnswerResult,
  type ChoiceQuestion,
  type CodeQuestion,
  type MultiChoiceQuestion,
  type Question,
  type TextQuestion,
} from "@/lib/academy/lesson";

type Submit = (questionId: string, answer: string | string[]) => Promise<void>;

function Feedback({ result, expected, copy }: { result: AnswerResult; expected?: string | null; copy: AcademyCopy["lesson"] }) {
  const text = result.correct
    ? [copy.correctPrefix, result.explanation].filter(Boolean).join(" ")
    : [copy.wrongPrefix, expected && copy.answerLabel(expected), result.explanation].filter(Boolean).join(" ");
  return (
    <p role="status" className={`type-body-s ${result.correct ? "text-[var(--success-text)]" : "text-danger"}`}>
      {text}
    </p>
  );
}

function QuestionTitle({ index, q, id, copy }: { index: number; q: Question; id: string; copy: AcademyCopy["lesson"] }) {
  return (
    <h3 id={id} className="type-label-s text-fg md:text-[15px]">
      {index + 1} · {copy.questionTypes[q.type]} · {q.prompt}
    </h3>
  );
}

function ChoiceItem({ index, q, result, submit, onRetry, copy }: { index: number; q: ChoiceQuestion; result: AnswerResult | null; submit: Submit; onRetry: () => void; copy: AcademyCopy["lesson"] }) {
  const [busy, setBusy] = useState(false);
  const titleId = `q-${q.id}`;
  const pick = async (optionId: string) => {
    if (result || busy) return;
    setBusy(true);
    try {
      await submit(q.id, optionId);
    } finally {
      setBusy(false);
    }
  };
  return (
    <fieldset className="flex flex-col gap-3" aria-labelledby={titleId} aria-busy={busy || undefined}>
      <QuestionTitle index={index} q={q} id={titleId} copy={copy} />
      <ul className="flex flex-col gap-2.5">
        {q.options.map((o) => {
          const chosen = result?.answer === o.id;
          const isCorrect = result && (result.correct_answer === o.id || (chosen && result.correct));
          const state = !result ? "idle" : isCorrect ? "correct" : chosen ? "wrong" : "muted";
          return (
            <li key={o.id}>
              <button
                type="button"
                onClick={() => pick(o.id)}
                disabled={Boolean(result) || busy}
                aria-pressed={chosen}
                className={`type-body-s flex w-full items-center gap-3 rounded-lg border px-3 py-3 text-left transition-colors md:px-4 ${
                  state === "correct"
                    ? "border-success/70 bg-success/10 text-fg"
                    : state === "wrong"
                      ? "border-danger/70 bg-danger/10 text-fg"
                      : state === "muted"
                        ? "border-line-subtle bg-bg text-soft"
                        : "border-line-subtle bg-bg text-fg hover:border-accent"
                } disabled:cursor-default`}
              >
                {state === "correct" ? (
                  <CheckCircleIcon size={16} className="text-success" />
                ) : state === "wrong" ? (
                  <AlertCircleIcon size={16} className="text-danger" />
                ) : (
                  <FileTextIcon size={16} className="text-soft" />
                )}
                {o.text}
                {state === "correct" && <span className="sr-only">{copy.correctOptionSr}</span>}
                {state === "wrong" && <span className="sr-only">{copy.wrongOptionSr}</span>}
              </button>
            </li>
          );
        })}
      </ul>
      {result && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Feedback result={result} copy={copy} />
          {!result.correct && (
            <Button variant="ghost" size="s" onClick={onRetry}>
              {copy.retryQuestion}
            </Button>
          )}
        </div>
      )}
    </fieldset>
  );
}

function MultiChoiceItem({
  index,
  q,
  result,
  submit,
  onRetry,
  copy,
}: {
  index: number;
  q: MultiChoiceQuestion;
  result: AnswerResult | null;
  submit: Submit;
  onRetry: () => void;
  copy: AcademyCopy["lesson"];
}) {
  const [selected, setSelected] = useState<string[]>(() => (Array.isArray(result?.answer) ? result.answer : []));
  const [busy, setBusy] = useState(false);
  const titleId = `q-${q.id}`;
  const active = result && Array.isArray(result.answer) ? result.answer : selected;
  const expectedSet = new Set(Array.isArray(result?.correct_answer) ? result.correct_answer : []);

  const toggle = (optionId: string) => {
    if (result || busy) return;
    setSelected((prev) => (prev.includes(optionId) ? prev.filter((x) => x !== optionId) : [...prev, optionId]));
  };

  const onCheck = async () => {
    if (result || busy || selected.length === 0) return;
    setBusy(true);
    try {
      await submit(q.id, selected);
    } finally {
      setBusy(false);
    }
  };

  return (
    <fieldset className="flex flex-col gap-3" aria-labelledby={titleId} aria-busy={busy || undefined}>
      <div className="flex flex-col gap-1">
        <QuestionTitle index={index} q={q} id={titleId} copy={copy} />
        <p className="type-micro text-dim">{copy.selectMultipleHint}</p>
      </div>
      <ul className="flex flex-col gap-2.5">
        {q.options.map((o) => {
          const chosen = active.includes(o.id);
          const isCorrect = Boolean(result && (expectedSet.has(o.id) || (chosen && result.correct)));
          const isWrong = Boolean(result && chosen && !result.correct && !expectedSet.has(o.id));
          const state = !result ? (chosen ? "selected" : "idle") : isCorrect ? "correct" : isWrong ? "wrong" : "muted";
          return (
            <li key={o.id}>
              <button
                type="button"
                onClick={() => toggle(o.id)}
                disabled={Boolean(result) || busy}
                aria-pressed={chosen}
                className={`type-body-s flex w-full items-center gap-3 rounded-lg border px-3 py-3 text-left transition-colors md:px-4 ${
                  state === "correct"
                    ? "border-success/70 bg-success/10 text-fg"
                    : state === "wrong"
                      ? "border-danger/70 bg-danger/10 text-fg"
                      : state === "selected"
                        ? "border-blue-hover bg-surface-hover text-fg"
                        : state === "muted"
                          ? "border-line-subtle bg-bg text-soft"
                          : "border-line-subtle bg-bg text-fg hover:border-accent"
                } disabled:cursor-default`}
              >
                {state === "correct" ? (
                  <CheckCircleIcon size={16} className="shrink-0 text-success" />
                ) : state === "wrong" ? (
                  <AlertCircleIcon size={16} className="shrink-0 text-danger" />
                ) : (
                  <span
                    aria-hidden="true"
                    className={`flex size-4 shrink-0 items-center justify-center rounded-[4px] border ${
                      chosen ? "border-blue-hover bg-blue text-fg" : "border-line bg-raised text-transparent"
                    }`}
                  >
                    <CheckIcon size={11} />
                  </span>
                )}
                <span>{o.text}</span>
                {state === "correct" && <span className="sr-only">{copy.correctOptionSr}</span>}
                {state === "wrong" && <span className="sr-only">{copy.wrongOptionSr}</span>}
              </button>
            </li>
          );
        })}
      </ul>
      {!result ? (
        <div>
          <Button type="button" variant="secondary" size="s" disabled={selected.length === 0 || busy} onClick={() => void onCheck()}>
            {copy.checkAnswer}
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Feedback result={result} copy={copy} />
          {!result.correct && (
            <Button
              variant="ghost"
              size="s"
              onClick={() => {
                setSelected([]);
                onRetry();
              }}
            >
              {copy.retryQuestion}
            </Button>
          )}
        </div>
      )}
    </fieldset>
  );
}

function TextItem({ index, q, result, submit, onRetry, copy }: { index: number; q: TextQuestion; result: AnswerResult | null; submit: Submit; onRetry: () => void; copy: AcademyCopy["lesson"] }) {
  const [value, setValue] = useState(typeof result?.answer === "string" ? result.answer : "");
  const [busy, setBusy] = useState(false);
  const titleId = `q-${q.id}`;
  const inputId = `q-${q.id}-input`;
  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!value.trim() || busy) return;
    setBusy(true);
    try {
      await submit(q.id, value);
    } finally {
      setBusy(false);
    }
  };
  const border = !result
    ? "border-line focus:border-accent focus:shadow-[0_0_0_2px_#02040b,0_0_0_4px_var(--yellow)]"
    : result.correct
      ? "border-success/70"
      : "border-danger/70";
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-2" aria-labelledby={titleId}>
      <QuestionTitle index={index} q={q} id={titleId} copy={copy} />
      <label htmlFor={inputId} className="type-body-s text-soft">
        {copy.yourAnswer}
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          id={inputId}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          readOnly={Boolean(result)}
          maxLength={200}
          autoComplete="off"
          spellCheck={false}
          aria-invalid={result ? !result.correct : undefined}
          className={`type-body-m h-[46px] w-full min-w-0 rounded-md sm:flex-1 border bg-raised px-[14px] text-fg outline-none placeholder:text-dim ${border}`}
          placeholder={copy.enterAnswer}
        />
        {!result ? (
          <Button type="submit" variant="secondary" size="s" disabled={!value.trim() || busy}>
            {copy.checkAnswer}
          </Button>
        ) : (
          !result.correct && (
            <Button
              variant="ghost"
              size="s"
              onClick={() => {
                setValue("");
                onRetry();
              }}
            >
              {copy.retryQuestion}
            </Button>
          )
        )}
      </div>
      {result && (
        <Feedback
          result={result}
          expected={result.correct ? null : Array.isArray(result.correct_answer) ? result.correct_answer.join(", ") : result.correct_answer}
          copy={copy}
        />
      )}
    </form>
  );
}

function CodeItem({ index, q, lessonId, result, copy }: { index: number; q: CodeQuestion; lessonId: string; result: AnswerResult | null; copy: AcademyCopy["lesson"] }) {
  const href = q.playground_url ?? `/playground?lesson=${encodeURIComponent(lessonId)}&q=${encodeURIComponent(q.id)}`;
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-line-subtle bg-bg p-3 sm:flex-row sm:items-center md:p-4">
      <CodeIcon size={18} className="text-[var(--link)] max-sm:hidden" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="type-label-s text-fg">
          {index + 1} · {copy.questionTypes.code} · {q.prompt}
        </p>
        {result?.correct ? (
          <p className="type-micro flex items-center gap-1.5 text-[var(--success-text)]">
            <CheckCircleIcon size={14} />
            {copy.submitted}{result.answer ? ` · ${result.answer}` : ""}
          </p>
        ) : (
          <p className="type-micro text-dim">
            {copy.openInPlayground}{q.test_count ? ` · ${copy.testCases(q.test_count)}` : ""}
          </p>
        )}
      </div>
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={buttonClass("secondary", "s", "shrink-0")}
        aria-label={copy.openPlaygroundAria(q.prompt)}
      >
        {copy.openPlayground}
        <ExternalLinkIcon size={14} />
      </a>
    </div>
  );
}

/**
 * Figma "Câu hỏi cuối bài": multiple choice (right/wrong + explanation), fill-in (checked by the
 * server after trimming and ignoring case) and code exercises that open the Playground.
 */
export function LessonQuestions({
  lessonId,
  questions,
  initialAnswers,
  className = "",
  grade,
}: {
  lessonId: string;
  questions: Question[];
  initialAnswers: AnswerResult[];
  className?: string;
  /**
   * Grades in the browser instead of POST /lessons/:id/answers. Only the Admin preview ("Xem như học
   * viên") passes it, with answer keys from the admin API; learner pages always ask the server.
   */
  grade?: (questionId: string, answer: string | string[]) => AnswerResult;
}) {
  const { locale } = useLocale();
  const copy = getAcademyCopy(locale).lesson;
  const [answers, setAnswers] = useState<Record<string, AnswerResult>>(() =>
    Object.fromEntries(initialAnswers.map((a) => [a.question_id, a])),
  );
  const [error, setError] = useState<string | null>(null);

  if (questions.length === 0) return null;

  const submit: Submit = async (questionId, answer) => {
    setError(null);
    if (grade) {
      setAnswers((a) => ({ ...a, [questionId]: grade(questionId, answer) }));
      return;
    }
    try {
      const raw = await apiFetch<unknown>(LESSON_PATHS.answers(lessonId), {
        method: "POST",
        body: JSON.stringify({ question_id: questionId, answer }),
      });
      const result = parseAnswerResult(raw);
      if (!result) throw new Error("bad");
      setAnswers((a) => ({ ...a, [questionId]: result }));
    } catch {
      setError(copy.submitAnswerError);
    }
  };
  const retry = (questionId: string) =>
    setAnswers((a) => {
      const next = { ...a };
      delete next[questionId];
      return next;
    });

  const graded = questions.filter((q) => q.type !== "code");
  const right = graded.filter((q) => answers[q.id]?.correct).length;

  return (
    <section
      id="cau-hoi"
      aria-labelledby="cau-hoi-title"
      className={`flex scroll-mt-24 flex-col gap-5 rounded-xl border border-line-subtle bg-surface p-4 md:gap-6 md:p-6 ${className}`}
    >
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="cau-hoi-title" className="type-h4 text-fg">
          {copy.questionsHeading}
        </h2>
        {graded.length > 0 && (
          <p className="type-micro shrink-0 text-[var(--accent-text)]">
            {copy.correctCount(right, graded.length)}
          </p>
        )}
      </div>
      {questions.map((q, i) =>
        q.type === "choice" ? (
          <ChoiceItem key={q.id} index={i} q={q} result={answers[q.id] ?? null} submit={submit} onRetry={() => retry(q.id)} copy={copy} />
        ) : q.type === "multi_choice" ? (
          <MultiChoiceItem key={q.id} index={i} q={q} result={answers[q.id] ?? null} submit={submit} onRetry={() => retry(q.id)} copy={copy} />
        ) : q.type === "text" ? (
          <TextItem key={q.id} index={i} q={q} result={answers[q.id] ?? null} submit={submit} onRetry={() => retry(q.id)} copy={copy} />
        ) : q.type === "code" ? (
          <CodeItem key={q.id} index={i} q={q} lessonId={lessonId} result={answers[q.id] ?? null} copy={copy} />
        ) : null,
      )}
      {error && (
        <p role="alert" className="type-body-s text-danger">
          {error}
        </p>
      )}
    </section>
  );
}
