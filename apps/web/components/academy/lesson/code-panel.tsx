"use client";

import { Highlight, Prism, type PrismTheme } from "prism-react-renderer";
import { useEffect, useRef, useState } from "react";
import { CheckIcon, CopyIcon, FileTextIcon } from "@/components/ui/icons";
import { inRanges, type CodeFile, type LineRef } from "@/lib/academy/lesson";
import { useLocale } from "@/lib/i18n";
import { getAcademyCopy } from "@/lib/i18n/academy";

// Colours are the --code-* tokens in globals.css.
const THEME: PrismTheme = {
  plain: { color: "var(--text)", backgroundColor: "transparent" },
  styles: [
    { types: ["comment", "prolog", "doctype", "cdata"], style: { color: "var(--code-comment)", fontStyle: "italic" } },
    { types: ["keyword", "boolean", "selector", "important", "atrule"], style: { color: "var(--code-keyword)" } },
    { types: ["string", "char", "inserted", "regex", "template-string"], style: { color: "var(--code-string)" } },
    { types: ["function", "macro", "function-variable", "method"], style: { color: "var(--code-function)" } },
    { types: ["attribute", "attr-name", "decorator", "annotation", "lifetime-annotation"], style: { color: "var(--code-attr)" } },
    { types: ["class-name", "builtin", "type", "namespace", "constant"], style: { color: "var(--code-type)" } },
    { types: ["number", "property"], style: { color: "var(--code-number)" } },
    { types: ["punctuation", "operator"], style: { color: "var(--soft)" } },
  ],
};

const LANGUAGE_LABELS: Record<string, string> = { ts: "typescript", js: "javascript", rs: "rust", sh: "bash" };

function prismLanguage(lang: string): string {
  const l = LANGUAGE_LABELS[lang] ?? lang;
  return l in Prism.languages ? l : "plain";
}

function rangeLabel(ranges: number[][]): string {
  return ranges.map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`)).join(", ");
}

/** A jump request from the article: which file and lines; `seq` changes on every click. */
export type CodeFocus = LineRef & { seq: number };

/**
 * Figma code panel (83:1328): file tabs, language, Copy, line numbers, lines the lesson mentions
 * highlighted; a click on "dòng 10–15" in the article switches tab and scrolls to those lines.
 */
export function CodePanel({ files, focus, className = "" }: { files: CodeFile[]; focus: CodeFocus | null; className?: string }) {
  const { locale } = useLocale();
  const copy = getAcademyCopy(locale).lesson;
  const [active, setActive] = useState(0);
  const [copied, setCopied] = useState(false);
  const [lastSeq, setLastSeq] = useState<number | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  // A new jump switches to its file (or stays on the current one when the link names no file).
  if (focus && focus.seq !== lastSeq) {
    setLastSeq(focus.seq);
    const i = focus.file ? files.findIndex((f) => f.name === focus.file) : -1;
    if (i !== -1 && i !== active) setActive(i);
  }

  const file = files[Math.min(active, files.length - 1)];
  const focusHere = focus && (!focus.file || focus.file === file?.name) ? focus : null;

  useEffect(() => {
    if (!focusHere) return;
    const row = scrollRef.current?.querySelector<HTMLElement>(`[data-line="${focusHere.from}"]`);
    row?.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [focusHere, active]);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(t);
  }, [copied]);

  if (!file) return null;

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(file.code);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section
      aria-label={copy.codeSampleAria}
      className={`flex min-h-0 flex-col overflow-hidden rounded-xl border border-line bg-[var(--code-bg)] shadow-glow-blue-s ${className}`}
    >
      <div className="flex items-stretch gap-2 border-b border-line-subtle bg-surface pr-2 md:pr-3">
        <div role="tablist" aria-label={copy.filesAria} className="flex min-w-0 flex-1 overflow-x-auto">
          {files.map((f, i) => (
            <button
              key={f.name}
              type="button"
              role="tab"
              aria-selected={i === active}
              onClick={() => setActive(i)}
              className={`type-code flex shrink-0 items-center gap-1.5 border-t-2 px-3 py-3 whitespace-nowrap transition-colors md:px-4 ${
                i === active ? "border-accent bg-[var(--code-bg)] text-fg" : "border-transparent text-dim hover:text-soft"
              }`}
            >
              <FileTextIcon size={14} />
              {f.name}
            </button>
          ))}
        </div>
        <span className="type-micro self-center text-dim max-sm:hidden">{prismLanguage(file.language) === "plain" ? file.language : prismLanguage(file.language)}</span>
        <button
          type="button"
          onClick={copyCode}
          className="type-micro my-2 inline-flex items-center gap-1.5 self-center rounded-sm border border-line px-2.5 py-1.5 text-soft transition-colors hover:border-accent hover:text-accent"
          aria-label={`Copy ${file.name}`}
        >
          {copied ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
          {copied ? copy.copied : copy.copy}
        </button>
        <span className="sr-only" role="status">
          {copied ? copy.copiedFileSr(file.name) : ""}
        </span>
      </div>

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-auto py-4" tabIndex={0} aria-label={copy.fileContentAria(file.name)}>
        <Highlight code={file.code} language={prismLanguage(file.language)} theme={THEME}>
          {({ tokens, getLineProps, getTokenProps }) => (
            <pre className="type-code min-w-max">
              {tokens.map((line, i) => {
                const n = i + 1;
                const focused = focusHere && n >= focusHere.from && n <= focusHere.to;
                const marked = inRanges(n, file.highlight);
                const { className: lineClass, ...lineProps } = getLineProps({ line });
                return (
                  <div
                    key={n}
                    data-line={n}
                    {...lineProps}
                    className={`${lineClass} flex scroll-my-8 border-l-2 pr-4 ${
                      focused
                        ? "border-accent bg-[var(--code-line-focus)]"
                        : marked
                          ? "border-[var(--position-border)] bg-[var(--code-line-highlight)]"
                          : "border-transparent"
                    }`}
                  >
                    <span aria-hidden="true" className={`w-10 shrink-0 pr-4 text-right select-none md:w-12 ${marked || focused ? "text-[var(--accent-text)]" : "text-dim"}`}>
                      {n}
                    </span>
                    <span>
                      {line.map((token, k) => (
                        <span key={k} {...getTokenProps({ token })} />
                      ))}
                      {line.length === 1 && line[0].empty ? "\n" : null}
                    </span>
                  </div>
                );
              })}
            </pre>
          )}
        </Highlight>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-line-subtle px-4 py-3">
        {file.path && <p className="type-code min-w-0 truncate text-dim">{file.path}</p>}
        {file.highlight.length > 0 && (
          <p className="type-micro text-[var(--accent-text)]">{copy.highlightedLines(rangeLabel(file.highlight))}</p>
        )}
      </div>
    </section>
  );
}
