"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { ApplyButton } from "@/components/site/apply-button";
import { Button, buttonClass } from "@/components/ui/button";
import { ApiError } from "@/lib/api/errors";
import { useApiData } from "@/lib/api/use-api-data";
import { getAcademyCopy, useLocale } from "@/lib/i18n";
import { EXERCISE_PATHS, parseExercise } from "@/lib/playground/exercise";

// Real execution stays closed until trusted grading and deployed programs/tests are approved.
// Keep the simulated editor and chain out of production bundles.
const DevelopmentPlayground = process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_API_MOCK === "1"
  ? dynamic(() => import("./playground-editor").then((module) => module.Playground), { loading: LoadingShell })
  : null;

const parse = (raw: unknown) => parseExercise(raw);

export function PlaygroundView() {
  const { locale } = useLocale();
  const copy = getAcademyCopy(locale);
  const p = copy.playground;
  const params = useSearchParams();
  const id = params.get("exercise")?.trim() ?? "";
  const { data, loading, error } = useApiData(EXERCISE_PATHS.exercise(id || "_"), parse, id !== "");

  if (!id) return <Message title={p.noExerciseTitle} body={p.noExerciseBody} />;
  if (loading) return <LoadingShell />;
  if (error instanceof ApiError && error.status === 404) {
    return <Message title={p.notFoundTitle} body={p.notFoundBody} />;
  }
  if (error instanceof ApiError && error.status === 403) {
    if (error.code === "members_only") {
      return <Message title={p.memberOnlyTitle} body={p.memberOnlyBody} action={<ApplyButton fullLabel size="s" />} />;
    }
    return <Message title={p.lockedTitle} body={error.message || p.lockedFallback} />;
  }
  if (error || !data) {
    return (
      <Message
        title={p.loadErrorTitle}
        body={error?.message ?? p.invalidDataBody}
        action={
          <Button variant="secondary" size="s" onClick={() => window.location.reload()}>
            {copy.lesson.retry}
          </Button>
        }
      />
    );
  }
  if (DevelopmentPlayground) return <DevelopmentPlayground key={data.id} exercise={data} />;
  return <Message title={p.notReadyTitle} body={p.notReadyBody} />;
}

function Message({ title, body, action }: { title: string; body: string; action?: React.ReactNode }) {
  const { locale } = useLocale();
  const copy = getAcademyCopy(locale);

  return (
    <main className="flex flex-1 items-center justify-center px-4 py-20">
      <div className="flex max-w-[480px] flex-col items-start gap-3 rounded-xl border border-line-subtle bg-surface p-6 md:p-8">
        <p className="type-micro text-[var(--accent-text)]">Playground</p>
        <h1 className="type-h4 text-fg">{title}</h1>
        <p className="type-body-s text-soft">{body}</p>
        <div className="flex gap-2">
          {action}
          <Link href="/academy" className={buttonClass("ghost", "s")}>
            {copy.lesson.backToAcademy}
          </Link>
        </div>
      </div>
    </main>
  );
}

function LoadingShell() {
  const { locale } = useLocale();
  const p = getAcademyCopy(locale).playground;

  return (
    <main aria-busy="true" aria-label={p.loadingAria} className="flex h-dvh flex-col">
      <div className="h-16 border-b border-line-subtle" />
      <div className="grid flex-1 gap-4 p-4 lg:grid-cols-[220px_1fr_320px]">
        {[0, 1, 2].map((i) => (
          <div key={i} className={`animate-pulse rounded-lg bg-skeleton motion-reduce:animate-none ${i === 1 ? "" : "max-lg:hidden"}`} />
        ))}
      </div>
    </main>
  );
}
