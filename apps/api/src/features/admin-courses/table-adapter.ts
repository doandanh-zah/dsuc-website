import { randomUUID } from "node:crypto";
import {
  limits,
  programAddress,
  safePath,
} from "../playground/model.ts";
import type { PoolClient } from "pg";
import type {
  AdminField,
  AdminTableAdapter,
} from "../admin-users/table-adapters.ts";
import { withAdminTransaction } from "../admin-users/audit.ts";
import {
  AdminInputError,
  bool,
  integer,
  invalid,
  missing,
  object,
  text,
  uuid,
  uuidPattern,
  validUnicode,
} from "../admin-users/common.ts";
import {
  audit,
  createCourse,
  deleteCourse,
  lockCourse,
  mutateTrack,
  saveCourse,
  syncStructure,
  updateClock,
} from "./store.ts";
import {
  conflict,
  projectDraft,
  type CourseDraft,
  type DraftChapter,
  type DraftLesson,
  type LessonKind,
} from "./model.ts";
import {
  extractReferencedVideoAssetIds,
  normalizeAndValidateLessonContent,
} from "./content-normalize.ts";

type Context = Parameters<AdminTableAdapter["mutate"]>[0];
type ContentTable =
  | "chapters"
  | "lessons"
  | "questions"
  | "tests"
  | "exercises";
const field = (
  name: string,
  type: string,
  required = false,
  options?: string[],
): AdminField => ({
  name,
  type,
  required,
  editable: true,
  ...(options ? { options } : {}),
});
const identity = field("id", "uuid");
const contentFields: Record<ContentTable, readonly AdminField[]> = {
  chapters: [
    identity,
    field("course_id", "uuid", true),
    field("title", "text", true),
    field("sort_order", "number"),
  ],
  lessons: [
    identity,
    field("course_id", "uuid", true),
    field("chapter_id", "uuid", true),
    field("title", "text", true),
    field("kind", "enum", true, ["reading", "video", "slide", "quiz", "test"]),
    field("visible", "bool"),
    field("sort_order", "number"),
    field("content", "json"),
  ],
  questions: [
    identity,
    field("lesson_id", "uuid", true),
    field("prompt", "text", true),
    field("kind", "enum", true, ["choice", "multi_choice", "text", "code"]),
    field("options", "json"),
    field("correct_answer", "json"),
    field("explanation", "text"),
    field("sort_order", "number"),
    field("shuffle_options", "bool"),
  ],
  tests: [
    field("id", "uuid", true),
    field("time_limit_minutes", "number"),
    field("pass_percent", "number"),
    field("max_attempts", "number"),
    field("cooldown_minutes", "number"),
    field("is_final", "bool"),
    field("shuffle_questions", "bool"),
    field("questions_per_attempt", "number"),
    // Read-only derived count; never accepted as input.
    { ...field("attempt_count", "number"), editable: false },
  ],
  exercises: [
    identity,
    field("lesson_id", "uuid", true),
    field("title", "text", true),
    field("program_id", "text"),
    field("public_config", "json"),
    field("official_tests", "json"),
    field("solution_files", "json"),
  ],
};
const columns: Record<ContentTable, string> = {
  chapters: "id,course_id,title,sort_order,visible",
  lessons: "id,course_id,chapter_id,title,kind,content,sort_order,visible",
  questions:
    "id,lesson_id,prompt,kind,options,correct_answer,explanation,sort_order,shuffle_options",
  tests:
    "id,course_id,chapter_id,title,time_limit_minutes,pass_percent,max_attempts,cooldown_minutes,is_final,shuffle_questions,questions_per_attempt,(SELECT count(*)::int FROM test_attempts a WHERE a.test_id=tests.id) AS attempt_count",
  exercises:
    "id,lesson_id,title,cluster,program_id,public_config,official_tests,solution_files",
};
/** Admin-only reference solution: same shape and limits as a learner submission. */
function solutionFiles(value: unknown): Record<string, string> | null {
  if (value === undefined || value === null) return null;
  if (!value || typeof value !== "object" || Array.isArray(value))
    invalid("solution_files");
  const entries = Object.entries(value as Record<string, unknown>);
  if (!entries.length || entries.length > limits.files)
    invalid("solution_files");
  const out: Record<string, string> = Object.create(null);
  let bytes = 0;
  for (const [path, source] of entries) {
    if (
      !safePath(path) ||
      typeof source !== "string" ||
      !validUnicode(source) ||
      Buffer.byteLength(source, "utf8") > limits.fileBytes
    )
      invalid("solution_files");
    bytes += Buffer.byteLength(source, "utf8");
    out[path] = source;
  }
  if (bytes > limits.totalBytes) invalid("solution_files");
  return out;
}
/** Keep reference solutions and derived counts out of the audit trail. */
function redactRow(row: Record<string, unknown> | null) {
  if (!row) return row;
  const { attempt_count: _count, solution_files, ...rest } = row;
  return solution_files == null ? rest : { ...rest, solution_files: "[redacted]" };
}
function boundedJson(value: unknown, name: string): unknown {
  let nodes = 0;
  const visit = (v: unknown, depth: number) => {
    if (++nodes > 10000 || depth > 12) invalid(name);
    if (typeof v === "string" && !validUnicode(v)) invalid(name);
    if (typeof v === "number" && !Number.isFinite(v)) invalid(name);
    if (v && typeof v === "object")
      for (const [k, x] of Object.entries(v)) {
        if (!validUnicode(k)) invalid(name);
        visit(x, depth + 1);
      }
  };
  visit(value, 0);
  if (JSON.stringify(value).length > 180000) invalid(name);
  return value;
}
async function row(client: PoolClient, table: ContentTable, id: string) {
  return (
    await client.query(`SELECT ${columns[table]} FROM ${table} WHERE id=$1`, [
      id,
    ])
  ).rows[0];
}
async function owner(client: PoolClient, table: ContentTable, id: string) {
  const query =
    table === "questions" || table === "exercises"
      ? `SELECT l.course_id FROM ${table} x JOIN lessons l ON l.id=x.lesson_id WHERE x.id=$1`
      : `SELECT course_id FROM ${table} WHERE id=$1`;
  const r = (await client.query<{ course_id: string }>(query, [id])).rows[0];
  if (!r) missing();
  return r.course_id;
}
async function persistDraft(
  client: PoolClient,
  actor: string,
  courseId: string,
  before: CourseDraft,
  d: CourseDraft,
) {
  await syncStructure(client, courseId, d);
  await client.query(
    `UPDATE courses SET draft=$2::jsonb,updated_at=${updateClock} WHERE id=$1`,
    [courseId, JSON.stringify(d)],
  );
  await audit(
    client,
    actor,
    "update",
    "courses",
    courseId,
    { draft: before },
    { draft: d },
  );
}
function position(value: unknown, length: number) {
  return value === undefined
    ? length
    : Math.min(integer(value, "sort_order") - 1, length);
}
function validateQuestion(v: Record<string, unknown>) {
  const q = {
    prompt: text(v.prompt, "prompt", 20000, false, true)!,
    kind: String(v.kind),
    options: v.options ?? null,
    correct_answer: v.correct_answer ?? null,
    explanation:
      v.explanation === undefined || v.explanation === null
        ? null
        : text(v.explanation, "explanation", 20000),
    sort_order:
      v.sort_order === undefined ? 1 : integer(v.sort_order, "sort_order"),
    shuffle_options:
      v.shuffle_options === undefined || v.shuffle_options === null
        ? false
        : bool(v.shuffle_options, "shuffle_options"),
  };
  if (!["choice", "multi_choice", "text", "code"].includes(q.kind))
    invalid("kind");
  if (q.shuffle_options && q.kind !== "choice" && q.kind !== "multi_choice")
    invalid("shuffle_options");
  if (q.kind !== "code") {
    if (q.kind === "multi_choice" && !Array.isArray(q.correct_answer))
      invalid("correct_answer");
    const answers = Array.isArray(q.correct_answer)
      ? q.correct_answer
      : [q.correct_answer];
    if (
      !answers.length ||
      answers.length > 20 ||
      answers.some(
        (a) =>
          typeof a !== "string" ||
          !a.trim() ||
          a.length > 4000 ||
          !validUnicode(a),
      )
    )
      invalid("correct_answer");
    if (q.kind === "multi_choice" && new Set(answers).size !== answers.length)
      invalid("correct_answer");
    if (q.kind === "choice" || q.kind === "multi_choice") {
      if (
        !Array.isArray(q.options) ||
        q.options.length < 2 ||
        q.options.length > 20
      )
        invalid("options");
      const opts = q.options.map((o) => {
        const x = object(o, ["id", "text"], ["id", "text"]);
        return {
          id: text(x.id, "options.id", 100, false, true)!,
          text: text(x.text, "options.text", 4000, false, true)!,
        };
      });
      if (new Set(opts.map((o) => o.id)).size !== opts.length)
        invalid("options");
      if (answers.some((a) => !opts.some((o) => o.id === a)))
        invalid(q.kind === "multi_choice" ? "correct_answer" : "options");
      q.options = opts;
    } else if (q.options !== null) invalid("options");
  } else if (q.correct_answer !== null || q.options !== null)
    invalid("correct_answer");
  return q;
}
async function mutateContent(
  ctx: Context,
  table: ContentTable,
): Promise<Record<string, unknown> | null> {
  const allowed = contentFields[table]
    .filter((f) => f.editable)
    .map((f) => f.name);
  const required =
    ctx.operation === "create"
      ? contentFields[table].filter((f) => f.required).map((f) => f.name)
      : [];
  const input =
    ctx.operation === "delete" ? {} : object(ctx.input, allowed, required);
  const id =
    ctx.operation === "create"
      ? input.id === undefined
        ? randomUUID()
        : uuid(input.id, "id").toLowerCase()
      : uuid(ctx.id, "id").toLowerCase();
  if (
    ctx.operation !== "create" &&
    input.id !== undefined &&
    uuid(input.id, "id").toLowerCase() !== id
  )
    invalid("id");
  return withAdminTransaction(ctx.db, ctx.actorId, async (client) => {
    const existing = await row(client, table, id);
    if (ctx.operation === "create" && existing)
      conflict("id_conflict", "Identity already exists");
    if (ctx.operation !== "create" && !existing) missing();
    let courseId: string;
    if (existing) courseId = await owner(client, table, id);
    else if (table === "chapters" || table === "lessons")
      courseId = uuid(input.course_id, "course_id");
    else if (table === "tests") {
      const l = (
        await client.query("SELECT course_id,kind FROM lessons WHERE id=$1", [
          id,
        ])
      ).rows[0];
      if (!l || l.kind !== "test") invalid("id");
      courseId = l.course_id;
    } else {
      const lessonId = uuid(input.lesson_id, "lesson_id");
      const l = (
        await client.query("SELECT course_id FROM lessons WHERE id=$1", [
          lessonId,
        ])
      ).rows[0];
      if (!l) invalid("lesson_id");
      courseId = l.course_id;
    }
    const course = await lockCourse(client, courseId),
      before = projectDraft(course.draft),
      d = {
        ...structuredClone(before),
        _content_revision: course.draft._content_revision ?? 0,
      };
    if (Object.hasOwn(input, "course_id") && input.course_id !== courseId)
      conflict("id_conflict", "Content cannot move between courses");
    if (
      existing &&
      Object.hasOwn(input, "lesson_id") &&
      input.lesson_id !== existing.lesson_id
    )
      conflict("id_conflict", "Question and exercise ownership is immutable");
    if (table === "chapters") {
      const index = d.chapters.findIndex((c) => c.id === id);
      if (ctx.operation !== "create" && index < 0)
        conflict("content_retained", "Historical content is read-only");
      if (ctx.operation === "delete") d.chapters.splice(index, 1);
      else {
        const chapter: DraftChapter =
          ctx.operation === "create"
            ? { id, title: text(input.title, "title", 120)!, lessons: [] }
            : d.chapters[index]!;
        if (Object.hasOwn(input, "title"))
          chapter.title = text(input.title, "title", 120)!;
        if (index >= 0) d.chapters.splice(index, 1);
        d.chapters.splice(
          position(
            input.sort_order ?? (index >= 0 ? index + 1 : undefined),
            d.chapters.length,
          ),
          0,
          chapter,
        );
      }
      await persistDraft(client, ctx.actorId, courseId, before, d);
    } else if (table === "lessons") {
      const oldChapter = d.chapters.find((c) =>
        c.lessons.some((l) => l.id === id),
      );
      const oldLesson = oldChapter?.lessons.find((l) => l.id === id);
      if (ctx.operation !== "create" && !oldLesson)
        conflict("content_retained", "Historical content is read-only");
      const target =
        ctx.operation === "delete"
          ? oldChapter
          : d.chapters.find(
              (c) => c.id === (input.chapter_id ?? existing?.chapter_id),
            );
      if (!target) invalid("chapter_id");
      const index = oldChapter?.lessons.findIndex((l) => l.id === id) ?? -1;
      if (oldChapter)
        oldChapter.lessons = oldChapter.lessons.filter((l) => l.id !== id);
      if (ctx.operation !== "delete") {
        const kind = String(input.kind ?? oldLesson?.kind) as LessonKind;
        if (!["reading", "video", "slide", "quiz", "test"].includes(kind))
          invalid("kind");
        const lesson: DraftLesson = {
          id,
          title: Object.hasOwn(input, "title")
            ? text(input.title, "title", 120)!
            : oldLesson!.title,
          kind,
          visible: Object.hasOwn(input, "visible")
            ? bool(input.visible, "visible")
            : (oldLesson?.visible ?? false),
          duration_minutes: oldLesson?.duration_minutes ?? null,
          question_count: oldLesson?.question_count ?? null,
        };
        target.lessons.splice(
          position(
            input.sort_order ?? (index >= 0 ? index + 1 : undefined),
            target.lessons.length,
          ),
          0,
          lesson,
        );
      }
      await persistDraft(client, ctx.actorId, courseId, before, d);
      if (Object.hasOwn(input, "content")) {
        d._content_revision++;
        const rawContent = boundedJson(input.content, "content");
        const activeKind = (
          ctx.operation !== "delete"
            ? String(input.kind ?? oldLesson?.kind)
            : String(oldLesson?.kind ?? "reading")
        ) as LessonKind;
        const normalized = normalizeAndValidateLessonContent(activeKind, rawContent);
        const videoIds = extractReferencedVideoAssetIds(normalized);
        if (videoIds.length > 0) {
          const found = (
            await client.query<{ id: string }>(
              "SELECT id::text FROM video_assets WHERE id = ANY($1::uuid[])",
              [videoIds],
            )
          ).rows.map((r) => r.id);
          const foundSet = new Set(found);
          const missingId = videoIds.find((vid) => !foundSet.has(vid));
          if (missingId) {
            throw new AdminInputError(
              422,
              "invalid_field",
              `Referenced video_asset_id (${missingId}) does not exist`,
              "content.video_asset_id",
            );
          }
        }
        await client.query("UPDATE lessons SET content=$2::jsonb WHERE id=$1", [
          id,
          JSON.stringify(normalized),
        ]);
        await client.query("UPDATE courses SET draft=$2::jsonb WHERE id=$1", [
          courseId,
          JSON.stringify(d),
        ]);
      }
    } else {
      const lessonId =
        table === "tests" ? id : String(input.lesson_id ?? existing!.lesson_id);
      const inDraft = d.chapters.some((c) =>
        c.lessons.some((l) => l.id === lessonId),
      );
      if (!inDraft)
        conflict("content_retained", "Historical content is read-only");
      if (table === "questions") {
        if (ctx.operation === "delete") {
          if (
            (
              await client.query(
                "SELECT 1 FROM lesson_answers WHERE question_id=$1 LIMIT 1",
                [id],
              )
            ).rowCount ||
            JSON.stringify(course.published ?? {}).includes(id)
          )
            conflict(
              "record_in_use",
              "Published or answered questions must be retained",
            );
          if (
            (
              await client.query(
                "SELECT 1 FROM exercises WHERE public_config->>'question_id'=$1 LIMIT 1",
                [id],
              )
            ).rowCount
          )
            conflict(
              "record_in_use",
              "Exercise still references this question",
            );
          await client.query("DELETE FROM questions WHERE id=$1", [id]);
        } else {
          const q = validateQuestion({ ...(existing ?? {}), ...input });
          if (ctx.operation === "create")
            await client.query(
              "INSERT INTO questions(id,lesson_id,prompt,kind,options,correct_answer,explanation,sort_order,shuffle_options) VALUES($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7,$8,$9)",
              [
                id,
                lessonId,
                q.prompt,
                q.kind,
                JSON.stringify(q.options),
                JSON.stringify(q.correct_answer),
                q.explanation,
                q.sort_order,
                q.shuffle_options,
              ],
            );
          else
            await client.query(
              "UPDATE questions SET prompt=$2,kind=$3,options=$4::jsonb,correct_answer=$5::jsonb,explanation=$6,sort_order=$7,shuffle_options=$8 WHERE id=$1",
              [
                id,
                q.prompt,
                q.kind,
                JSON.stringify(q.options),
                JSON.stringify(q.correct_answer),
                q.explanation,
                q.sort_order,
                q.shuffle_options,
              ],
            );
        }
      } else if (table === "tests") {
        if (ctx.operation === "delete")
          conflict(
            "record_in_use",
            "Remove the test lesson from the draft instead",
          );
        // A structural draft save already materializes the test identity.
        const old = existing ?? {
          time_limit_minutes: 15,
          pass_percent: 70,
          max_attempts: 3,
          cooldown_minutes: 30,
          is_final: false,
          shuffle_questions: false,
          questions_per_attempt: null,
        };
        const time =
          input.time_limit_minutes === undefined
            ? old.time_limit_minutes
            : integer(input.time_limit_minutes, "time_limit_minutes", 1, 1440);
        const pass =
          input.pass_percent === undefined
            ? old.pass_percent
            : integer(input.pass_percent, "pass_percent", 0, 100);
        const max =
          input.max_attempts === undefined
            ? old.max_attempts
            : integer(input.max_attempts, "max_attempts", 1, 100);
        const cooldown =
          input.cooldown_minutes === undefined
            ? old.cooldown_minutes
            : integer(input.cooldown_minutes, "cooldown_minutes", 0, 10080);
        const final =
          input.is_final === undefined
            ? old.is_final
            : bool(input.is_final, "is_final");
        const shuffleQuestions =
          input.shuffle_questions === undefined
            ? old.shuffle_questions
            : bool(input.shuffle_questions, "shuffle_questions");
        const perAttempt =
          input.questions_per_attempt === undefined
            ? old.questions_per_attempt
            : input.questions_per_attempt === null
              ? null
              : integer(
                  input.questions_per_attempt,
                  "questions_per_attempt",
                  1,
                  200,
                );
        // The draft may hold fewer questions now; the hard bound is enforced at
        // publish time against the questions actually published.
        await client.query(
          "UPDATE tests SET time_limit_minutes=$2,pass_percent=$3,max_attempts=$4,cooldown_minutes=$5,is_final=$6,shuffle_questions=$7,questions_per_attempt=$8 WHERE id=$1",
          [id, time, pass, max, cooldown, final, shuffleQuestions, perAttempt],
        );
      } else {
        if (ctx.operation === "delete") {
          if (
            (
              await client.query(
                "SELECT 1 FROM exercise_submissions WHERE exercise_id=$1 LIMIT 1",
                [id],
              )
            ).rowCount ||
            JSON.stringify(course.published ?? {}).includes(id)
          )
            conflict(
              "record_in_use",
              "Published or submitted exercises must be retained",
            );
          await client.query("DELETE FROM exercises WHERE id=$1", [id]);
        } else {
          const v = { ...(existing ?? {}), ...input };
          const title = text(v.title, "title", 120, false, true)!;
          const program =
            v.program_id == null ? null : text(v.program_id, "program_id", 44)!;
          if (program !== null && !programAddress(program))
            invalid("program_id");
          const config = boundedJson(v.public_config ?? {}, "public_config");
          if (!config || typeof config !== "object" || Array.isArray(config))
            invalid("public_config");
          const c = config as Record<string, unknown>;
          if (
            existing?.public_config?.question_id !== undefined &&
            c.question_id !== existing.public_config.question_id
          )
            conflict("id_conflict", "Exercise question ownership is immutable");
          if (Object.hasOwn(c, "question_id")) {
            const qid = uuid(c.question_id, "public_config.question_id");
            if (
              !(
                await client.query(
                  "SELECT 1 FROM questions WHERE id=$1 AND lesson_id=$2 AND kind='code'",
                  [qid, lessonId],
                )
              ).rowCount
            )
              invalid("public_config.question_id");
          }
          const official = boundedJson(
            v.official_tests ?? [],
            "official_tests",
          );
          if (!Array.isArray(official) || official.length > 200)
            invalid("official_tests");
          const solution = solutionFiles(v.solution_files);
          if (ctx.operation === "create")
            await client.query(
              "INSERT INTO exercises(id,lesson_id,title,program_id,public_config,official_tests,solution_files) VALUES($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb)",
              [
                id,
                lessonId,
                title,
                program,
                JSON.stringify(config),
                JSON.stringify(official),
                solution === null ? null : JSON.stringify(solution),
              ],
            );
          else
            await client.query(
              "UPDATE exercises SET title=$2,program_id=$3,public_config=$4::jsonb,official_tests=$5::jsonb,solution_files=$6::jsonb WHERE id=$1",
              [
                id,
                title,
                program,
                JSON.stringify(config),
                JSON.stringify(official),
                solution === null ? null : JSON.stringify(solution),
              ],
            );
        }
      }
      d._content_revision++;
      await client.query(
        `UPDATE courses SET draft=$2::jsonb,updated_at=${updateClock} WHERE id=$1`,
        [courseId, JSON.stringify(d)],
      );
    }
    const after =
      ctx.operation === "delete" ? null : await row(client, table, id);
    await audit(
      client,
      ctx.actorId,
      ctx.operation,
      table,
      id,
      redactRow(existing ?? null),
      redactRow(after ?? null),
    );
    return after ?? null;
  });
}
export const courseTableAdapter: AdminTableAdapter = {
  fields: [
    field("title", "text", true),
    field("slug", "text", true),
    field("track_key", "text", true),
    field("description", "text"),
    field("cover_url", "text"),
    field("certificate", "bool"),
    field("sequential", "bool"),
    field("members_only", "bool"),
    field("chapters", "json"),
    field("base_updated_at", "text"),
  ],
  async mutate(ctx) {
    if (ctx.operation === "create")
      return createCourse(ctx.db, ctx.actorId, ctx.input, true);
    if (!ctx.id || !uuidPattern.test(ctx.id)) missing();
    if (ctx.operation === "delete") {
      await deleteCourse(ctx.db, ctx.actorId, ctx.id);
      return null;
    }
    return saveCourse(ctx.db, ctx.actorId, ctx.id, ctx.input);
  },
};
export const trackTableAdapter: AdminTableAdapter = {
  fields: [field("title", "text", true), field("description", "text")],
  async mutate(ctx) {
    return mutateTrack(ctx.db, ctx.actorId, ctx.operation, ctx.id, ctx.input);
  },
};
export const academyContentAdapters = Object.fromEntries(
  (Object.keys(contentFields) as ContentTable[]).map((table) => [
    table,
    {
      fields: contentFields[table],
      mutate: (ctx: Context) => mutateContent(ctx, table),
    } satisfies AdminTableAdapter,
  ]),
) as Record<ContentTable, AdminTableAdapter>;

/** Coordinator projection for raw courses table rows before generic UI editing. */
export function projectCourseTableRow(
  row: Record<string, unknown>,
): Record<string, unknown> {
  const updated =
    row.updated_at instanceof Date
      ? row.updated_at.toISOString()
      : row.updated_at;
  return {
    id: row.id,
    ...projectDraft(row.draft),
    base_updated_at: updated ?? null,
  };
}
