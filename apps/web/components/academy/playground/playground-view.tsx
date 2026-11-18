"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Logo } from "@/components/site/logo";
import { Button, buttonClass } from "@/components/ui/button";
import { ArrowLeftIcon, CloseIcon, DownloadIcon, InfoIcon, PlayIcon, TrashIcon, WalletIcon } from "@/components/ui/icons";
import { ApiError } from "@/lib/api/errors";
import { useApiData } from "@/lib/api/use-api-data";
import { formatSol } from "@/lib/playground/chain";
import { EXERCISE_PATHS, parseExercise, type Exercise } from "@/lib/playground/exercise";
import { shortAddress } from "@/lib/playground/wallet";
import { CodeEditor } from "./code-editor";
import {
  ConfirmDialog,
  Description,
  DevnetChip,
  EditorTabs,
  FileTree,
  Hints,
  ReadonlyBanner,
  Spinner,
  SubmitBlock,
  Terminal,
  TestList,
  TestPanel,
  TestProgress,
  TxPanel,
  WalletCard,
  fileName,
} from "./playground-parts";
import { usePlayground, type PlaygroundState } from "./use-playground";

// Academy Playground (Figma 94:1618 desktop, 94:1846 mobile; updated by the owner's decision:
// TypeScript client + tests against a program already deployed on devnet, no Build/Deploy).

const DESKTOP_QUERY = "(min-width: 1024px)";

function useIsDesktop(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(DESKTOP_QUERY);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia(DESKTOP_QUERY).matches,
    () => true,
  );
}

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
  return <Playground exercise={data} />;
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

function crumb(ex: Exercise): string {
  return ex.chapter ? `Chương ${ex.chapter.number} · ${ex.title}` : ex.title;
}

function lessonHref(ex: Exercise): string {
  return ex.course_slug && ex.lesson ? `/academy/${ex.course_slug}/${ex.lesson.id}` : "/academy";
}

function Playground({ exercise }: { exercise: Exercise }) {
  const pg = usePlayground(exercise);
  const desktop = useIsDesktop();
  const [confirm, setConfirm] = useState<"reset" | "wallet" | null>(null);

  useEffect(() => {
    document.title = `${exercise.title} · Playground · DSUC`;
  }, [exercise.title]);

  const dialogs = (
    <>
      <ConfirmDialog
        open={confirm === "reset"}
        title="Khôi phục file mẫu?"
        body="Mọi thay đổi trong client/ và tests/ sẽ mất, các file trở về như lúc đầu."
        action="Khôi phục"
        onConfirm={pg.resetFiles}
        onClose={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={confirm === "wallet"}
        title="Tạo ví playground mới?"
        body="Ví hiện tại và SOL devnet trong đó sẽ bị bỏ. Ví mới chưa có SOL, cần airdrop lại."
        action="Tạo ví mới"
        onConfirm={() => void pg.wallet.newWallet()}
        onClose={() => setConfirm(null)}
      />
    </>
  );

  return desktop ? (
    <DesktopPlayground pg={pg} onReset={() => setConfirm("reset")} onNewWallet={() => setConfirm("wallet")}>
      {dialogs}
    </DesktopPlayground>
  ) : (
    <MobilePlayground pg={pg} onNewWallet={() => setConfirm("wallet")}>
      {dialogs}
    </MobilePlayground>
  );
}

function WalletChip({ pg }: { pg: PlaygroundState }) {
  const w = pg.wallet;
  return (
    <span
      className="type-code inline-flex items-center gap-2 rounded-full border border-line px-3 py-[6px] text-[13px] text-soft"
      title={`Ví playground (devnet, không phải ví thật của bạn)${w.address ? `: ${w.address}` : ""}`}
    >
      <WalletIcon size={14} className="text-dim" />
      <span className="sr-only">Ví playground (devnet, không phải ví thật của bạn):</span>
      {w.address ? shortAddress(w.address) : "…"}
      <span aria-hidden="true">·</span>
      <span className="text-fg">{w.balance === null ? "…" : `${formatSol(w.balance)} SOL`}</span>
    </span>
  );
}

function RunButtons({ pg, size = "s" }: { pg: PlaygroundState; size?: "s" | "m" }) {
  const testPrimary = !(pg.allPassed && !pg.stale && !pg.submission);
  if (pg.running === "test" || pg.running === "start") {
    return (
      <Button variant="secondary" size={size} onClick={pg.stop}>
        <Spinner />
        {pg.running === "test" ? "Đang test" : "Đang chạy"} · Dừng
        <CloseIcon size={14} />
      </Button>
    );
  }
  return (
    <>
      <Button variant="secondary" size={size} onClick={() => void pg.runClient()} disabled={pg.running !== null}>
        Chạy
        <PlayIcon size={14} />
      </Button>
      <Button variant={testPrimary ? "primary" : "secondary"} size={size} onClick={() => void pg.runTests()} disabled={pg.running !== null}>
        Test
        <PlayIcon size={14} />
      </Button>
    </>
  );
}

function DesktopPlayground({
  pg,
  onReset,
  onNewWallet,
  children,
}: {
  pg: PlaygroundState;
  onReset: () => void;
  onNewWallet: () => void;
  children: React.ReactNode;
}) {
  const ex = pg.exercise;
  const file = ex.files.find((f) => f.path === pg.active) ?? ex.files[0];
  const [tab, setTab] = useState<"terminal" | "tests" | "txs">("terminal");

  return (
    <div className="flex h-dvh min-h-[600px] flex-col overflow-hidden bg-bg">
      <header className="flex h-16 shrink-0 items-center gap-4 border-b border-line-subtle px-4 xl:px-6">
        <Logo />
        <p className="flex min-w-0 items-baseline gap-2 truncate">
          <span className="type-label-s text-fg">Playground</span>
          <a href={lessonHref(ex)} className="type-body-s truncate text-dim hover:text-soft">
            / {crumb(ex)}
          </a>
        </p>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <RunButtons pg={pg} />
          <DevnetChip className="ml-1" />
          <WalletChip pg={pg} />
          <Button
            variant="ghost"
            size="s"
            onClick={pg.wallet.requestAirdrop}
            disabled={!pg.wallet.address || pg.running !== null}
            aria-label="Airdrop 1 SOL devnet cho ví playground"
          >
            {pg.running === "airdrop" ? <Spinner /> : <DownloadIcon size={14} />}
            Airdrop
          </Button>
        </div>
      </header>

      <main className="grid min-h-0 flex-1 grid-cols-[200px_minmax(0,1fr)_300px] xl:grid-cols-[220px_minmax(0,1fr)_340px]">
        <aside className="flex min-h-0 flex-col border-r border-line-subtle">
          <FileTree pg={pg} onReset={onReset} />
        </aside>

        <section aria-label="Trình soạn thảo" className="flex min-h-0 min-w-0 flex-col">
          <EditorTabs pg={pg} />
          {file.readonly && <ReadonlyBanner pg={pg} />}
          <div className="min-h-0 flex-1 bg-[var(--code-bg)]">
            <CodeEditor
              path={file.path}
              value={pg.files[file.path] ?? file.content}
              language={file.language}
              readOnly={file.readonly}
              onChange={pg.editFile}
            />
          </div>
          <div className="flex h-[38%] min-h-[200px] flex-col border-t border-line-subtle bg-bg">
            <div className="flex items-center border-b border-line-subtle pr-2">
              <div role="tablist" aria-label="Panel dưới" className="flex">
                {(
                  [
                    ["terminal", "Terminal"],
                    ["tests", `Test (${pg.tests?.length ?? ex.tests.length})`],
                    ["txs", `Giao dịch (${pg.txs.length})`],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={tab === key}
                    onClick={() => setTab(key)}
                    className={`type-micro px-4 py-3 transition-colors ${
                      tab === key ? "text-fg shadow-[inset_0_-2px_0_var(--yellow)]" : "text-dim hover:text-soft"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {tab === "terminal" && (
                <Button variant="ghost" size="s" className="ml-auto px-2" onClick={pg.clearTerminal} aria-label="Xoá terminal">
                  <TrashIcon size={14} />
                </Button>
              )}
            </div>
            <div role="tabpanel" className="min-h-0 flex-1">
              {tab === "terminal" ? <Terminal pg={pg} /> : tab === "tests" ? <TestPanel pg={pg} /> : <TxPanel pg={pg} />}
            </div>
          </div>
        </section>

        <aside aria-label="Bài tập" className="flex min-h-0 flex-col border-l border-line-subtle">
          <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-5">
            <div className="flex flex-col gap-2">
              <p className="type-micro text-[var(--accent-text)]">Bài tập{ex.chapter ? ` · Chương ${ex.chapter.number}` : ""}</p>
              <h1 className="type-h4 text-fg">{ex.title}</h1>
            </div>
            <Description text={ex.description} />
            <TestList rows={pg.testRows} compact />
            <TestProgress pg={pg} />
            <Hints pg={pg} />
            <WalletCard pg={pg} onNewWallet={onNewWallet} />
          </div>
          <div className="border-t border-line-subtle p-4">
            <SubmitBlock pg={pg} />
          </div>
        </aside>
      </main>
      {children}
    </div>
  );
}

function MobilePlayground({ pg, onNewWallet, children }: { pg: PlaygroundState; onNewWallet: () => void; children: React.ReactNode }) {
  const ex = pg.exercise;
  const [tab, setTab] = useState<"brief" | "code" | "result">("code");
  const file = ex.files.find((f) => f.path === pg.active) ?? ex.files[0];

  return (
    <div className="flex min-h-dvh flex-col bg-bg">
      <header className="flex items-center gap-3 border-b border-line-subtle px-4 py-3">
        <a href={lessonHref(ex)} className={buttonClass("ghost", "s", "px-2")} aria-label="Về bài học">
          <ArrowLeftIcon size={18} />
        </a>
        <div className="min-w-0">
          <h1 className="type-h4 truncate text-fg">{ex.title}</h1>
          <p className="type-micro text-success">Playground · Devnet</p>
        </div>
      </header>

      <main className="flex flex-1 flex-col">
        <p className="type-body-s flex gap-3 border-b border-line-subtle bg-[var(--warning-bg)] px-4 py-3 text-soft">
          <InfoIcon size={18} className="mt-0.5 text-[var(--warning)]" />
          Playground dùng tốt nhất trên máy tính. Trên điện thoại chỉ sửa nhanh và chạy test.
        </p>

        <div className="flex flex-1 flex-col gap-4 px-4 pt-4 pb-28">
          <div role="tablist" aria-label="Playground" className="grid grid-cols-3 gap-1 rounded-lg border border-line-subtle bg-surface p-1">
            {(
              [
                ["brief", "Đề bài"],
                ["code", "Code"],
                ["result", "Kết quả"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                onClick={() => setTab(key)}
                className={`type-label-s rounded-md py-2 transition-colors ${tab === key ? "bg-surface-selected text-fg" : "text-dim"}`}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === "brief" && (
            <div role="tabpanel" className="flex flex-col gap-4">
              <p className="type-micro text-[var(--accent-text)]">Bài tập{ex.chapter ? ` · Chương ${ex.chapter.number}` : ""}</p>
              <Description text={ex.description} />
              <TestProgress pg={pg} />
              <Hints pg={pg} />
            </div>
          )}

          {tab === "code" && (
            <div role="tabpanel" className="flex flex-col gap-4">
              <label className="relative flex">
                <span className="sr-only">File</span>
                <select
                  value={file.path}
                  onChange={(e) => pg.setActive(e.target.value)}
                  className="type-code w-full appearance-none rounded-md border border-line bg-raised px-3 py-2.5 pr-8 text-[14px] text-fg"
                >
                  {ex.files.map((f) => (
                    <option key={f.path} value={f.path}>
                      {f.path}
                      {f.readonly ? " (chỉ đọc)" : ""}
                    </option>
                  ))}
                </select>
                <span aria-hidden="true" className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-dim">
                  ▾
                </span>
              </label>
              {file.readonly && (
                <p className="type-micro text-dim">Chương trình đã deploy sẵn trên devnet · Chỉ đọc · {fileName(file.path)}</p>
              )}
              <div className="h-[46dvh] min-h-[280px] overflow-hidden rounded-lg border border-line-subtle bg-[var(--code-bg)]">
                <CodeEditor
                  path={file.path}
                  value={pg.files[file.path] ?? file.content}
                  language={file.language}
                  readOnly={file.readonly}
                  onChange={pg.editFile}
                />
              </div>
              <p className="type-micro text-dim">Kết quả test lần chạy cuối</p>
              <TestList rows={pg.testRows} compact />
            </div>
          )}

          {tab === "result" && (
            <div role="tabpanel" className="flex flex-col gap-4">
              <TestList rows={pg.testRows} />
              <TestProgress pg={pg} />
              <div className="h-64 overflow-hidden rounded-lg border border-line-subtle bg-[var(--code-bg)]">
                <Terminal pg={pg} interactive={false} />
              </div>
              <WalletCard pg={pg} onNewWallet={onNewWallet} />
              <SubmitBlock pg={pg} />
            </div>
          )}

          <p className="type-micro text-dim">Terminal, Chạy client và Giao dịch chỉ có trên máy tính.</p>
        </div>

        <div className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-3 border-t border-line-subtle bg-overlay px-4 py-3 backdrop-blur-[9px]">
          <a href={lessonHref(ex)} className={buttonClass("ghost", "s")}>
            Bài học
          </a>
          {pg.running === "test" ? (
            <Button variant="secondary" onClick={pg.stop}>
              <Spinner />
              Dừng
            </Button>
          ) : (
            <Button
              variant="primary"
              onClick={() => {
                setTab((t) => (t === "brief" ? "result" : t));
                void pg.runTests();
              }}
              disabled={pg.running !== null}
            >
              Chạy test
              <PlayIcon size={16} />
            </Button>
          )}
        </div>
      </main>
      {children}
    </div>
  );
}
