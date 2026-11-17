"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { TestIntro } from "@/components/academy/test/test-intro";
import { TestResultView } from "@/components/academy/test/test-result";
import { TestRunner } from "@/components/academy/test/test-runner";
import { Button, buttonClass } from "@/components/ui/button";
import { LockIcon } from "@/components/ui/icons";
import { TEST_PATHS, parseAttempt, parseTestInfo, parseTestResult, type Attempt, type TestResult } from "@/lib/academy/test";
import { ApiError, apiFetch } from "@/lib/api/client";
import { useApiData } from "@/lib/api/use-api-data";

type Phase = { kind: "intro" } | { kind: "running"; attempt: Attempt } | { kind: "result"; result: TestResult };

function Message({ title, text, courseSlug, retry, locked }: { title: string; text: string; courseSlug: string; retry?: () => void; locked?: boolean }) {
  return (
    <div className="mx-auto flex max-w-[640px] flex-col items-start gap-3 rounded-xl border border-line-subtle bg-surface p-6 md:p-8">
      {locked && <LockIcon size={22} className="text-dim" />}
      <h1 className="type-h4 text-fg">{title}</h1>
      <p className="type-body-s text-soft">{text}</p>
      <div className="flex flex-wrap gap-3">
        {retry && (
          <Button variant="secondary" size="s" onClick={retry}>
            Thử lại
          </Button>
        )}
        <Link href={`/academy/${encodeURIComponent(courseSlug)}`} className={buttonClass("ghost", "s")}>
          Về trang khoá
        </Link>
      </div>
    </div>
  );
}

function startError(e: unknown): string {
  if (e instanceof ApiError && e.code === "no_attempts_left") return "Đã hết lượt làm. Nhờ mentor mở lại.";
  if (e instanceof ApiError && e.code === "cooldown") return "Chưa tới giờ làm lượt tiếp.";
  return "Không bắt đầu được. Kiểm tra kết nối rồi thử lại.";
}

/** Chapter test: intro → focus-mode runner → result. */
export function TestView({ courseSlug, testId }: { courseSlug: string; testId: string }) {
  const [rev, setRev] = useState(0);
  const { data: info, loading, error } = useApiData(`${TEST_PATHS.test(testId)}${rev ? `?r=${rev}` : ""}`, parseTestInfo);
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
      setActionError(startError(e));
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
    return <Message locked title="Bài test chưa mở" text={error.message || "Hoàn thành chương trước để mở bài test."} courseSlug={courseSlug} />;
  }
  if (error instanceof ApiError && error.status === 404) {
    return <Message title="Không tìm thấy bài test" text="Bài test này không tồn tại hoặc đã bị gỡ." courseSlug={courseSlug} />;
  }
  if (loading && !info) {
    return <div aria-busy="true" aria-label="Đang tải bài test" className="mx-auto h-[520px] w-full max-w-[720px] animate-pulse rounded-2xl bg-skeleton" />;
  }
  if (error || !info) return <Message title="Không tải được bài test" text="Kiểm tra kết nối rồi thử lại." courseSlug={courseSlug} retry={refresh} />;
  if (info.course_slug !== courseSlug) {
    return <Message title="Không tìm thấy bài test" text="Bài test này không thuộc khoá đang mở." courseSlug={courseSlug} />;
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
