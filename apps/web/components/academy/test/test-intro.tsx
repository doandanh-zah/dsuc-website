"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ArrowLeftIcon, ArrowRightIcon, CheckCircleIcon, ClockIcon } from "@/components/ui/icons";
import { formatClock, startState, type TestInfo } from "@/lib/academy/test";

function Stat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="flex min-w-0 flex-col gap-2 rounded-lg border border-line-subtle bg-bg px-4 py-3 md:py-4">
      <span className="type-micro text-dim">{label}</span>
      <span className={`font-display text-[32px] leading-none font-bold md:text-[44px] ${accent ? "text-accent" : "text-fg"}`}>{value}</span>
    </div>
  );
}

const NOTES = [
  "Đồng hồ chạy ngay khi bấm Bắt đầu, không tạm dừng được.",
  "Hết giờ hệ thống tự nộp những câu đã làm.",
  "Có thể đánh dấu câu để xem lại trước khi nộp.",
  "Rời trang vẫn giữ đáp án, đồng hồ vẫn chạy.",
];

/** Figma "Bài test · Bắt đầu" (84:3538 / 84:3611). */
export function TestIntro({
  info,
  now,
  busy,
  error,
  onStart,
  onShowResult,
}: {
  info: TestInfo;
  now: number;
  busy: boolean;
  error: string | null;
  onStart: () => void;
  onShowResult: () => void;
}) {
  const state = startState(info, now);
  const nextNumber = Math.min(info.max_attempts, info.attempts_used + (state.kind === "resume" ? 0 : 1));
  const courseHref = `/academy/${encodeURIComponent(info.course_slug)}`;
  const last = info.last_result;

  return (
    <div className="relative mx-auto w-full max-w-[720px] rounded-2xl border border-line bg-surface p-5 shadow-glow-blue-m md:p-10">
      <div className="flex flex-col gap-5 md:gap-6">
        <Link href={courseHref} className="type-micro inline-flex items-center gap-1.5 self-start text-dim transition-colors hover:text-fg">
          <ArrowLeftIcon size={14} />
          {info.course_title} · Chương {info.chapter.number}
        </Link>
        <h1 className="type-display-m text-fg">{info.title}</h1>
        {info.description && <p className="type-body-m text-soft">{info.description}</p>}

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Số câu" value={String(info.question_count)} />
          <Stat label="Phút" value={String(info.time_limit_minutes)} />
          <Stat label="Điểm đạt" value={`${info.pass_percent}%`} accent />
          <Stat label="Lượt làm" value={`${nextNumber}/${info.max_attempts}`} />
        </div>

        {last && (
          <div className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 ${last.passed ? "border-success/50" : "border-danger/50"}`}>
            <p className="type-body-s text-soft">
              Lượt {last.attempt_number}:{" "}
              <span className={last.passed ? "text-[var(--success-text)]" : "text-danger"}>
                {last.percent}% · {last.passed ? "Đạt" : "Chưa đạt"}
              </span>{" "}
              ({last.score} / {last.total} câu đúng)
            </p>
            <Button variant="ghost" size="s" onClick={onShowResult}>
              Xem kết quả
            </Button>
          </div>
        )}

        <section aria-labelledby="test-notes" className="flex flex-col gap-3 rounded-lg border border-line-subtle bg-bg p-4">
          <h2 id="test-notes" className="type-label-s text-fg">
            Lưu ý
          </h2>
          <ul className="flex flex-col gap-2">
            {NOTES.map((n) => (
              <li key={n} className="type-body-s flex items-start gap-2.5 text-soft">
                <CheckCircleIcon size={16} className="mt-0.5 text-accent" />
                {n}
              </li>
            ))}
          </ul>
        </section>

        {error && (
          <p role="alert" className="type-body-s text-danger">
            {error}
          </p>
        )}

        <div className="flex flex-col-reverse gap-4 md:flex-row md:items-center md:justify-between">
          <p className="type-micro text-dim">
            Đạt → {info.is_final ? "nhận chứng chỉ khoá học." : `mở chương ${info.chapter.number + 1}.`}
          </p>
          {state.kind === "exhausted" ? (
            <p className="type-body-s rounded-lg border border-[var(--warning)]/60 bg-[var(--warning-bg)] px-4 py-3 text-fg">
              Đã hết {info.max_attempts} lượt. Nhờ mentor mở lại.
            </p>
          ) : state.kind === "cooldown" ? (
            <Button variant="secondary" disabled>
              <ClockIcon size={16} />
              Làm lại sau {formatClock((Date.parse(state.until) - now) / 1000)}
            </Button>
          ) : (
            <Button onClick={onStart} disabled={busy} className="max-md:w-full">
              {state.kind === "resume" ? "Tiếp tục làm bài" : info.passed ? "Làm lại để cải thiện" : "Bắt đầu làm bài"}
              <ArrowRightIcon size={16} />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
