import type { PoolClient } from "pg";
import type { Account } from "../../accounts.ts";
import type { RouteDatabase } from "../../routes/types.ts";
import { withAdminTransaction } from "../admin-users/audit.ts";
import { AdminInputError, missing, uuidPattern } from "../admin-users/common.ts";
import { academyContentAdapters } from "../admin-courses/table-adapter.ts";
import {
  createCourse, getCourse, listCourses, listTracks, mutateTrack, publishCourse, saveCourse, unpublishCourse,
} from "../admin-courses/store.ts";
import { projectDraft } from "../admin-courses/model.ts";
import {
  collectCourseValidationIssues,
  validateLessonDraft,
} from "../admin-courses/publication.ts";
import { notifyCoursePublished } from "../admin-emails/service.ts";
import { approvalHint, exerciseApprovalState } from "../playground/approvals.ts";
import { ACADEMY_SCOPE, ADMIN_SCOPE, scopeAllows, type AgentAccessConfig, type AgentScope } from "./config.ts";
import { adminTools } from "./admin-tools.ts";
import { subtitleAcademyTools } from "./subtitle-tools.ts";
import { validate, type JsonSchema } from "./schema.ts";

export interface ToolContext { db: RouteDatabase; actor: string; account: Account; scope: AgentScope; config: AgentAccessConfig }
export interface ToolDef {
  name: string;
  scope: AgentScope;
  description: string;
  inputSchema: JsonSchema & { type: "object" };
  readOnly: boolean;
  /** True when the tool mutates or deletes live/shared state destructively. */
  destructive?: boolean;
  /** Spends the expensive rate budget before running. */
  expensive?: boolean;
  run(ctx: ToolContext, args: Record<string, unknown>): Promise<unknown>;
}

const uuid = (description: string): JsonSchema => ({
  type: "string", pattern: "^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$", description,
});
const obj = (properties: Record<string, JsonSchema>, required: string[], additionalProperties = false): JsonSchema & { type: "object" } =>
  ({ type: "object", properties, required, additionalProperties });

/** Content fields may only reference https resources; agents cannot upload files. */
export function assertHttpsUrls(value: unknown, path: string, depth = 0): void {
  if (depth > 14) throw new AdminInputError(422, "invalid_field", "Too deeply nested", path);
  if (Array.isArray(value)) value.forEach((v, i) => assertHttpsUrls(v, `${path}[${i}]`, depth + 1));
  else if (value && typeof value === "object")
    for (const [k, v] of Object.entries(value)) {
      if (typeof v === "string" && /(?:^|_)url$/.test(k) && !/^https:\/\//i.test(v))
        throw new AdminInputError(422, "invalid_field", "Only https URLs are accepted", `${path}.${k}`);
      assertHttpsUrls(v, `${path}.${k}`, depth + 1);
    }
}

function dryRun(db: RouteDatabase): RouteDatabase {
  return {
    query: db.query.bind(db),
    async connect() {
      const real = await db.connect();
      // Same transaction, same locks and validation as publish; the commit becomes a rollback.
      const wrapped = {
        query: (sql: unknown, ...rest: unknown[]) => {
          // Fail closed: any statement that could end the transaction other than
          // the exact COMMIT we rewrite would risk persisting a dry run.
          if (typeof sql !== "string") throw new Error("Dry run accepts only plain SQL text");
          if (sql === "COMMIT") sql = "ROLLBACK";
          else if (/(^|;)\s*(commit|end|release|prepare\s+transaction)\b/i.test(sql)) throw new Error("Unexpected transaction control in dry run");
          return (real.query as (...a: unknown[]) => unknown)(sql, ...rest);
        },
        release: (err?: Error | boolean) => real.release(err),
      };
      return wrapped as unknown as PoolClient;
    },
  };
}

const read = (ctx: ToolContext, run: (c: PoolClient) => Promise<unknown>) => withAdminTransaction(ctx.db, ctx.actor, (c) => run(c));
const idOf = (args: Record<string, unknown>, key: string) => {
  const v = args[key];
  if (typeof v !== "string" || !uuidPattern.test(v)) throw new AdminInputError(422, "invalid_field", "Invalid id", key);
  return v.toLowerCase();
};
const without = (args: Record<string, unknown>, ...keys: string[]) =>
  Object.fromEntries(Object.entries(args).filter(([k]) => !keys.includes(k)));

const infoProps: Record<string, JsonSchema> = {
  slug: { type: "string", maxLength: 60, pattern: "^[a-z0-9]+(?:-[a-z0-9]+)*$", description: "URL slug: lowercase letters, digits, dashes." },
  title: { type: "string", minLength: 1, maxLength: 120 },
  track_key: { type: "string", description: "Key of an existing track (see list_tracks)." },
  description: { type: "string", maxLength: 300 },
  cover_url: { type: ["string", "null"], maxLength: 2048, description: "https image URL (no upload tool; PNG/JPG/WebP, not SVG)." },
  certificate: { type: "boolean", description: "true requires exactly one visible test lesson with is_final = true at publish." },
  sequential: { type: "boolean" },
  members_only: { type: "boolean" },
  visibility: { type: "string", enum: ["public", "member_only"], description: "Course access level: public (all signed-in users) or member_only (member & mentor only). Synced with members_only." },
  chapters: {
    type: "array", maxItems: 100,
    description: "REPLACES the whole structure. Chapter and lesson ids are client-generated UUIDs, unique within the course (one shared id space).",
    items: obj({
      id: uuid("Chapter id (new UUID for a new chapter; keep the id of an existing one)."),
      title: { type: "string", minLength: 1, maxLength: 120 },
      lessons: {
        type: "array", maxItems: 1000,
        items: obj({
          id: uuid("Lesson id."),
          title: { type: "string", minLength: 1, maxLength: 120 },
          kind: { type: "string", enum: ["video", "reading", "slide", "quiz", "test"] },
          visible: { type: "boolean", description: "Only visible lessons are validated and published." },
          duration_minutes: { type: ["integer", "null"], minimum: 0 },
          question_count: { type: ["integer", "null"], minimum: 0 },
        }, ["id", "title", "kind", "visible", "duration_minutes", "question_count"]),
      },
    }, ["id", "title", "lessons"]),
  },
};

const UUID_PATTERN = "^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$";
const contentSchema: JsonSchema = {
  description: "Lesson content object (or null to clear); its `type` must equal the lesson kind. All *_url values must be https. Optional reading file `language` defaults to \"text\", `highlight` defaults to [], and slide page `alt` defaults to \"\".",
  anyOf: [
    obj({ type: { enum: ["video"] }, video_url: { type: "string" }, poster_url: { type: ["string", "null"] }, summary: { type: ["string", "null"], maxLength: 20000 },
      video_asset_id: { type: ["string", "null"], pattern: UUID_PATTERN, description: "Optional UUID from upsert_video." },
      start_seconds: { type: ["integer", "null"], minimum: 0, maximum: 864000 },
      end_seconds: { type: ["integer", "null"], minimum: 1, maximum: 864000 },
      resources: { type: "array", items: obj({ title: { type: "string", maxLength: 1000 }, url: { type: "string" }, kind: { enum: ["pdf", "github", "link"] } }, ["title", "url", "kind"]) } },
      ["type", "video_url", "resources"]),
    obj({ type: { enum: ["reading"] }, markdown: { type: "string", maxLength: 100000 },
      files: { type: "array", items: obj({ name: { type: "string", maxLength: 200 }, path: { type: ["string", "null"], maxLength: 1000 }, language: { type: ["string", "null"], maxLength: 100 },
        code: { type: "string", maxLength: 100000 }, highlight: { type: ["array", "null"], items: { type: "array", items: { type: "integer", minimum: 0, maximum: 100000 } } } }, ["name", "code"]) },
      media: { type: "array", maxItems: 6, items: obj({
        id: { type: "string", pattern: "^[a-z0-9][a-z0-9_-]{0,63}$" },
        title: { type: "string", minLength: 1, maxLength: 200 },
        video_url: { type: "string" },
        poster_url: { type: ["string", "null"] },
        video_asset_id: { type: ["string", "null"], pattern: UUID_PATTERN },
        start_seconds: { type: ["integer", "null"], minimum: 0, maximum: 864000 },
        end_seconds: { type: ["integer", "null"], minimum: 1, maximum: 864000 },
      }, ["id", "title", "video_url"]) } },
      ["type", "markdown", "files"]),
    obj({ type: { enum: ["slide"] }, pages: { type: "array", items: obj({ image_url: { type: "string" }, alt: { type: ["string", "null"], maxLength: 2000 } }, ["image_url"]) }, pdf_url: { type: ["string", "null"] } },
      ["type", "pages"]),
    obj({ type: { enum: ["quiz"] }, intro: { type: ["string", "null"], maxLength: 20000 } }, ["type"]),
    { type: "null" },
  ],
};

const questionProps: Record<string, JsonSchema> = {
  prompt: { type: "string", minLength: 1, maxLength: 20000 },
  kind: { type: "string", enum: ["choice", "multi_choice", "text", "code"] },
  options: { type: ["array", "null"], description: "choice and multi_choice only: 2-20 {id, text}; must be null/omitted for text and code.",
    items: obj({ id: { type: "string", maxLength: 100 }, text: { type: "string", maxLength: 4000 } }, ["id", "text"]) },
  correct_answer: { type: ["string", "array", "null"], description: "choice: an option id or an array of accepted single-select option ids. multi_choice: a non-empty array of unique option ids (all must be selected). text: a string or array of accepted strings. code: must be null." },
  explanation: { type: ["string", "null"], maxLength: 20000 },
  sort_order: { type: "integer", minimum: 1 },
  shuffle_options: { type: "boolean", description: "choice and multi_choice only (default false). Randomize option order for learners." },
};
const exerciseFile = obj({
  path: { type: "string", maxLength: 120, pattern: "^[A-Za-z0-9_][A-Za-z0-9_.-]*(/[A-Za-z0-9_][A-Za-z0-9_.-]*)*$", description: "Relative path, e.g. client/index.ts or tests/counter.test.ts." },
  content: { type: "string", maxLength: 32768, description: "File content (max 32 KiB; all files together max 64 KiB)." },
  readonly: { type: "boolean", description: "true for test files and every .rs/.toml file; the entry file must be editable (false)." },
  language: { type: "string", enum: ["typescript", "rust", "toml", "json", "markdown", "text"] },
}, ["path", "content", "readonly", "language"]);
const exerciseConfig: JsonSchema = {
  type: "object", additionalProperties: false,
  description: "What the learner sees in the Playground. question_id is set by the server (from question_id / the existing row).",
  properties: {
    description: { type: "string", maxLength: 20000, description: "Task statement (markdown)." },
    program: obj({ name: { type: "string", minLength: 1, maxLength: 100 }, idl: { type: "object", description: "Anchor IDL JSON of the deployed devnet program." } }, ["name", "idl"]),
    files: { type: "array", minItems: 1, maxItems: 16, items: exerciseFile },
    entry: { type: "string", maxLength: 120, description: "Path of the editable file the learner starts in; must be one of files." },
    test_files: { type: "array", minItems: 1, items: { type: "string", maxLength: 120 }, description: "Paths (from files, readonly) of the visible test files." },
    tests: { type: "array", minItems: 1, maxItems: 100, items: obj({ name: { type: "string", minLength: 1, maxLength: 200 } }, ["name"]), description: "Public test names, unique; same count as official_tests." },
    hints: { type: "array", maxItems: 10, items: { type: "string", maxLength: 4000 } },
    playground_url: { type: ["string", "null"], maxLength: 2048, description: "Optional https link shown with the question." },
  },
};
const exerciseProps: Record<string, JsonSchema> = {
  title: { type: "string", minLength: 1, maxLength: 120 },
  program_id: { type: ["string", "null"], pattern: "^[1-9A-HJ-NP-Za-km-z]{32,44}$", description: "Base58 address of the program deployed on Solana devnet." },
  public_config: exerciseConfig,
  official_tests: { type: "array", minItems: 1, maxItems: 100, description: "Private grader test specs (JSON, never shown to learners), one per public test. These and program_id are what a human approves." },
  solution_files: { type: ["object", "null"], description: "Optional admin-only reference solution {\"<path>\": \"<source>\"}, same limits as a learner submission; never published." },
};
const exerciseColumns = "id,lesson_id,title,cluster,program_id,public_config,official_tests,solution_files";
async function exerciseView(c: PoolClient, id: string) {
  const row = (await c.query(`SELECT ${exerciseColumns} FROM exercises WHERE id=$1`, [id])).rows[0];
  if (!row) missing();
  const approval = await exerciseApprovalState(c, row);
  return { ...row, approval: { ...approval, ...(approval.status === "approved" ? {} : { next_step: approval.status === "pending" ? approvalHint : "Complete the exercise (see create_exercise rules); then a President or Vice President approves it in Admin." }) } };
}

const policyProps: Record<string, JsonSchema> = {
  time_limit_minutes: { type: "integer", minimum: 1, maximum: 1440 },
  pass_percent: { type: "integer", minimum: 0, maximum: 100 },
  max_attempts: { type: "integer", minimum: 1, maximum: 100 },
  cooldown_minutes: { type: "integer", minimum: 0, maximum: 10080 },
  is_final: { type: "boolean", description: "The final test gates the certificate." },
};

const destructiveAcademyTools = new Set(["update_course", "delete_question", "delete_exercise", "publish_course", "unpublish_course"]);
const rawAcademyTools: Array<Omit<ToolDef, "scope" | "destructive">> = [
  {
    name: "list_tracks", readOnly: true, inputSchema: obj({}, []),
    description: "List Academy tracks (key, title, description, course_count). A course needs a track_key from this list.",
    run: (ctx) => listTracks(ctx.db, ctx.actor),
  },
  {
    name: "create_track", readOnly: false,
    inputSchema: obj({
      title: { type: "string", minLength: 1, maxLength: 120, description: "Track title shown to learners, e.g. \"Solana cơ bản\"." },
      description: { type: ["string", "null"], maxLength: 300, description: "Short description (null for none)." },
    }, ["title"]),
    description: "Create an Academy track (a group of courses) and return it with its server-generated `key`; pass that key as track_key to create_course. Check list_tracks first to avoid duplicates.",
    run: (ctx, a) => mutateTrack(ctx.db, ctx.actor, "create", null, { title: a.title, description: a.description ?? null }),
  },
  {
    name: "update_track", readOnly: false,
    inputSchema: obj({
      track_key: { type: "string", description: "Key of an existing track (see list_tracks)." },
      title: { type: "string", minLength: 1, maxLength: 120 },
      description: { type: ["string", "null"], maxLength: 300 },
    }, ["track_key"]),
    description: "Rename a track or change its description. Omitted fields keep their value.",
    run: (ctx, a) => {
      if (typeof a.track_key !== "string" || !a.track_key) throw new AdminInputError(422, "invalid_field", "track_key is required", "track_key");
      return mutateTrack(ctx.db, ctx.actor, "update", a.track_key, without(a, "track_key"));
    },
  },
  {
    name: "list_courses", readOnly: true,
    inputSchema: obj({ track_key: { type: "string", description: "Only courses of this track." } }, []),
    description: "List all courses (draft, published, hidden) with counts and pending_changes. Optionally filter by track.",
    run: (ctx, a) => listCourses(ctx.db, ctx.actor, new URLSearchParams(a.track_key === undefined ? [] : [["track", String(a.track_key)]])),
  },
  {
    name: "get_course", readOnly: true, inputSchema: obj({ course_id: uuid("Course id.") }, ["course_id"]),
    description: "Get one course: `draft` and `published` structure (chapters/lessons), `pending_changes` (unpublished edits), `updated_at` (use it as base_updated_at for update_course) and status. Lesson content and questions come from get_lesson / list_questions.",
    run: (ctx, a) => getCourse(ctx.db, ctx.actor, idOf(a, "course_id")),
  },
  {
    name: "get_lesson", readOnly: true, inputSchema: obj({ lesson_id: uuid("Lesson id (from get_course).") }, ["lesson_id"]),
    description: "Get a lesson row including its draft `lesson_content` (and `content` alias, null until set_lesson_content).",
    run: (ctx, a) => read(ctx, async (c) => {
      const row = (await c.query("SELECT id,course_id,chapter_id,title,kind,content,sort_order,visible FROM lessons WHERE id=$1", [idOf(a, "lesson_id")])).rows[0];
      if (!row) missing();
      return { ...row, lesson_content: row.content };
    }),
  },
  {
    name: "list_questions", readOnly: true, inputSchema: obj({ lesson_id: uuid("Quiz or test lesson id.") }, ["lesson_id"]),
    description: "List the questions of a quiz/test lesson including correct_answer and explanation (admin view).",
    run: (ctx, a) => read(ctx, async (c) => {
      const id = idOf(a, "lesson_id");
      if (!(await c.query("SELECT 1 FROM lessons WHERE id=$1", [id])).rowCount) missing();
      return (await c.query("SELECT * FROM questions WHERE lesson_id=$1 ORDER BY sort_order,id", [id])).rows;
    }),
  },
  {
    name: "get_test", readOnly: true, inputSchema: obj({ test_id: uuid("Id of the lesson whose kind is test.") }, ["test_id"]),
    description: "Get a test's policy (time limit, pass percent, attempts, cooldown, is_final) and its questions.",
    run: (ctx, a) => read(ctx, async (c) => {
      const id = idOf(a, "test_id");
      const test = (await c.query("SELECT to_jsonb(t) - 'questions_snapshot' AS row FROM tests t WHERE t.id=$1", [id])).rows[0];
      if (!test) missing();
      const questions = (await c.query("SELECT * FROM questions WHERE lesson_id=$1 ORDER BY sort_order,id", [id])).rows;
      return { ...test.row, questions };
    }),
  },
  {
    name: "create_course", readOnly: false,
    inputSchema: obj({ title: infoProps.title!, slug: infoProps.slug!, track_key: infoProps.track_key!, visibility: infoProps.visibility!, members_only: infoProps.members_only! }, ["title", "slug", "track_key"]),
    description: "Create an empty draft course. Then call update_course (structure) and set_lesson_content / create_question for each lesson. Slug conflicts return slug_taken.",
    run: (ctx, a) => createCourse(ctx.db, ctx.actor, a),
  },
  {
    name: "update_course", readOnly: false,
    inputSchema: obj({
      course_id: uuid("Course id."),
      base_updated_at: { type: "string", description: "The course's current updated_at (ISO, from get_course). A stale value returns stale_draft; reload and retry. Writing content or questions also advances updated_at." },
      ...infoProps,
    }, ["course_id", "base_updated_at"]),
    description: "Save course info and/or the complete chapter/lesson structure of the draft (chapters replaces everything). Requires base_updated_at for optimistic locking. Does not publish.",
    run: (ctx, a) => {
      if (typeof a.cover_url === "string") assertHttpsUrls({ cover_url: a.cover_url }, "");
      return saveCourse(ctx.db, ctx.actor, idOf(a, "course_id"), without(a, "course_id"));
    },
  },
  {
    name: "set_lesson_content", readOnly: false,
    inputSchema: obj({ lesson_id: uuid("Lesson id."), content: contentSchema }, ["lesson_id", "content"]),
    description: "Set the draft content of a video, reading, slide or quiz lesson (test lessons use set_test_policy and questions). Validates shape, normalizes optional file/slide fields, and rejects malformed content before persisting; images and files must be https URLs.",
    run: async (ctx, a) => {
      assertHttpsUrls(a.content, "content");
      const saved = (await academyContentAdapters.lessons.mutate({
        db: ctx.db,
        actorId: ctx.actor,
        operation: "update",
        id: idOf(a, "lesson_id"),
        input: { content: a.content },
      })) as Record<string, unknown>;
      return { ...saved, lesson_content: saved.content ?? null };
    },
  },
  {
    name: "create_question", readOnly: false,
    inputSchema: obj({ lesson_id: uuid("Quiz or test lesson id."), ...questionProps }, ["lesson_id", "prompt", "kind"], true),
    description: "Create a choice, multi_choice, text, or code question on a quiz or test lesson. choice needs options and correct_answer(s) matching option ids; multi_choice needs options and a non-empty array of unique option ids (all must be selected); text needs correct_answer(s). A code question (kind code, options and correct_answer null) also needs exactly one exercise: call create_exercise next. Extra fields are accepted when the Academy API supports them.",
    run: (ctx, a) => academyContentAdapters.questions.mutate({ db: ctx.db, actorId: ctx.actor, operation: "create", id: null, input: a }),
  },
  {
    name: "update_question", readOnly: false,
    inputSchema: obj({ question_id: uuid("Question id."), ...questionProps }, ["question_id"], true),
    description: "Update fields of an existing question (merged onto the stored row). A question's lesson cannot change.",
    run: (ctx, a) => academyContentAdapters.questions.mutate({ db: ctx.db, actorId: ctx.actor, operation: "update", id: idOf(a, "question_id"), input: without(a, "question_id") }),
  },
  {
    name: "delete_question", readOnly: false, inputSchema: obj({ question_id: uuid("Question id.") }, ["question_id"]),
    description: "Delete a question. Refused (record_in_use) when it was answered or is part of a published snapshot.",
    run: async (ctx, a) => {
      await academyContentAdapters.questions.mutate({ db: ctx.db, actorId: ctx.actor, operation: "delete", id: idOf(a, "question_id"), input: null });
      return { deleted: true };
    },
  },
  {
    name: "get_exercise", readOnly: true,
    inputSchema: obj({ exercise_id: uuid("Exercise id."), question_id: uuid("Or: the code question's id.") }, []),
    description: "Get a code exercise (draft row incl. official_tests and solution_files) by exercise_id or by its code question_id, with `approval` {status: approved|pending|incomplete, source, program_id, test_digest, next_step}.",
    run: (ctx, a) => read(ctx, async (c) => {
      if ((a.exercise_id === undefined) === (a.question_id === undefined))
        throw new AdminInputError(422, "invalid_field", "Give exactly one of exercise_id or question_id", "exercise_id");
      const id = a.exercise_id !== undefined ? idOf(a, "exercise_id")
        : (await c.query<{ id: string }>("SELECT id::text FROM exercises WHERE public_config->>'question_id'=$1", [idOf(a, "question_id")])).rows[0]?.id ?? missing();
      return exerciseView(c, id);
    }),
  },
  {
    name: "create_exercise", readOnly: false,
    inputSchema: obj({ question_id: uuid("The code question (kind code) this exercise grades; one exercise per question."), ...exerciseProps }, ["question_id", "title", "program_id", "public_config", "official_tests"]),
    description: "Create the Playground exercise of a code question. Publish rules: program_id deployed on devnet; files 1-16 with unique safe paths; entry is an editable file; test_files are readonly files; .rs/.toml files readonly; tests names unique and tests.length == official_tests.length. The result's approval.status is pending until a President or Vice President approves this exact program_id + official_tests (in Admin or via approve_exercise with admin:write scope); until then validate_course/publish_course fail for that lesson. All *_url must be https.",
    run: async (ctx, a) => {
      const questionId = idOf(a, "question_id");
      assertHttpsUrls(a.public_config, "public_config");
      const lesson = (await read(ctx, async (c) => (await c.query<{ lesson_id: string }>("SELECT lesson_id::text FROM questions WHERE id=$1 AND kind='code'", [questionId])).rows[0]?.lesson_id)) as string | undefined;
      if (!lesson) throw new AdminInputError(422, "invalid_field", "Not a code question", "question_id");
      const row = await academyContentAdapters.exercises.mutate({ db: ctx.db, actorId: ctx.actor, operation: "create", id: null,
        input: { ...without(a, "question_id"), lesson_id: lesson, public_config: { ...(a.public_config as object), question_id: questionId } } }) as { id: string };
      return read(ctx, (c) => exerciseView(c, row.id));
    },
  },
  {
    name: "update_exercise", readOnly: false,
    inputSchema: obj({ exercise_id: uuid("Exercise id."), ...exerciseProps }, ["exercise_id"]),
    description: "Update an exercise; omitted fields keep their value and public_config replaces the whole object. Changing program_id or official_tests needs a new human approval (approval.status returns to pending); a published course keeps serving its last published, approved snapshot until republished.",
    run: async (ctx, a) => {
      const id = idOf(a, "exercise_id");
      const input = without(a, "exercise_id");
      if (input.public_config !== undefined) {
        assertHttpsUrls(input.public_config, "public_config");
        const questionId = (await read(ctx, async (c) => (await c.query<{ q: string | null }>("SELECT public_config->>'question_id' AS q FROM exercises WHERE id=$1", [id])).rows[0]?.q)) as string | null | undefined;
        if (questionId === undefined) missing();
        input.public_config = { ...(input.public_config as object), ...(questionId ? { question_id: questionId } : {}) };
      }
      await academyContentAdapters.exercises.mutate({ db: ctx.db, actorId: ctx.actor, operation: "update", id, input });
      return read(ctx, (c) => exerciseView(c, id));
    },
  },
  {
    name: "delete_exercise", readOnly: false, inputSchema: obj({ exercise_id: uuid("Exercise id.") }, ["exercise_id"]),
    description: "Delete an exercise (needed before deleting its code question). Refused (record_in_use) when it is published or has submissions.",
    run: async (ctx, a) => {
      await academyContentAdapters.exercises.mutate({ db: ctx.db, actorId: ctx.actor, operation: "delete", id: idOf(a, "exercise_id"), input: null });
      return { deleted: true };
    },
  },
  {
    name: "set_test_policy", readOnly: false,
    inputSchema: obj({ test_id: uuid("Id of the lesson whose kind is test."), ...policyProps }, ["test_id"], true),
    description: "Set a test lesson's policy. Omitted fields keep their value. A certificate course needs exactly one visible final test (is_final = true).",
    run: (ctx, a) => academyContentAdapters.tests.mutate({ db: ctx.db, actorId: ctx.actor, operation: "update", id: idOf(a, "test_id"), input: without(a, "test_id") }),
  },
  {
    name: "validate_lesson", readOnly: true, inputSchema: obj({ lesson_id: uuid("Lesson id.") }, ["lesson_id"]),
    description: "Read-only validation of a single lesson's draft content, video assets, questions, test policy, or code exercise approval. Returns all issues with field paths and suggested fixes.",
    run: (ctx, a) => read(ctx, (c) => validateLessonDraft(c, idOf(a, "lesson_id"))),
  },
  {
    name: "validate_course", readOnly: true, expensive: true, inputSchema: obj({ course_id: uuid("Course id.") }, ["course_id"]),
    description: "Dry-run the publish validation without publishing or changing anything. Returns {valid:true} or {valid:false, issue_count, issues:[...], error:{code:'invalid_course', message, field}} listing every validation issue with suggested fixes.",
    run: async (ctx, a) => {
      const courseId = idOf(a, "course_id");
      const issues = (await read(ctx, async (c) => {
        const row = (await c.query<{ draft: unknown }>("SELECT draft FROM courses WHERE id=$1", [courseId])).rows[0];
        if (!row) missing();
        return collectCourseValidationIssues(c, courseId, projectDraft(row.draft));
      })) as Array<{ field: string; message: string; code: string }>;
      try {
        await publishCourse(dryRun(ctx.db), ctx.actor, courseId);
        if (issues.length === 0) return { valid: true };
        return {
          valid: false,
          issue_count: issues.length,
          issues,
          error: { code: "invalid_course", message: issues[0]!.message, field: issues[0]!.field },
        };
      } catch (e) {
        if (e instanceof AdminInputError && e.code === "invalid_course") {
          const allIssues = issues.length > 0
            ? issues
            : [{
                course_id: courseId,
                chapter_id: null,
                lesson_id: e.field?.startsWith("lessons.") ? e.field.slice(8).split(".")[0] ?? null : null,
                field: e.field ?? "course",
                code: "invalid_course",
                message: e.message,
                suggested_fix: "Inspect the referenced lesson or course configuration and re-run validate_course.",
              }];
          return {
            valid: false,
            issue_count: allIssues.length,
            issues: allIssues,
            error: { code: e.code, message: e.message, ...(e.field ? { field: e.field } : {}) },
          };
        }
        throw e;
      }
    },
  },
  {
    name: "publish_course", readOnly: false, expensive: true,
    inputSchema: obj({
      course_id: uuid("Course id."),
      notify_learners: {
        type: "boolean",
        description: "When true (requires admin:write scope), sends a course-published announcement email via Resend to eligible active learners (all for public, member/mentor for member_only). Defaults to false.",
      },
    }, ["course_id"]),
    description: "Publish the course: validates the draft and snapshots it for learners. Fails with invalid_course (+ field) if validation fails; run validate_course first. Optionally set notify_learners=true (admin:write scope only) to email eligible active learners.",
    run: async (ctx, a) => {
      if (a.notify_learners === true && !scopeAllows(ctx.scope, ADMIN_SCOPE)) {
        throw new AdminInputError(
          403,
          "insufficient_scope",
          "notify_learners requires admin:write scope",
          "notify_learners",
        );
      }
      const published = await publishCourse(ctx.db, ctx.actor, idOf(a, "course_id"));
      if (a.notify_learners === true && published.published) {
        const email_notification = await notifyCoursePublished(ctx.db, ctx.actor, {
          id: published.id,
          slug: published.published.slug,
          title: published.published.title,
          description: published.published.description,
          members_only: published.published.members_only,
        });
        return { ...published, email_notification };
      }
      return published;
    },
  },
  {
    name: "unpublish_course", readOnly: false, inputSchema: obj({ course_id: uuid("Course id.") }, ["course_id"]),
    description: "Hide a published course from learners (status hidden); the snapshot is kept and publish_course restores it.",
    run: (ctx, a) => unpublishCourse(ctx.db, ctx.actor, idOf(a, "course_id")),
  },
];

export const academyTools: ToolDef[] = [
  ...rawAcademyTools.map((t): ToolDef => ({
    ...t,
    scope: ACADEMY_SCOPE,
    destructive: destructiveAcademyTools.has(t.name),
  })),
  ...subtitleAcademyTools,
];
export const tools: ToolDef[] = [...academyTools, ...adminTools];
export const toolsForScope = (scope: AgentScope): ToolDef[] => tools.filter((t) => scopeAllows(scope, t.scope));
export const toolByName = new Map(tools.map((t) => [t.name, t]));
export function checkArguments(tool: ToolDef, args: unknown): Record<string, unknown> {
  const value = args ?? {};
  if (typeof value !== "object" || Array.isArray(value)) throw new AdminInputError(422, "invalid_field", "Arguments must be an object", "arguments");
  validate(tool.inputSchema, value, "");
  return value as Record<string, unknown>;
}
