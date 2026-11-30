import {
  AdminInputError,
  bool,
  integer,
  invalid,
  object,
  opaque,
  text,
  uuid,
  webUrl,
} from "../admin-users/common.ts";

export const kinds = ["video", "reading", "slide", "quiz", "test"] as const;
export type LessonKind = (typeof kinds)[number];
export const visibilities = ["public", "member_only"] as const;
export type CourseVisibility = (typeof visibilities)[number];
export interface DraftLesson {
  id: string;
  title: string;
  kind: LessonKind;
  visible: boolean;
  duration_minutes: number | null;
  question_count: number | null;
}
export interface DraftChapter {
  id: string;
  title: string;
  lessons: DraftLesson[];
}
export interface CourseDraft {
  slug: string;
  title: string;
  track_key: string | null;
  description: string;
  cover_url: string | null;
  certificate: boolean;
  sequential: boolean;
  members_only: boolean;
  visibility?: CourseVisibility;
  chapters: DraftChapter[];
}
export const infoFields = [
  "slug",
  "title",
  "track_key",
  "description",
  "cover_url",
  "certificate",
  "sequential",
  "members_only",
  "visibility",
  "chapters",
] as const;
export const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export function slug(value: unknown): string {
  const s = text(value, "slug", 60, false, true)!;
  if (!slugPattern.test(s)) invalid("slug");
  return s;
}
export function structure(value: unknown): DraftChapter[] {
  if (!Array.isArray(value) || value.length > 100) invalid("chapters");
  const ids = new Set<string>();
  let total = 0;
  const identity = (v: unknown, field: string) => {
    const id = uuid(v, field).toLowerCase();
    if (ids.has(id)) invalid(field);
    ids.add(id);
    return id;
  };
  return value.map((v) => {
    const c = object(v, ["id", "title", "lessons"], ["id", "title", "lessons"]);
    if (!Array.isArray(c.lessons) || (total += c.lessons.length) > 1000)
      invalid("chapters");
    return {
      id: identity(c.id, "chapters.id"),
      title: text(c.title, "chapters.title", 120)!,
      lessons: c.lessons.map((v) => {
        const l = object(
          v,
          [
            "id",
            "title",
            "kind",
            "visible",
            "duration_minutes",
            "question_count",
          ],
          [
            "id",
            "title",
            "kind",
            "visible",
            "duration_minutes",
            "question_count",
          ],
        );
        if (!kinds.includes(l.kind as LessonKind))
          invalid("chapters.lessons.kind");
        return {
          id: identity(l.id, "chapters.lessons.id"),
          title: text(l.title, "chapters.lessons.title", 120)!,
          kind: l.kind as LessonKind,
          visible: bool(l.visible, "chapters.lessons.visible"),
          duration_minutes:
            l.duration_minutes === null
              ? null
              : integer(l.duration_minutes, "duration_minutes", 0, 100000),
          question_count:
            l.question_count === null
              ? null
              : integer(l.question_count, "question_count", 0, 10000),
        };
      }),
    };
  });
}
export function draftPatch(input: unknown): {
  patch: Partial<CourseDraft>;
  base: string | null;
} {
  const v = object(
    input,
    [...infoFields, "base_updated_at"],
    ["base_updated_at"],
  );
  let base: string | null = null;
  if (v.base_updated_at !== null) {
    if (
      typeof v.base_updated_at !== "string" ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v.base_updated_at) ||
      !Number.isFinite(Date.parse(v.base_updated_at)) ||
      new Date(v.base_updated_at).toISOString() !== v.base_updated_at
    )
      invalid("base_updated_at");
    base = v.base_updated_at;
  }
  const patch: Partial<CourseDraft> = {};
  for (const key of infoFields) {
    if (!Object.hasOwn(v, key)) continue;
    switch (key) {
      case "slug":
        patch.slug = slug(v.slug);
        break;
      case "title":
        patch.title = text(v.title, "title", 120, false, true)!;
        break;
      case "track_key":
        patch.track_key = opaque(v.track_key, "track_key");
        break;
      case "description":
        patch.description = text(v.description, "description", 300)!;
        break;
      case "cover_url":
        patch.cover_url =
          v.cover_url === null ? null : webUrl(v.cover_url, "cover_url");
        break;
      case "certificate":
      case "sequential":
        patch[key] = bool(v[key], key);
        break;
      case "members_only":
        patch.members_only = bool(v.members_only, "members_only");
        break;
      case "visibility": {
        if (typeof v.visibility !== "string" || !visibilities.includes(v.visibility as CourseVisibility)) {
          invalid("visibility");
        }
        patch.visibility = v.visibility as CourseVisibility;
        break;
      }
      case "chapters":
        patch.chapters = structure(v.chapters);
        break;
    }
  }
  if (patch.visibility !== undefined && patch.members_only !== undefined) {
    if ((patch.visibility === "member_only") !== patch.members_only) {
      invalid("visibility");
    }
  } else if (patch.visibility !== undefined) {
    patch.members_only = patch.visibility === "member_only";
  } else if (patch.members_only !== undefined) {
    patch.visibility = patch.members_only ? "member_only" : "public";
  }
  return { patch, base };
}
/** Reconstruct the contract projection; never spread private publication metadata. */
export function projectDraft(value: unknown): CourseDraft {
  if (
    !value ||
    typeof value !== "object" ||
    !Array.isArray((value as CourseDraft).chapters)
  )
    throw new AdminInputError(
      409,
      "course_draft_unavailable",
      "Course draft requires operator repair",
    );
  const v = value as CourseDraft;
  const membersOnly = Boolean(v.members_only);
  return {
    slug: v.slug,
    title: v.title,
    track_key: v.track_key,
    description: v.description,
    cover_url: v.cover_url,
    certificate: v.certificate,
    sequential: v.sequential,
    members_only: membersOnly,
    visibility: membersOnly ? "member_only" : "public",
    chapters: v.chapters.map((c) => ({
      id: c.id,
      title: c.title,
      lessons: c.lessons.map((l) => ({
        id: l.id,
        title: l.title,
        kind: l.kind,
        visible: l.visible,
        duration_minutes: l.duration_minutes,
        question_count: l.question_count,
      })),
    })),
  };
}
function moves(a: string[], b: string[]): number {
  const shared = new Set(a.filter((x) => b.includes(x)));
  a = a.filter((x) => shared.has(x));
  b = b.filter((x) => shared.has(x));
  const row = Array<number>(b.length + 1).fill(0);
  for (const x of a) {
    let prev = 0;
    for (let j = 1; j <= b.length; j++) {
      const old = row[j]!;
      row[j] = x === b[j - 1] ? prev + 1 : Math.max(row[j]!, row[j - 1]!);
      prev = old;
    }
  }
  return a.length - row[b.length]!;
}
export function countChanges(
  published: CourseDraft | null,
  draft: CourseDraft,
): number {
  if (!published) return 1;
  let n = infoFields.filter(
    (f) => f !== "chapters" && published[f] !== draft[f],
  ).length;
  const before = new Map(published.chapters.map((c) => [c.id, c])),
    after = new Map(draft.chapters.map((c) => [c.id, c]));
  for (const [id, c] of after) {
    const old = before.get(id);
    if (!old || old.title !== c.title) n++;
  }
  for (const id of before.keys()) if (!after.has(id)) n++;
  n += moves([...before.keys()], [...after.keys()]);
  const locate = (d: CourseDraft) =>
    new Map(
      d.chapters.flatMap((c) =>
        c.lessons.map((l) => [l.id, { l, chapter: c.id }] as const),
      ),
    );
  const lb = locate(published),
    la = locate(draft);
  for (const [id, a] of la) {
    const b = lb.get(id);
    if (!b) n++;
    else {
      if (a.l.title !== b.l.title) n++;
      if (a.l.visible !== b.l.visible) n++;
      if (a.chapter !== b.chapter) n++;
    }
  }
  for (const id of lb.keys()) if (!la.has(id)) n++;
  for (const c of draft.chapters) {
    const old = before.get(c.id);
    if (!old) continue;
    const stayed = (ids: string[]) =>
      ids.filter(
        (id) => lb.get(id)?.chapter === c.id && la.get(id)?.chapter === c.id,
      );
    n += moves(
      stayed(old.lessons.map((l) => l.id)),
      stayed(c.lessons.map((l) => l.id)),
    );
  }
  return n;
}
export function conflict(code: string, message: string): never {
  throw new AdminInputError(409, code, message);
}
