import type { PoolClient } from "pg";
import type { Account } from "../../accounts.ts";
import type { RouteDatabase } from "../../routes/types.ts";
import { withAdminTransaction } from "../admin-users/audit.ts";
import { AdminInputError, missing, uuidPattern } from "../admin-users/common.ts";
import { academyContentAdapters } from "../admin-courses/table-adapter.ts";
import {
  createCourse, getCourse, listCourses, listTracks, mutateTrack, publishCourse, saveCourse, unpublishCourse,
} from "../admin-courses/store.ts";
import { validate, type JsonSchema } from "./schema.ts";

export interface ToolContext { db: RouteDatabase; actor: string; account: Account }
export interface ToolDef {
  name: string;
  description: string;
  inputSchema: JsonSchema & { type: "object" };
  readOnly: boolean;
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

const contentSchema: JsonSchema = {
  description: "Lesson content object (or null to clear); its `type` must equal the lesson kind. All *_url values must be https.",
  anyOf: [
    obj({ type: { enum: ["video"] }, video_url: { type: "string" }, poster_url: { type: "string" }, summary: { type: "string", maxLength: 20000 },
      resources: { type: "array", items: obj({ title: { type: "string", maxLength: 1000 }, url: { type: "string" }, kind: { enum: ["pdf", "github", "link"] } }, ["title", "url", "kind"]) } },
      ["type", "video_url", "resources"]),
    obj({ type: { enum: ["reading"] }, markdown: { type: "string", maxLength: 100000 },
      files: { type: "array", items: obj({ name: { type: "string", maxLength: 200 }, path: { type: "string", maxLength: 1000 }, language: { type: "string", maxLength: 100 },
        code: { type: "string", maxLength: 100000 }, highlight: { type: "array", items: { type: "array", items: { type: "integer" } } } }, ["name", "code"]) } },
      ["type", "markdown", "files"]),
    obj({ type: { enum: ["slide"] }, pages: { type: "array", items: obj({ image_url: { type: "string" }, alt: { type: "string", maxLength: 2000 } }, ["image_url"]) }, pdf_url: { type: "string" } },
      ["type", "pages"]),
    obj({ type: { enum: ["quiz"] }, intro: { type: "string", maxLength: 20000 } }, ["type"]),
    { type: "null" },
  ],
};

const questionProps: Record<string, JsonSchema> = {
  prompt: { type: "string", minLength: 1, maxLength: 20000 },
  kind: { type: "string", enum: ["choice", "text", "code"] },
  options: { type: ["array", "null"], description: "choice only: 2-20 {id, text}; must be null/omitted for text and code.",
    items: obj({ id: { type: "string", maxLength: 100 }, text: { type: "string", maxLength: 4000 } }, ["id", "text"]) },
  correct_answer: { type: ["string", "array", "null"], description: "choice: an option id or an array of accepted option ids. text: a string or array of accepted strings. code: must be null." },
  explanation: { type: ["string", "null"], maxLength: 20000 },
  sort_order: { type: "integer", minimum: 1 },
};
const policyProps: Record<string, JsonSchema> = {
  time_limit_minutes: { type: "integer", minimum: 1, maximum: 1440 },
  pass_percent: { type: "integer", minimum: 0, maximum: 100 },
  max_attempts: { type: "integer", minimum: 1, maximum: 100 },
  cooldown_minutes: { type: "integer", minimum: 0, maximum: 10080 },
  is_final: { type: "boolean", description: "The final test gates the certificate." },
};

export const tools: ToolDef[] = [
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
    description: "Create an Academy track (a group of courses) and return it with its server-generated `key`; pass that key as track_key to create_course. Check list_tracks first to avoid duplicates. Deleting or reordering tracks stays in the Admin UI.",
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
    description: "Get a lesson row including its draft `content` (null until set_lesson_content).",
    run: (ctx, a) => read(ctx, async (c) => {
      const row = (await c.query("SELECT id,course_id,chapter_id,title,kind,content,sort_order,visible FROM lessons WHERE id=$1", [idOf(a, "lesson_id")])).rows[0];
      return row ?? missing();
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
    inputSchema: obj({ title: infoProps.title!, slug: infoProps.slug!, track_key: infoProps.track_key! }, ["title", "slug", "track_key"]),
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
    description: "Set the draft content of a video, reading, slide or quiz lesson (test lessons use set_test_policy and questions). Shape is checked at validate_course/publish time; images and files must be https URLs.",
    run: (ctx, a) => {
      assertHttpsUrls(a.content, "content");
      return academyContentAdapters.lessons.mutate({ db: ctx.db, actorId: ctx.actor, operation: "update", id: idOf(a, "lesson_id"), input: { content: a.content } });
    },
  },
  {
    name: "create_question", readOnly: false,
    inputSchema: obj({ lesson_id: uuid("Quiz or test lesson id."), ...questionProps }, ["lesson_id", "prompt", "kind"], true),
    description: "Create a choice/text question on a quiz or test lesson. choice needs options and correct_answer(s) matching option ids; text needs correct_answer(s). Code questions need operator-approved exercises and cannot be published from here. Extra fields are accepted when the Academy API supports them.",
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
    name: "set_test_policy", readOnly: false,
    inputSchema: obj({ test_id: uuid("Id of the lesson whose kind is test."), ...policyProps }, ["test_id"], true),
    description: "Set a test lesson's policy. Omitted fields keep their value. A certificate course needs exactly one visible final test (is_final = true).",
    run: (ctx, a) => academyContentAdapters.tests.mutate({ db: ctx.db, actorId: ctx.actor, operation: "update", id: idOf(a, "test_id"), input: without(a, "test_id") }),
  },
  {
    name: "validate_course", readOnly: true, expensive: true, inputSchema: obj({ course_id: uuid("Course id.") }, ["course_id"]),
    description: "Dry-run the publish validation without publishing or changing anything. Returns {valid:true} or {valid:false, error:{code:'invalid_course', message, field}} where field is lessons.<lessonId> when a lesson is at fault.",
    run: async (ctx, a) => {
      try {
        await publishCourse(dryRun(ctx.db), ctx.actor, idOf(a, "course_id"));
        return { valid: true };
      } catch (e) {
        if (e instanceof AdminInputError && e.code === "invalid_course")
          return { valid: false, error: { code: e.code, message: e.message, ...(e.field ? { field: e.field } : {}) } };
        throw e;
      }
    },
  },
  {
    name: "publish_course", readOnly: false, expensive: true, inputSchema: obj({ course_id: uuid("Course id.") }, ["course_id"]),
    description: "Publish the course: validates the draft and snapshots it for learners. Fails with invalid_course (+ field) if validation fails; run validate_course first.",
    run: (ctx, a) => publishCourse(ctx.db, ctx.actor, idOf(a, "course_id")),
  },
  {
    name: "unpublish_course", readOnly: false, inputSchema: obj({ course_id: uuid("Course id.") }, ["course_id"]),
    description: "Hide a published course from learners (status hidden); the snapshot is kept and publish_course restores it.",
    run: (ctx, a) => unpublishCourse(ctx.db, ctx.actor, idOf(a, "course_id")),
  },
];

export const toolByName = new Map(tools.map((t) => [t.name, t]));
export function checkArguments(tool: ToolDef, args: unknown): Record<string, unknown> {
  const value = args ?? {};
  if (typeof value !== "object" || Array.isArray(value)) throw new AdminInputError(422, "invalid_field", "Arguments must be an object", "arguments");
  validate(tool.inputSchema, value, "");
  return value as Record<string, unknown>;
}
