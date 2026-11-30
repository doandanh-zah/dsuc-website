// The Academy catalog of the mock backend, shared by learners and Admin · Khoá học. It lives in
// localStorage under "dsuc.mockAcademyCatalog": every course keeps a DRAFT (what admins edit) and a
// PUBLISHED copy (what /courses, /lessons and /tests serve). Learners only ever see the published copy,
// without hidden lessons, and never a draft.
//
//   localStorage.removeItem("dsuc.mockAcademyCatalog")   // back to the seeded catalog
//
// Learner progress stays in "dsuc.mockAcademy" (./mock-academy.ts).

import type { Track } from "@/lib/academy/catalog";
import type { CourseDraft, CourseStatus, DraftChapter } from "@/lib/admin/courses";
import type { Role } from "./types";
import { MOCK_ACADEMY_COURSES, MOCK_TRACKS, type CourseSeed } from "./mock-academy-seed";
import type { CourseLevel } from "./home";

export const MOCK_CATALOG_STORAGE_KEY = "dsuc.mockAcademyCatalog";

export type StoredCourse = {
  id: string;
  created_at: string;
  updated_at: string;
  published_at: string | null;
  /** Taken down after being published (status "hidden"). */
  hidden: boolean;
  learner_count: number;
  // Not edited in Admin yet; kept as seeded.
  level: CourseLevel;
  mentor: CourseSeed["mentor"];
  tags: string[];
  prerequisites: string[];
  draft: CourseDraft;
  published: CourseDraft | null;
  /** Lesson `content` written in Admin (PATCH /admin/tables/lessons/:id), by lesson id; the seed otherwise. */
  content?: Record<string, unknown>;
  /** `content` as of the last publish: what learners get. */
  published_content?: Record<string, unknown>;
  /** Content written since the last publish (adds one to `pending_changes`, like the backend). */
  content_changed?: boolean;
  /** Admin question rows (with answer keys) of this course's lessons; seeded when absent (./mock-admin-questions.ts). */
  questions?: import("./mock-admin-questions").MockQuestionRow[];
  /** Test policy rows by test lesson id; the backend default when absent. */
  tests?: Record<string, import("./mock-admin-questions").MockTestPolicy>;
  exercises?: import("./mock-admin-questions").MockExerciseRow[];
  /** Questions in the last published snapshot (cannot be deleted). */
  published_question_ids?: string[];
  published_exercise_ids?: string[];
};

export type MockCatalog = { v: 1; tracks: Track[]; courses: StoredCourse[] };

const LEARNERS: Record<string, number> = { "c-4": 210, "c-1": 124, "c-5": 58, "c-2": 36, "c-6": 12, "c-3": 47 };
const SEEDED_AT = "2026-10-01T08:00:00.000Z";

function draftOf(seed: CourseSeed): CourseDraft {
  return {
    slug: seed.slug,
    title: seed.title,
    track_key: seed.track_key,
    description: seed.description,
    cover_url: seed.cover_url,
    certificate: true,
    sequential: true,
    members_only: Boolean(seed.members_only),
    visibility: seed.members_only ? "member_only" : "public",
    chapters: seed.chapters.map(
      (ch, i): DraftChapter => ({
        id: ch.id ?? `${seed.id}-ch${i + 1}`,
        title: ch.title,
        lessons: ch.lessons.map((l) => ({
          id: l.id,
          title: l.title,
          kind: l.kind,
          visible: true,
          duration_minutes: l.minutes ?? null,
          question_count: l.questions ?? null,
        })),
      }),
    ),
  };
}

function seedCatalog(): MockCatalog {
  const courses: StoredCourse[] = MOCK_ACADEMY_COURSES.map((seed) => {
    const published = draftOf(seed);
    return {
      id: seed.id,
      created_at: SEEDED_AT,
      updated_at: "2026-11-10T07:00:00.000Z",
      published_at: "2026-11-10T07:00:00.000Z",
      hidden: false,
      learner_count: LEARNERS[seed.id] ?? 0,
      level: seed.level,
      mentor: seed.mentor,
      tags: seed.tags,
      prerequisites: seed.prerequisites,
      draft: structuredClone(published),
      published,
    };
  });
  // One unpublished change on Rust & Anchor: a new exercise lesson, still hidden.
  const rust = courses.find((c) => c.id === "c-1");
  rust?.draft.chapters[2]?.lessons.splice(2, 0, {
    id: "l-3-4",
    title: "Bài tập: Counter có giới hạn",
    kind: "reading",
    visible: false,
    duration_minutes: 20,
    question_count: null,
  });
  if (rust) rust.updated_at = "2026-11-17T07:02:00.000Z";
  // A course that was never published.
  courses.push({
    id: "c-7",
    created_at: "2026-11-15T03:00:00.000Z",
    updated_at: "2026-11-15T03:00:00.000Z",
    published_at: null,
    hidden: false,
    learner_count: 0,
    level: "beginner",
    mentor: null,
    tags: ["Pitch"],
    prerequisites: [],
    published: null,
    draft: {
      slug: "pitch-du-an-web3",
      title: "Pitch dự án Web3",
      track_key: "product",
      description: "Kể câu chuyện dự án trong ba phút trước ban giám khảo hackathon.",
      cover_url: null,
      certificate: false,
      sequential: false,
      members_only: true,
      visibility: "member_only",
      chapters: [
        {
          id: "c-7-ch1",
          title: "Cấu trúc một bài pitch",
          lessons: [
            { id: "pt-1-1", title: "Vấn đề, giải pháp, đội ngũ", kind: "video", visible: true, duration_minutes: 9, question_count: null },
            { id: "pt-1-2", title: "Slide mẫu", kind: "slide", visible: false, duration_minutes: null, question_count: null },
          ],
        },
      ],
    },
  });
  return { v: 1, tracks: structuredClone(MOCK_TRACKS), courses };
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export function readCatalog(): MockCatalog {
  try {
    const raw = globalThis.localStorage?.getItem(MOCK_CATALOG_STORAGE_KEY);
    if (raw != null) {
      const parsed: unknown = JSON.parse(raw);
      if (isRecord(parsed) && Array.isArray(parsed.tracks) && Array.isArray(parsed.courses)) return parsed as MockCatalog;
    }
  } catch {
    // fall through to the seed
  }
  return seedCatalog();
}

export function writeCatalog(catalog: MockCatalog): void {
  try {
    globalThis.localStorage?.setItem(MOCK_CATALOG_STORAGE_KEY, JSON.stringify(catalog));
  } catch {
    // Storage full or blocked: the change lasts until the next read only.
  }
}

export function courseStatus(c: Pick<StoredCourse, "published" | "hidden">): CourseStatus {
  return !c.published ? "draft" : c.hidden ? "hidden" : "published";
}

const canLearnMembersOnly = (role: Role) => role === "member" || role === "mentor";

/** The published copy of a stored course as a learner sees it: hidden lessons and empty chapters left out. */
function liveSeed(c: StoredCourse, p: CourseDraft): CourseSeed {
  return {
    id: c.id,
    slug: p.slug,
    title: p.title,
    track_key: p.track_key ?? "",
    description: p.description,
    cover_url: p.cover_url ?? "/images/act-01.jpg",
    level: c.level,
    mentor: c.mentor,
    tags: c.tags,
    prerequisites: c.prerequisites,
    certificate: p.certificate,
    sequential: p.sequential,
    members_only: p.members_only,
    chapters: p.chapters
      .map((ch) => ({
        id: ch.id,
        title: ch.title,
        lessons: ch.lessons
          .filter((l) => l.visible)
          .map((l) =>
            l.kind === "test" || l.kind === "quiz"
              ? { id: l.id, title: l.title, kind: l.kind, questions: l.question_count ?? undefined }
              : { id: l.id, title: l.title, kind: l.kind, minutes: l.duration_minutes ?? undefined },
          ),
      }))
      .filter((ch) => ch.lessons.length > 0),
  };
}

/**
 * Courses a learner with `role` can open, in catalog order. `members_only` courses are left out for
 * community accounts; pass `null` to get every published course regardless of role.
 */
export function liveCourses(role: Role | null, catalog = readCatalog()): CourseSeed[] {
  const order = new Map(catalog.tracks.map((t, i) => [t.key, i]));
  return catalog.courses
    .filter((c): c is StoredCourse & { published: CourseDraft } => c.published !== null && !c.hidden)
    .filter((c) => role === null || !c.published.members_only || canLearnMembersOnly(role))
    .map((c) => liveSeed(c, c.published))
    .sort((a, b) => (order.get(a.track_key) ?? 99) - (order.get(b.track_key) ?? 99));
}

export function liveTracks(catalog = readCatalog()): Track[] {
  return catalog.tracks.map((t) => ({ key: t.key, title: t.title, description: t.description }));
}
