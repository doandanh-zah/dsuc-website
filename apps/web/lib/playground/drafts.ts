import type { Exercise } from "./exercise";

// The user's edits to an exercise, kept in localStorage per user and exercise so a reload keeps
// them. Read-only files always come from the exercise, never from the draft.

export const DRAFT_PREFIX = "dsuc.playground.";

export type Draft = { v: 1; files: Record<string, string>; hints: number };

export function draftKey(userId: string, exerciseId: string): string {
  return `${DRAFT_PREFIX}${userId || "anonymous"}.${exerciseId}`;
}

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function storage(): StorageLike | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function templateFiles(exercise: Pick<Exercise, "files">): Record<string, string> {
  return Object.fromEntries(exercise.files.map((f) => [f.path, f.content]));
}

/** Template files with the draft's edits applied to the editable ones. */
export function readDraft(exercise: Pick<Exercise, "files">, key: string, s = storage()): { files: Record<string, string>; hints: number } {
  const files = templateFiles(exercise);
  let hints = 0;
  try {
    const raw = s?.getItem(key);
    if (raw) {
      const d = JSON.parse(raw) as Partial<Draft>;
      if (d.v === 1 && d.files && typeof d.files === "object") {
        for (const f of exercise.files) {
          const edit = (d.files as Record<string, unknown>)[f.path];
          if (!f.readonly && typeof edit === "string") files[f.path] = edit;
        }
      }
      if (typeof d.hints === "number" && d.hints >= 0) hints = Math.floor(d.hints);
    }
  } catch {
    // Broken draft: start from the template.
  }
  return { files, hints };
}

export function writeDraft(
  exercise: Pick<Exercise, "files">,
  key: string,
  files: Record<string, string>,
  hints: number,
  s = storage(),
): void {
  const edited = Object.fromEntries(
    exercise.files.filter((f) => !f.readonly && files[f.path] !== undefined && files[f.path] !== f.content).map((f) => [f.path, files[f.path]]),
  );
  try {
    if (Object.keys(edited).length === 0 && hints === 0) s?.removeItem(key);
    else s?.setItem(key, JSON.stringify({ v: 1, files: edited, hints } satisfies Draft));
  } catch {
    // Storage full or blocked: edits last until reload.
  }
}
