"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Logo } from "@/components/site/logo";
import { Button, buttonClass } from "@/components/ui/button";
import { ArrowLeftIcon, CloseIcon, DownloadIcon, InfoIcon, PlayIcon, TrashIcon, WalletIcon } from "@/components/ui/icons";
import { formatSol } from "@/lib/playground/chain";
import type { Exercise } from "@/lib/playground/exercise";
import { shortAddress } from "@/lib/playground/wallet";
import { getAcademyCopy, useLocale, type Locale } from "@/lib/i18n";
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

function crumb(ex: Exercise, locale: Locale): string {
  const p = getAcademyCopy(locale).playground;
  return ex.chapter ? p.chapterCrumb(ex.chapter.number, ex.title) : ex.title;
}

function lessonHref(ex: Exercise): string {
  return ex.course_slug && ex.lesson ? `/academy/${ex.course_slug}/${ex.lesson.id}` : "/academy";
}

/**
 * `preview`: the Admin "Xem như học viên" view of a draft (built in the browser). Running and testing work
 * as for a learner; submitting is hidden (it would call the learner API) and the page title is left alone.
 * `autoTest`: run the tests once as soon as the playground wallet is ready (Admin "Chạy test với lời giải mẫu").
 */
export function Playground({ exercise, preview = false, autoTest = false }: { exercise: Exercise; preview?: boolean; autoTest?: boolean }) {
  const { locale } = useLocale();
  const p = getAcademyCopy(locale).playground;
  const pg = usePlayground(exercise);
  const autoRan = useRef(false);
  const ready = pg.wallet.address !== null;
  const { runTests } = pg;
  useEffect(() => {
    if (!autoTest || !ready || autoRan.current) return;
    autoRan.current = true;
    void runTests();
  }, [autoTest, ready, runTests]);
  const desktop = useIsDesktop();
  const [confirm, setConfirm] = useState<"reset" | "wallet" | null>(null);

  useEffect(() => {
    if (preview) return;
    document.title = `${exercise.title} · Playground · DSUC`;
  }, [exercise.title, preview]);

  const dialogs = (
    <>
      <ConfirmDialog
        open={confirm === "reset"}
        title={p.resetTitle}
        body={p.resetBody}
        action={p.resetAction}
        onConfirm={pg.resetFiles}
        onClose={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={confirm === "wallet"}
        title={p.newWalletTitle}
        body={p.newWalletBody}
        action={p.newWalletBtn}
        onConfirm={() => void pg.wallet.newWallet()}
        onClose={() => setConfirm(null)}
      />
    </>
  );

  return desktop ? (
    <DesktopPlayground pg={pg} preview={preview} onReset={() => setConfirm("reset")} onNewWallet={() => setConfirm("wallet")}>
      {dialogs}
    </DesktopPlayground>
  ) : (
    <MobilePlayground pg={pg} preview={preview} onNewWallet={() => setConfirm("wallet")}>
      {dialogs}
    </MobilePlayground>
  );
}

function WalletChip({ pg }: { pg: PlaygroundState }) {
  const { locale } = useLocale();
  const p = getAcademyCopy(locale).playground;
  const w = pg.wallet;
  return (
    <span
      className="type-code inline-flex items-center gap-2 rounded-full border border-line px-3 py-[6px] text-[13px] text-soft"
      title={p.walletChipTitle(w.address)}
    >
      <WalletIcon size={14} className="text-dim" />
      <span className="sr-only">{p.walletChipSr}</span>
      {w.address ? shortAddress(w.address) : "…"}
      <span aria-hidden="true">·</span>
      <span className="text-fg">{w.balance === null ? "…" : `${formatSol(w.balance)} SOL`}</span>
    </span>
  );
}

function RunButtons({ pg, size = "s" }: { pg: PlaygroundState; size?: "s" | "m" }) {
  const { locale } = useLocale();
  const p = getAcademyCopy(locale).playground;
  const testPrimary = !(pg.allPassed && !pg.stale && !pg.submission);
  if (pg.running === "test" || pg.running === "start") {
    return (
      <Button variant="secondary" size={size} onClick={pg.stop}>
        <Spinner />
        {pg.running === "test" ? p.runningTest : p.runningClient} · {p.stopBtn}
        <CloseIcon size={14} />
      </Button>
    );
  }
  return (
    <>
      <Button variant="secondary" size={size} onClick={() => void pg.runClient()} disabled={pg.running !== null}>
        {p.runBtn}
        <PlayIcon size={14} />
      </Button>
      <Button variant={testPrimary ? "primary" : "secondary"} size={size} onClick={() => void pg.runTests()} disabled={pg.running !== null}>
        {p.testBtn}
        <PlayIcon size={14} />
      </Button>
    </>
  );
}

function DesktopPlayground({
  pg,
  preview,
  onReset,
  onNewWallet,
  children,
}: {
  pg: PlaygroundState;
  preview: boolean;
  onReset: () => void;
  onNewWallet: () => void;
  children: React.ReactNode;
}) {
  const { locale } = useLocale();
  const p = getAcademyCopy(locale).playground;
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
            / {crumb(ex, locale)}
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
            aria-label={p.airdropAria}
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

        <section aria-label={p.editorAria} className="flex min-h-0 min-w-0 flex-col">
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
              <div role="tablist" aria-label={p.bottomPanelAria} className="flex">
                {(
                  [
                    ["terminal", "Terminal"],
                    ["tests", `Test (${pg.tests?.length ?? ex.tests.length})`],
                    ["txs", p.txTab(pg.txs.length)],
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
                <Button variant="ghost" size="s" className="ml-auto px-2" onClick={pg.clearTerminal} aria-label={p.clearTerminalAria}>
                  <TrashIcon size={14} />
                </Button>
              )}
            </div>
            <div role="tabpanel" className="min-h-0 flex-1">
              {tab === "terminal" ? <Terminal pg={pg} /> : tab === "tests" ? <TestPanel pg={pg} /> : <TxPanel pg={pg} />}
            </div>
          </div>
        </section>

        <aside aria-label={p.exerciseAsideAria} className="flex min-h-0 flex-col border-l border-line-subtle">
          <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-5">
            <div className="flex flex-col gap-2">
              <p className="type-micro text-[var(--accent-text)]">{p.exerciseEyebrow(ex.chapter?.number)}</p>
              <h1 className="type-h4 text-fg">{ex.title}</h1>
            </div>
            <Description text={ex.description} />
            <TestList rows={pg.testRows} compact />
            <TestProgress pg={pg} />
            <Hints pg={pg} />
            <WalletCard pg={pg} onNewWallet={onNewWallet} />
          </div>
          <div className="border-t border-line-subtle p-4">
            {preview ? <p className="type-body-s text-dim">{p.previewNoSubmit}</p> : <SubmitBlock pg={pg} />}
          </div>
        </aside>
      </main>
      {children}
    </div>
  );
}

function MobilePlayground({ pg, preview, onNewWallet, children }: { pg: PlaygroundState; preview: boolean; onNewWallet: () => void; children: React.ReactNode }) {
  const { locale } = useLocale();
  const p = getAcademyCopy(locale).playground;
  const ex = pg.exercise;
  const [tab, setTab] = useState<"brief" | "code" | "result">("code");
  const file = ex.files.find((f) => f.path === pg.active) ?? ex.files[0];

  return (
    <div className="flex min-h-dvh flex-col bg-bg">
      <header className="flex items-center gap-3 border-b border-line-subtle px-4 py-3">
        <a href={lessonHref(ex)} className={buttonClass("ghost", "s", "px-2")} aria-label={p.backToLesson}>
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
          {p.mobileBanner}
        </p>

        <div className="flex flex-1 flex-col gap-4 px-4 pt-4 pb-28">
          <div role="tablist" aria-label="Playground" className="grid grid-cols-3 gap-1 rounded-lg border border-line-subtle bg-surface p-1">
            {(
              [
                ["brief", p.tabBrief],
                ["code", p.tabCode],
                ["result", p.tabResult],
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
              <p className="type-micro text-[var(--accent-text)]">{p.exerciseEyebrow(ex.chapter?.number)}</p>
              <Description text={ex.description} />
              <TestProgress pg={pg} />
              <Hints pg={pg} />
            </div>
          )}

          {tab === "code" && (
            <div role="tabpanel" className="flex flex-col gap-4">
              <label className="relative flex">
                <span className="sr-only">{p.filesLabel}</span>
                <select
                  value={file.path}
                  onChange={(e) => pg.setActive(e.target.value)}
                  className="type-code w-full appearance-none rounded-md border border-line bg-raised px-3 py-2.5 pr-8 text-[14px] text-fg"
                >
                  {ex.files.map((f) => (
                    <option key={f.path} value={f.path}>
                      {f.path}
                      {f.readonly ? p.readonlySuffix : ""}
                    </option>
                  ))}
                </select>
                <span aria-hidden="true" className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-dim">
                  ▾
                </span>
              </label>
              {file.readonly && (
                <p className="type-micro text-dim">{p.mobileReadonlyBanner(fileName(file.path))}</p>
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
              <p className="type-micro text-dim">{p.lastTestRun}</p>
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
              {preview ? <p className="type-body-s text-dim">{p.previewNoSubmit}</p> : <SubmitBlock pg={pg} />}
            </div>
          )}

          <p className="type-micro text-dim">{p.desktopOnlyNote}</p>
        </div>

        <div className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-3 border-t border-line-subtle bg-overlay px-4 py-3 backdrop-blur-[9px]">
          <a href={lessonHref(ex)} className={buttonClass("ghost", "s")}>
            {p.lessonBtn}
          </a>
          {pg.running === "test" ? (
            <Button variant="secondary" onClick={pg.stop}>
              <Spinner />
              {p.stopBtn}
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
              {p.runTestsBtn}
              <PlayIcon size={16} />
            </Button>
          )}
        </div>
      </main>
      {children}
    </div>
  );
}
