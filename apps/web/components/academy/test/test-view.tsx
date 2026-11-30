"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { TestIntro } from "@/components/academy/test/test-intro";
import { TestResultView } from "@/components/academy/test/test-result";
import { TestRunner } from "@/components/academy/test/test-runner";
import { ApplyButton } from "@/components/site/apply-button";
import { Button, buttonClass } from "@/components/ui/button";
import { LockIcon } from "@/components/ui/icons";
import { TEST_PATHS, parseAttempt, parseTestInfo, parseTestResult, type Attempt, type TestResult } from "@/lib/academy/test";
import { ApiError, apiFetch } from "@/lib/api/client";
import { useApiData } from "@/lib/api/use-api-data";
import { getAcademyCopy, useLocale } from "@/lib/i18n";

type Phase = { kind: "intro" } | { kind: "running"; attempt: Attempt } | { kind: "result"; result: TestResult };

function Message({ title, text, courseSlug, retry, locked, apply }: { title: string; text: string; courseSlug: string; retry?: () => void; locked?: boolean; apply?: boolean }) {
  const { locale } = useLocale();
  const copy = getAcademyCopy(locale);

  return (
    <div className="mx-auto flex max-w-[640px] flex-col items-start gap-3 rounded-xl border border-line-subtle bg-surface p-6 md:p-8">
      {locked && <LockIcon size={22} className={apply ? "text-[var(--warning)]" : "text-dim"} />}
      <h1 className="type-h4 text-fg">{title}</h1>
      <p className="type-body-s text-soft">{text}</p>
      <div className="flex flex-wrap items-center gap-3">
        {apply && <ApplyButton fullLabel size="s" />}
        {retry && (
          <Button variant="secondary" size="s" onClick={retry}>
            {copy.lesson.retry}
          </Button>
        )}
        <Link href={`/academy/${encodeURIComponent(courseSlug)}`} className={buttonClass("ghost", "s")}>
          {copy.lesson.backToCoursePage}
        </Link>
      </div>
    </div>
  );
}

function startError(e: unknown, t: ReturnType<typeof getAcademyCopy>["test"]): string {
  if (e instanceof ApiError && e.code === "no_attempts_left") return t.errorNoAttempts;
  if (e instanceof ApiError && e.code === "cooldown") return t.errorCooldown;
  return t.errorStart;
}

/** Chapter test: intro → focus-mode runner → result. */
export function TestView({ courseSlug, testId }: { courseSlug: string; testId: string }) {
  const { locale } = useLocale();
  const t = getAcademyCopy(locale).test;
  const [rev, setRev] = useState(0);
  const { data: info, loading, error } = useApiData(TEST_PATHS.test(testId), parseTestInfo, true, rev);
  const [phase, setPhase] = useState<Phase>({ kind: "intro" });
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  // Countdowns on the intro and result screens (cooldown before the next attempt).
  useEffect(() => {
    if (phase.kind === "running") return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [phase.kind]);

  const refresh = useCallback(() => setRev((n) => n + 1), []);

  const start = async () => {
    if (!info) return;
    setBusy(true);
    setActionError(null);
    try {
      const raw = info.open_attempt_id
        ? await apiFetch<unknown>(TEST_PATHS.attempt(info.open_attempt_id))
        : await apiFetch<unknown>(TEST_PATHS.start(info.id), { method: "POST" });
      const attempt = parseAttempt(raw);
      if (!attempt) throw new Error("bad attempt");
      setPhase({ kind: "running", attempt });
    } catch (e) {
      setActionError(startError(e, t));
      refresh();
    } finally {
      setBusy(false);
    }
  };

  const submit = useCallback(
    async (attempt: Attempt) => {
      const result = parseTestResult(await apiFetch<unknown>(TEST_PATHS.submit(attempt.id), { method: "POST" }));
      if (!result) throw new Error("bad result");
      setPhase({ kind: "result", result });
      refresh();
      window.scrollTo({ top: 0 });
    },
    [refresh],
  );

  if (error instanceof ApiError && error.status === 403) {
    if (error.code === "members_only") {
      return <Message locked apply title={t.memberOnlyTitle} text={t.memberOnlyBody} courseSlug={courseSlug} />;
    }
    return <Message locked title={t.lockedTitle} text={error.message || t.lockedFallback} courseSlug={courseSlug} />;
  }
  if (error instanceof ApiError && error.status === 404) {
    return <Message title={t.notFoundTitle} text={t.notFoundBody} courseSlug={courseSlug} />;
  }
  if (loading && !info) {
    return <div aria-busy="true" aria-label={t.loadingAria} className="mx-auto h-[520px] w-full max-w-[720px] animate-pulse rounded-2xl bg-skeleton" />;
  }
  if (error || !info) return <Message title={t.loadErrorTitle} text={t.loadErrorBody} courseSlug={courseSlug} retry={refresh} />;
  if (info.course_slug !== courseSlug) {
    return <Message title={t.notFoundTitle} text={t.wrongCourseBody} courseSlug={courseSlug} />;
  }

  if (phase.kind === "running") {
    return (
      <TestRunner
        info={info}
        attempt={phase.attempt}
        onExit={() => {
          setPhase({ kind: "intro" });
          refresh();
        }}
        onSubmit={() => submit(phase.attempt)}
      />
    );
  }
  if (phase.kind === "result") {
    return <TestResultView info={info} result={phase.result} now={now} onRetry={start} busy={busy} />;
  }
  return (
    <TestIntro
      info={info}
      now={now}
      busy={busy}
      error={actionError}
      onStart={start}
      onShowResult={() => info.last_result && setPhase({ kind: "result", result: info.last_result })}
    />
  );
}
