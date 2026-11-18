"use client";

import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { javascript } from "@codemirror/lang-javascript";
import { rust } from "@codemirror/lang-rust";
import { HighlightStyle, bracketMatching, indentOnInput, syntaxHighlighting } from "@codemirror/language";
import { EditorState, type Extension } from "@codemirror/state";
import {
  EditorView,
  drawSelection,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
} from "@codemirror/view";
import { tags as t } from "@lezer/highlight";
import { useEffect, useRef } from "react";
import type { ExerciseLanguage } from "@/lib/playground/exercise";

// CodeMirror 6 editor with the Academy code colours (--code-* tokens, same as the lesson code panel).
// One EditorState per file is kept, so switching tabs keeps each file's undo history and cursor.

const highlight = HighlightStyle.define([
  { tag: [t.keyword, t.controlKeyword, t.moduleKeyword, t.operatorKeyword, t.modifier, t.self], color: "var(--code-keyword)" },
  { tag: [t.string, t.special(t.string), t.character], color: "var(--code-string)" },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.macroName], color: "var(--code-function)" },
  { tag: [t.meta, t.attributeName, t.annotation], color: "var(--code-attr)" },
  { tag: [t.typeName, t.className, t.namespace], color: "var(--code-type)" },
  { tag: [t.number, t.bool, t.null], color: "var(--code-number)" },
  { tag: [t.comment, t.lineComment, t.blockComment, t.docComment], color: "var(--code-comment)", fontStyle: "italic" },
  { tag: [t.invalid], color: "var(--danger)" },
]);

const theme = EditorView.theme(
  {
    "&": { height: "100%", color: "var(--soft)", backgroundColor: "var(--code-bg)", fontSize: "14px" },
    "&.cm-focused": { outline: "none", boxShadow: "inset 0 0 0 1px rgba(249, 254, 77, 0.45)" },
    ".cm-scroller": { fontFamily: "var(--font-jetbrains-mono), ui-monospace, monospace", lineHeight: "1.6" },
    ".cm-content": { caretColor: "var(--yellow)", padding: "12px 0" },
    ".cm-gutters": { backgroundColor: "var(--code-bg)", color: "var(--dim)", border: "none", paddingLeft: "8px" },
    ".cm-lineNumbers .cm-gutterElement": { padding: "0 12px 0 4px", minWidth: "28px" },
    ".cm-activeLine": { backgroundColor: "rgba(255, 255, 255, 0.03)" },
    ".cm-activeLineGutter": { backgroundColor: "transparent", color: "var(--soft)" },
    ".cm-cursor, .cm-dropCursor": { borderLeftColor: "var(--yellow)", borderLeftWidth: "2px" },
    "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground": {
      backgroundColor: "rgba(61, 85, 255, 0.35)",
    },
    ".cm-matchingBracket": { backgroundColor: "rgba(249, 254, 77, 0.16)", outline: "none" },
  },
  { dark: true },
);

function languageExtension(language: ExerciseLanguage): Extension {
  if (language === "typescript") return javascript({ typescript: true });
  if (language === "rust") return rust();
  return [];
}

function createState(doc: string, language: ExerciseLanguage, readOnly: boolean, onDoc: (doc: string) => void, label: string) {
  return EditorState.create({
    doc,
    extensions: [
      lineNumbers(),
      highlightActiveLineGutter(),
      highlightActiveLine(),
      drawSelection(),
      history(),
      indentOnInput(),
      bracketMatching(),
      syntaxHighlighting(highlight),
      languageExtension(language),
      theme,
      EditorState.tabSize.of(2),
      EditorState.readOnly.of(readOnly),
      // Read-only files stay focusable (caret, selection, scrolling by keyboard); readOnly blocks edits.
      EditorView.editable.of(true),
      EditorView.contentAttributes.of({ "aria-label": label }),
      keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
      EditorView.updateListener.of((u) => {
        if (u.docChanged) onDoc(u.state.doc.toString());
      }),
    ],
  });
}

export function CodeEditor({
  path,
  value,
  language,
  readOnly = false,
  onChange,
  className = "",
}: {
  path: string;
  value: string;
  language: ExerciseLanguage;
  readOnly?: boolean;
  onChange: (path: string, value: string) => void;
  className?: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const states = useRef(new Map<string, EditorState>());
  const current = useRef(path);
  const onChangeRef = useRef(onChange);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  // Create / switch the document when the file changes.
  useEffect(() => {
    const label = `${path}${readOnly ? " (chỉ đọc)" : ""}. Esc rồi Tab để rời trình soạn thảo.`;
    const make = () => createState(value, language, readOnly, (doc) => onChangeRef.current(path, doc), label);
    if (!view.current) {
      view.current = new EditorView({ state: make(), parent: host.current! });
    } else if (current.current !== path) {
      states.current.set(current.current, view.current.state);
      view.current.setState(states.current.get(path) ?? make());
    }
    current.current = path;
    // `value` is synced by the effect below; only a file switch rebuilds the state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, language, readOnly]);

  // Outside changes (reset to the template) replace the document.
  useEffect(() => {
    const v = view.current;
    if (v && current.current === path && v.state.doc.toString() !== value) {
      v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: value } });
    }
  }, [path, value]);

  useEffect(
    () => () => {
      view.current?.destroy();
      view.current = null;
    },
    [],
  );

  return <div ref={host} className={`h-full min-h-0 overflow-hidden ${className}`} />;
}
