"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { Button, buttonClass } from "@/components/ui/button";
import { ApiError } from "@/lib/api/errors";
import { useApiData } from "@/lib/api/use-api-data";
import { EXERCISE_PATHS, parseExercise } from "@/lib/playground/exercise";

// Real execution stays closed until trusted grading and deployed programs/tests are approved.
// Keep the simulated editor and chain out of production bundles.
const DevelopmentPlayground = process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_API_MOCK === "1"
  ? dynamic(() => import("./playground-editor").then((module) => module.Playground), { loading: LoadingShell })
  : null;

const parse = (raw: unknown) => parseExercise(raw);

export function PlaygroundView() {
  const params = useSearchParams();
  const id = params.get("exercise")?.trim() ?? "";
  const { data, loading, error } = useApiData(EXERCISE_PATHS.exercise(id || "_"), parse, id !== "");

  if (!id) return <Message title="Chưa chọn bài tập" body="Mở Playground từ câu hỏi “bài code” ở cuối bài học." />;
  if (loading) return <LoadingShell />;
  if (error instanceof ApiError && error.status === 404) {
    return <Message title="Không tìm thấy bài tập" body="Bài tập này không tồn tại hoặc đã bị gỡ." />;
  }
  if (error instanceof ApiError && error.status === 403) {
    return <Message title="Bài tập chưa mở" body={error.message || "Hoàn thành các bài trước để mở bài tập này."} />;
  }
  if (error || !data) {
    return (
      <Message
        title="Không tải được bài tập"
        body={error?.message ?? "Dữ liệu bài tập không hợp lệ."}
        action={
          <Button variant="secondary" size="s" onClick={() => window.location.reload()}>
            Thử lại
          </Button>
        }
      />
    );
  }
  if (DevelopmentPlayground) return <DevelopmentPlayground key={data.id} exercise={data} />;
  return <Message title="Playground chưa sẵn sàng" body="Bài tập chưa được mở để chạy và chấm. Bạn có thể tiếp tục học trong Academy." />;
}

function Message({ title, body, action }: { title: string; body: string; action?: React.ReactNode }) {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-20">
      <div className="flex max-w-[480px] flex-col items-start gap-3 rounded-xl border border-line-subtle bg-surface p-6 md:p-8">
        <p className="type-micro text-[var(--accent-text)]">Playground</p>
        <h1 className="type-h4 text-fg">{title}</h1>
        <p className="type-body-s text-soft">{body}</p>
        <div className="flex gap-2">
          {action}
          <Link href="/academy" className={buttonClass("ghost", "s")}>
            Về Academy
          </Link>
        </div>
      </div>
    </main>
  );
}

function LoadingShell() {
  return (
    <main aria-busy="true" aria-label="Đang tải Playground" className="flex h-dvh flex-col">
      <div className="h-16 border-b border-line-subtle" />
      <div className="grid flex-1 gap-4 p-4 lg:grid-cols-[220px_1fr_320px]">
        {[0, 1, 2].map((i) => (
          <div key={i} className={`animate-pulse rounded-lg bg-skeleton motion-reduce:animate-none ${i === 1 ? "" : "max-lg:hidden"}`} />
        ))}
      </div>
    </main>
  );
}
