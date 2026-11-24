"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  CheckCircleIcon,
  ChevronDownIcon,
  CloseIcon,
  CopyIcon,
  DownloadIcon,
  ExternalLinkIcon,
  FileTextIcon,
  InfoIcon,
  LockIcon,
  RefreshIcon,
  TrashIcon,
  WalletIcon,
} from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { getAcademyCopy, useLocale } from "@/lib/i18n";
import { explorerTxUrl, formatSol } from "@/lib/playground/chain";
import { shortAddress } from "@/lib/playground/wallet";
import type { PlaygroundState, TermKind, TestRow } from "./use-playground";

// Building blocks shared by the desktop and mobile Playground layouts.

export function fileName(path: string): string {
  return path.split("/").pop() ?? path;
}

export function DevnetChip({ className = "" }: { className?: string }) {
  const { locale } = useLocale();
  const p = getAcademyCopy(locale).playground;

  return (
    <span
      className={`type-micro inline-flex items-center gap-1.5 rounded-full border border-success/60 px-3 py-[7px] text-success ${className}`}
      title={p.devnetTitle}
    >
      <span aria-hidden="true" className="size-1.5 rounded-full bg-success" />
      Devnet
    </span>
  );
}

export function Spinner({ className = "" }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block size-3 animate-spin rounded-full border-[1.5px] border-current border-t-transparent motion-reduce:animate-none ${className}`}
    />
  );
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard?.writeText(value).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        });
      }}
      className="inline-flex items-center gap-1 rounded-sm p-1 text-dim transition-colors hover:text-fg"
      aria-label={label}
    >
      {done ? <CheckCircleIcon size={14} className="text-success" /> : <CopyIcon size={14} />}
    </button>
  );
}

// ---- File tree + tabs ----

type TreeNode = { folder: string; files: { path: string; readonly: boolean }[] };

function groupFiles(pg: PlaygroundState): TreeNode[] {
  const groups = new Map<string, { path: string; readonly: boolean }[]>();
  for (const f of pg.exercise.files) {
    const folder = f.path.includes("/") ? f.path.slice(0, f.path.lastIndexOf("/")) : "";
    groups.set(folder, [...(groups.get(folder) ?? []), { path: f.path, readonly: f.readonly }]);
  }
  // Editable folders first (client, tests), the deployed program last.
  return [...groups.entries()]
    .map(([folder, files]) => ({ folder, files }))
    .sort((a, b) => Number(a.files.every((f) => f.readonly)) - Number(b.files.every((f) => f.readonly)));
}

export function FileTree({ pg, onReset }: { pg: PlaygroundState; onReset: () => void }) {
  const { locale } = useLocale();
  const p = getAcademyCopy(locale).playground;

  return (
    <nav aria-label={p.filesLabel} className="flex min-h-0 flex-1 flex-col">
      <p className="type-micro px-4 pt-4 pb-2 text-dim">{p.filesLabel}</p>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {groupFiles(pg).map((g) => (
          <div key={g.folder} className="mb-1">
            {g.folder && (
              <p className="type-code flex items-center gap-1.5 px-2 py-1 text-[13px] text-soft">
                <ChevronDownIcon size={12} className="text-dim" />
                {g.folder}
              </p>
            )}
            <ul>
              {g.files.map((f) => {
                const current = pg.active === f.path;
                return (
                  <li key={f.path}>
                    <button
                      type="button"
                      onClick={() => pg.openFile(f.path)}
                      aria-current={current ? "true" : undefined}
                      className={`type-code flex w-full items-center gap-2 rounded-md py-1.5 pr-2 text-left text-[13px] transition-colors ${
                        g.folder ? "pl-6" : "pl-2"
                      } ${current ? "bg-surface-selected text-fg" : "text-soft hover:bg-surface-hover hover:text-fg"}`}
                    >
                      {f.readonly ? (
                        <LockIcon size={13} className="text-dim" />
                      ) : (
                        <FileTextIcon size={13} className={current ? "text-accent" : "text-dim"} />
                      )}
                      <span className="min-w-0 truncate">{fileName(f.path)}</span>
                      {pg.modified.has(f.path) && <span className="ml-auto size-1.5 shrink-0 rounded-full bg-accent" aria-label={p.modifiedAria} />}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-line-subtle p-2">
        <Button variant="ghost" size="s" className="w-full justify-start" onClick={onReset} disabled={pg.modified.size === 0}>
          <RefreshIcon size={14} />
          {p.restoreTemplates}
        </Button>
      </div>
    </nav>
  );
}

export function EditorTabs({ pg }: { pg: PlaygroundState }) {
  const { locale } = useLocale();
  const p = getAcademyCopy(locale).playground;

  return (
    // A list of buttons, not a tablist: each open file also has its own close button.
    <ul aria-label={p.openFilesAria} className="flex min-w-0 overflow-x-auto border-b border-line-subtle bg-bg">
      {pg.openTabs.map((path) => {
        const current = pg.active === path;
        const readonly = pg.exercise.files.find((f) => f.path === path)?.readonly;
        return (
          <li
            key={path}
            className={`flex shrink-0 items-center border-r border-line-subtle ${current ? "bg-[var(--code-bg)] shadow-[inset_0_-2px_0_var(--yellow)]" : ""}`}
          >
            <button
              type="button"
              aria-current={current ? "true" : undefined}
              onClick={() => pg.setActive(path)}
              title={path}
              className={`type-code flex items-center gap-2 py-2.5 pr-1 pl-4 text-[13px] ${current ? "text-fg" : "text-dim hover:text-soft"}`}
            >
              {readonly && <LockIcon size={12} />}
              {fileName(path)}
              {pg.modified.has(path) && <span aria-label={p.modifiedAria} className="size-1.5 rounded-full bg-accent" />}
            </button>
            <button
              type="button"
              onClick={() => pg.closeTab(path)}
              disabled={pg.openTabs.length <= 1}
              aria-label={p.closeFileAria(fileName(path))}
              className="mr-2 rounded-sm p-1 text-dim hover:text-fg disabled:invisible"
            >
              <CloseIcon size={12} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function ReadonlyBanner({ pg }: { pg: PlaygroundState }) {
  const { locale } = useLocale();
  const p = getAcademyCopy(locale).playground;

  return (
    <div className="type-label-s flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-line-subtle bg-surface px-4 py-2 text-soft">
      <LockIcon size={14} className="text-dim" />
      <span>{p.readonlyBanner}</span>
      <code className="type-code min-w-0 truncate text-[12px] text-fg">{pg.exercise.program.id}</code>
      <CopyButton value={pg.exercise.program.id} label="Copy Program Id" />
      <span className="type-micro ml-auto text-dim">{p.readonlyTag}</span>
    </div>
  );
}

// ---- Bottom panel: terminal / tests / transactions ----

const TERM_COLORS: Record<TermKind, string> = {
  cmd: "text-fg",
  out: "text-soft",
  ok: "text-[var(--success-text)]",
  err: "text-danger",
  warn: "text-[var(--warning)]",
  dim: "text-dim",
};

export function Terminal({ pg, interactive = true }: { pg: PlaygroundState; interactive?: boolean }) {
  const { locale } = useLocale();
  const p = getAcademyCopy(locale).playground;
  const [input, setInput] = useState("");
  const history = useRef<string[]>([]);
  const cursor = useRef(-1);
  const end = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [pg.lines]);

  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      const line = input;
      setInput("");
      cursor.current = -1;
      if (line.trim()) history.current = [line, ...history.current.filter((h) => h !== line)].slice(0, 30);
      void pg.exec(line);
    } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      const h = history.current;
      cursor.current = Math.max(-1, Math.min(h.length - 1, cursor.current + (e.key === "ArrowUp" ? 1 : -1)));
      setInput(cursor.current === -1 ? "" : h[cursor.current]);
    } else if (e.key === "l" && e.ctrlKey) {
      e.preventDefault();
      pg.clearTerminal();
    }
  }

  return (
    <div className="type-code flex h-full min-h-0 cursor-text flex-col text-[13px]" onClick={() => inputRef.current?.focus()}>
      <div role="log" aria-live="polite" aria-label={p.terminalLogAria} className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        {pg.lines.map((l) => (
          <p key={l.id} className={`break-words whitespace-pre-wrap ${TERM_COLORS[l.kind]} ${l.kind === "cmd" || l.kind === "dim" ? "" : "pl-4"}`}>
            {l.text || " "}
          </p>
        ))}
        <div ref={end} />
      </div>
      {interactive && (
        <label className="flex items-center gap-2 border-t border-line-subtle px-4 py-2">
          <span aria-hidden="true" className="text-accent">
            $
          </span>
          <span className="sr-only">{p.terminalCmdSr}</span>
          <input
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKey}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            placeholder={pg.running ? p.terminalRunning : "npm test · npm start · solana airdrop 1 · help"}
            className="min-w-0 flex-1 bg-transparent text-fg outline-none placeholder:text-dim"
          />
        </label>
      )}
    </div>
  );
}

export function TestStatusIcon({ state }: { state: TestRow["state"] }) {
  if (state === "passed") return <CheckCircleIcon size={16} className="text-success" />;
  if (state === "failed") return <CloseIcon size={16} className="text-danger" />;
  if (state === "running") return <Spinner className="text-accent" />;
  return <span aria-hidden="true" className="mx-[5px] size-1.5 rounded-full bg-[var(--dim)]" />;
}

/** Required tests as cards (exercise panel, mobile results). */
export function TestList({ rows, compact = false }: { rows: TestRow[]; compact?: boolean }) {
  const { locale } = useLocale();
  const p = getAcademyCopy(locale).playground;

  return (
    <ul className="flex flex-col gap-2">
      {rows.map((r) => (
        <li
          key={r.name}
          className={`flex flex-col gap-1 rounded-md border px-3 py-2.5 ${
            r.state === "passed"
              ? "border-success/25 bg-success/10"
              : r.state === "failed"
                ? "border-danger/25 bg-danger/10"
                : "border-line-subtle bg-surface"
          }`}
        >
          <p className="type-body-s flex items-start gap-2 text-fg">
            <span className="mt-0.5 flex">
              <TestStatusIcon state={r.state} />
            </span>
            <span className="min-w-0 flex-1">{r.name}</span>
            <span className="sr-only">: {p.testStates[r.state]}</span>
          </p>
          {!compact && r.error && <p className="type-code pl-6 text-[12px] break-words text-danger">{r.error}</p>}
        </li>
      ))}
    </ul>
  );
}

export function TestPanel({ pg }: { pg: PlaygroundState }) {
  const { locale } = useLocale();
  const p = getAcademyCopy(locale).playground;

  if (pg.tests === null) {
    return <p className="type-body-s px-4 py-3 text-dim">{p.noTestsYet}</p>;
  }
  const extra = pg.tests.filter((t) => !pg.exercise.tests.some((x) => x.name === t.name));
  return (
    <div className="h-full overflow-y-auto px-4 py-3">
      <TestList rows={pg.testRows} />
      {extra.length > 0 && (
        <>
          <p className="type-micro mt-4 mb-2 text-dim">{p.customTestsHeading}</p>
          <TestList rows={extra.map((t) => ({ name: t.name, state: t.passed ? "passed" : "failed", error: t.error }))} />
        </>
      )}
    </div>
  );
}

export function TxPanel({ pg }: { pg: PlaygroundState }) {
  const { locale } = useLocale();
  const p = getAcademyCopy(locale).playground;
  const timeLocale = locale === "en" ? "en-US" : "vi-VN";

  if (pg.txs.length === 0) {
    return <p className="type-body-s px-4 py-3 text-dim">{p.noTxsYet}</p>;
  }
  return (
    <ul className="h-full divide-y divide-line-subtle overflow-y-auto">
      {pg.txs.map((tx, i) => (
        <li key={`${tx.at}-${i}`} className="type-code flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-[13px]">
          {tx.ok ? <CheckCircleIcon size={14} className="text-success" /> : <CloseIcon size={14} className="text-danger" />}
          <span className="text-fg">{tx.instruction}</span>
          {tx.signature ? (
            pg.wallet.simulated ? (
              <span className="text-dim" title={tx.signature}>
                {shortAddress(tx.signature)} · {p.simulated}
              </span>
            ) : (
              <a
                href={explorerTxUrl(tx.signature)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[var(--link)] hover:underline"
              >
                {shortAddress(tx.signature)}
                <ExternalLinkIcon size={12} />
                <span className="sr-only">{p.explorerDevnetSr}</span>
              </a>
            )
          ) : (
            <span className="text-dim">{p.notSent}</span>
          )}
          {tx.error && <span className="min-w-0 basis-full truncate pl-6 text-danger sm:basis-auto">{tx.error}</span>}
          <span className="ml-auto text-dim">{new Date(tx.at).toLocaleTimeString(timeLocale)}</span>
        </li>
      ))}
    </ul>
  );
}

// ---- Exercise panel pieces ----

export function Description({ text }: { text: string }) {
  return (
    <div className="flex flex-col gap-2">
      {text.split(/\n\s*\n/).map((p, i) => (
        <p key={i} className="type-body-s text-soft">
          {p}
        </p>
      ))}
    </div>
  );
}

export function TestProgress({ pg }: { pg: PlaygroundState }) {
  const { locale } = useLocale();
  const p = getAcademyCopy(locale).playground;
  const pct = pg.progress.total ? (pg.progress.passed / pg.progress.total) * 100 : 0;
  return (
    <div className="flex flex-col gap-2">
      <div className="type-micro flex justify-between text-dim" aria-hidden="true">
        <span>{p.progressLabel}</span>
        <span className="text-fg">
          {pg.progress.passed} / {pg.progress.total} test
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={p.testProgressAria}
        aria-valuemin={0}
        aria-valuemax={pg.progress.total}
        aria-valuenow={pg.progress.passed}
        aria-valuetext={p.testProgressValueText(pg.progress.passed, pg.progress.total)}
        className="h-1.5 overflow-hidden rounded-full bg-skeleton"
      >
        <div className={`h-full rounded-full transition-[width] ${pg.allPassed ? "bg-success" : "bg-accent"}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function Hints({ pg }: { pg: PlaygroundState }) {
  const { locale } = useLocale();
  const p = getAcademyCopy(locale).playground;
  const total = pg.exercise.hints.length;
  if (total === 0) return null;
  const shown = pg.exercise.hints.slice(0, pg.hints);
  return (
    <div className="flex flex-col gap-2">
      {shown.map((h, i) => (
        <div key={i} className="flex flex-col gap-1 rounded-lg border border-[var(--blue-hover)] bg-[var(--blue-muted)] p-3">
          <p className="type-label-s flex items-center gap-1.5 text-fg">
            <InfoIcon size={14} className="text-[var(--link)]" />
            {p.hintOf(i + 1, total)}
          </p>
          <p className="type-body-s text-soft">{h}</p>
        </div>
      ))}
      {pg.hints < total && (
        <Button variant="ghost" size="s" className="self-start" onClick={pg.revealHint}>
          <InfoIcon size={14} />
          {pg.hints === 0 ? p.showHints(total) : p.showNextHint}
        </Button>
      )}
    </div>
  );
}

export function WalletCard({ pg, onNewWallet }: { pg: PlaygroundState; onNewWallet: () => void }) {
  const { locale } = useLocale();
  const p = getAcademyCopy(locale).playground;
  const w = pg.wallet;
  const empty = w.balance !== null && w.balance === 0n;
  return (
    <section aria-label={p.walletTitle} className="flex flex-col gap-3 rounded-lg border border-line-subtle bg-surface p-4">
      <div className="flex items-center gap-2">
        <WalletIcon size={16} className="text-dim" />
        <h2 className="type-label-s text-fg">{p.walletTitle}</h2>
        <DevnetChip className="ml-auto scale-90" />
      </div>
      <p className="type-micro text-dim">{p.walletNote}</p>
      {w.address ? (
        <div className="type-code flex items-center gap-1 text-[13px] text-soft">
          <span title={w.address}>{shortAddress(w.address)}</span>
          <CopyButton value={w.address} label={p.copyWalletAria} />
          <span className="ml-auto text-fg">{w.balance === null ? "…" : `${formatSol(w.balance)} SOL`}</span>
        </div>
      ) : (
        <p className="type-body-s text-dim">{w.error ?? p.creatingWallet}</p>
      )}
      {w.error && w.address && <p className="type-body-s text-danger">{w.error}</p>}
      {empty && <p className="type-body-s text-[var(--warning)]">{p.emptyWalletWarn}</p>}
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="s" onClick={w.requestAirdrop} disabled={!w.address || pg.running !== null}>
          {pg.running === "airdrop" ? <Spinner /> : <DownloadIcon size={14} />}
          {p.airdropBtn}
        </Button>
        <Button variant="ghost" size="s" onClick={onNewWallet} disabled={pg.running !== null}>
          {p.newWalletBtn}
        </Button>
      </div>
    </section>
  );
}

export function SubmitBlock({ pg }: { pg: PlaygroundState }) {
  const { locale } = useLocale();
  const p = getAcademyCopy(locale).playground;
  const lessonHref =
    pg.exercise.course_slug && pg.exercise.lesson ? `/academy/${pg.exercise.course_slug}/${pg.exercise.lesson.id}` : "/academy";
  if (pg.submission) {
    return (
      <div className="flex flex-col gap-2 rounded-lg border border-success/30 bg-success/10 p-3">
        <p className="type-label-s flex items-center gap-2 text-fg">
          <CheckCircleIcon size={16} className="text-success" />
          {p.submittedStatus(pg.submission.passed, pg.submission.total)}
        </p>
        <p className="type-body-s text-soft">
          {p.submittedNote(new Date(pg.submission.submitted_at).toLocaleString(locale === "en" ? "en-US" : "vi-VN"))}
        </p>
        <a href={lessonHref} className="type-micro self-start text-[var(--link)] hover:underline">
          {p.backToLesson}
        </a>
        {pg.canSubmit && (
          <Button variant="secondary" size="s" className="self-start" onClick={pg.submit}>
            {p.resubmitBtn}
          </Button>
        )}
      </div>
    );
  }
  const label = pg.submitting
    ? p.submittingBtn
    : pg.stale && pg.allPassed
      ? p.staleTestBtn
      : pg.allPassed
        ? p.submitBtn
        : p.submitNeedTests(pg.progress.total);
  return (
    <div className="flex flex-col gap-2">
      <Button variant="primary" className="w-full" onClick={pg.submit} disabled={!pg.canSubmit}>
        {pg.submitting && <Spinner />}
        {label}
      </Button>
      {pg.submitError && (
        <p role="alert" className="type-body-s text-danger">
          {pg.submitError}
        </p>
      )}
    </div>
  );
}

// ---- Confirm dialogs ----

export function ConfirmDialog({
  open,
  title,
  body,
  action,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  body: string;
  action: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const { locale } = useLocale();
  const p = getAcademyCopy(locale).playground;

  return (
    <Sheet open={open} onClose={onClose} label={title} variant="confirm">
      <div className="flex flex-col gap-3 p-6">
        <h2 className="type-h3 text-fg">{title}</h2>
        <p className="type-body-s text-soft">{body}</p>
        <div className="mt-3 flex justify-end gap-3">
          <Button variant="ghost" onClick={onClose} autoFocus>
            {p.cancelBtn}
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              onConfirm();
              onClose();
            }}
            icon={<TrashIcon />}
          >
            {action}
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
