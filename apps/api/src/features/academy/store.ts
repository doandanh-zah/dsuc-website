import { randomBytes } from "node:crypto";
import {
  bundle,
  devnetGenesis,
  digest,
} from "../playground/model.ts";
import type { PoolClient } from "pg";
import { approvalFor } from "../playground/approvals.ts";
import type { Account } from "../../accounts.ts";
import type { RouteDatabase } from "../../routes/types.ts";
import { reconcileForUser } from "../admin-badges/service.ts";
import {
  fetchPublishedSubtitlesForTarget,
  loadPublishedSubtitleSummaries,
  type LearnerSubtitleTarget,
} from "../subtitles/service.ts";
import { validateLang } from "../subtitles/parser.ts";
import {
  AcademyError,
  attemptPolicy,
  correct,
  invalid,
  isObject,
  lessonRef,
  missing,
  privateQuestions,
  publication,
  publicContent,
  publicQuestion,
  drawAttemptQuestions,
  drawSize,
  safeText,
  uuid,
  visibleLessons,
} from "./model.ts";
import type {
  AttemptPolicy,
  AttemptRow,
  Course,
  CourseRow,
  LearnerAnswer,
  PrivateQuestion,
  Query,
  State,
} from "./model.ts";

type User = Pick<Account, "id" | "role" | "status" | "display_name" | "handle">;
const attemptColumns =
  "id,user_id,test_id,attempt_number,started_at,expires_at,questions_snapshot,policy_snapshot,answers,flagged,saved_at,submitted_at,result";
async function serverNow(client: Query): Promise<Date> {
  return (await client.query<{ now: Date }>("SELECT clock_timestamp() AS now"))
    .rows[0]!.now;
}
export async function userTransaction<T>(
  db: RouteDatabase,
  userId: string,
  action: (
    client: PoolClient,
    user: User,
    now: Date,
  ) => Promise<T | AcademyError>,
): Promise<T> {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const user = (
      await client.query<User>(
        "SELECT id,role,status,display_name,handle FROM users WHERE id=$1 FOR UPDATE",
        [userId],
      )
    ).rows[0];
    if (!user) missing();
    if (user.status !== "active")
      throw new AcademyError(403, "account_locked", "Account locked");
    const now = await serverNow(client);
    const value = await action(client, user, now);
    // Preserve the existing user -> course -> badge lock order and transaction.
    // Returned errors can intentionally commit an expired attempt's grading.
    await reconcileForUser(client, userId, now);
    await client.query("COMMIT");
    if (value instanceof AcademyError) throw value;
    return value;
  } catch (cause) {
    await client.query("ROLLBACK");
    if (["40001", "40P01"].includes((cause as { code?: string }).code ?? ""))
      throw new AcademyError(
        409,
        "learning_conflict",
        "Learning state changed concurrently",
      );
    throw cause;
  } finally {
    client.release();
  }
}
async function courses(db: Query): Promise<Course[]> {
  const { rows } =
    await db.query<CourseRow>(`SELECT c.id,c.status,c.published,c.published_at,t.title AS track_title,t.sort_order AS track_order
    FROM courses c LEFT JOIN tracks t ON t.key=c.published->>'track_key'
    WHERE c.status='published' AND c.published IS NOT NULL ORDER BY t.sort_order NULLS LAST,c.published_at,c.id FOR SHARE OF c`);
  return rows.flatMap((row) => {
    const p = publication(row.published);
    return p ? [{ ...row, published: p }] : [];
  });
}
function allowed(course: Course, user: User) {
  return (
    !course.published.members_only ||
    user.role === "member" ||
    user.role === "mentor"
  );
}
function enforce(course: Course, user: User) {
  if (!allowed(course, user))
    throw new AcademyError(
      403,
      "members_only",
      "This course is for members and mentors",
    );
}
async function byLesson(db: Query, user: User, id: string, test?: boolean) {
  if (!uuid.test(id)) missing();
  for (const course of await courses(db)) {
    const item = visibleLessons(course).find((i) => i.lesson.id === id);
    if (!item) continue;
    enforce(course, user);
    if (test !== undefined && (item.lesson.kind === "test") !== test) missing();
    return { course, item };
  }
  return missing();
}
async function state(
  db: Query,
  userId: string,
  course: Course,
): Promise<State> {
  const ids = visibleLessons(course).map((i) => i.lesson.id);
  const progress = await db.query<{ lesson_id: string; completed_at: Date }>(
    "SELECT lesson_id,completed_at FROM lesson_progress WHERE user_id=$1 AND lesson_id=ANY($2::uuid[])",
    [userId, ids],
  );
  const answers = await db.query<{
    question_id: string;
    answer: string;
    answer_json: unknown;
    correct: boolean;
  }>(
    "SELECT question_id,answer,answer_json,correct FROM lesson_answers WHERE user_id=$1",
    [userId],
  );
  const attempts = await db.query<AttemptRow>(
    `SELECT ${attemptColumns} FROM test_attempts WHERE user_id=$1 AND test_id=ANY($2::uuid[]) ORDER BY attempt_number`,
    [userId, ids],
  );
  const certificate =
    (
      await db.query<{ id: string; issued_at: Date; revoked_at: Date | null }>(
        "SELECT id,issued_at,revoked_at FROM certificates WHERE user_id=$1 AND course_id=$2",
        [userId, course.id],
      )
    ).rows[0] ?? null;
  return {
    completed: new Map(progress.rows.map((p) => [p.lesson_id, p.completed_at])),
    answers: new Map(
      answers.rows.map((a) => [
        a.question_id,
        {
          answer: Array.isArray(a.answer_json)
            ? (a.answer_json as string[])
            : a.answer,
          correct: a.correct,
        },
      ]),
    ),
    attempts: attempts.rows,
    certificate,
  };
}
function passed(s: State, id: string, courseId: string): boolean {
  return s.attempts.some(
    (a) =>
      a.test_id === id &&
      a.submitted_at !== null &&
      isObject(a.result) &&
      a.result.passed === true &&
      isObject(a.policy_snapshot) &&
      a.policy_snapshot.version === 1 &&
      a.policy_snapshot.course_id === courseId &&
      a.policy_snapshot.lesson_id === id,
  );
}
function done(
  s: State,
  item: ReturnType<typeof visibleLessons>[number],
  course: Course,
) {
  return item.lesson.kind === "test"
    ? passed(s, item.lesson.id, course.id)
    : s.completed.has(item.lesson.id);
}
function locked(course: Course, s: State, index: number) {
  return (
    course.published.sequential &&
    course.published.chapters
      .slice(0, index)
      .some((ch) =>
        ch.lessons
          .filter((l) => l.visible && l.kind === "test")
          .some((l) => !passed(s, l.id, course.id)),
      )
  );
}
function checkLock(course: Course, s: State, index: number) {
  if (locked(course, s, index))
    throw new AcademyError(
      403,
      "lesson_locked",
      "Complete the preceding chapter tests first",
    );
}
function percent(course: Course, s: State): number | null {
  const lessons = visibleLessons(course);
  const finished = lessons.filter((l) => done(s, l, course)).length;
  const started =
    finished > 0 ||
    s.attempts.length > 0 ||
    lessons.some((l) =>
      (course.published._academy.lessons[l.lesson.id]?.questions ?? []).some(
        (q) => s.answers.has(q.id),
      ),
    );
  return started
    ? lessons.length
      ? Math.floor((finished * 100) / lessons.length)
      : 0
    : null;
}
function base(course: Course) {
  const items = visibleLessons(course);
  return {
    id: course.id,
    slug: course.published.slug,
    title: course.published.title,
    track: course.track_title,
    cover_url: course.published.cover_url,
    lesson_count: items.length,
    duration_minutes: items.reduce(
      (n, i) => n + (i.lesson.duration_minutes ?? 0),
      0,
    ),
    level: course.published._academy.level,
  };
}
const EMPTY_STATE: State = {
  completed: new Map(),
  answers: new Map(),
  attempts: [],
  certificate: null,
};
function visibilityOf(course: Course): "public" | "member_only" {
  return course.published.members_only ? "member_only" : "public";
}
function summary(course: Course, s: State, user: User) {
  const accessLocked = !allowed(course, user);
  return {
    ...base(course),
    track_key: course.published.track_key,
    description: course.published.description,
    visibility: visibilityOf(course),
    access_locked: accessLocked,
    progress: accessLocked ? null : percent(course, s),
  };
}
async function courseDetail(db: Query, user: User, course: Course, s: State) {
  const accessLocked = !allowed(course, user);
  const catalog = await courses(db);
  const track = catalog.filter(
    (c) => c.published.track_key === course.published.track_key,
  );
  const prerequisites = [];
  for (const slug of course.published._academy.prerequisites) {
    const pre = catalog.find((c) => c.published.slug === slug);
    if (!pre) continue;
    prerequisites.push({
      slug,
      title: pre.published.title,
      completed:
        !accessLocked && allowed(pre, user)
          ? percent(pre, await state(db, user.id, pre)) === 100
          : false,
    });
  }
  return {
    ...summary(course, s, user),
    mentor: course.published._academy.mentor
      ? {
          handle: course.published._academy.mentor.handle,
          display_name: course.published._academy.mentor.display_name,
        }
      : null,
    track_position:
      course.published.track_key === null
        ? null
        : {
            index: track.findIndex((c) => c.id === course.id) + 1,
            total: track.length,
          },
    tags: [...course.published._academy.tags],
    prerequisites,
    certificate: {
      enabled: course.published.certificate,
      requirement: course.published.certificate
        ? "Complete every published lesson and pass the final test."
        : "Khoá này không cấp chứng chỉ.",
      earned_at:
        !accessLocked &&
        course.published.certificate &&
        s.certificate &&
        !s.certificate.revoked_at
          ? s.certificate.issued_at.toISOString()
          : null,
    },
    chapters: course.published.chapters.map((chapter, index) => {
      const items = visibleLessons(course).filter(
        (i) => i.chapter.id === chapter.id,
      );
      const isLocked = accessLocked || locked(course, s, index);
      const finished = accessLocked
        ? 0
        : items.filter((i) => done(s, i, course)).length;
      const chapterTests = items
        .filter((i) => i.lesson.kind === "test")
        .map((i) => i.lesson.id);
      const last = accessLocked
        ? undefined
        : s.attempts
            .filter(
              (a) =>
                chapterTests.includes(a.test_id) &&
                a.submitted_at &&
                isObject(a.result),
            )
            .at(-1);
      return {
        id: chapter.id,
        number: index + 1,
        title: chapter.title,
        status: isLocked
          ? "locked"
          : items.length > 0 && finished === items.length
            ? "completed"
            : finished > 0
              ? "in_progress"
              : "not_started",
        lock_reason: accessLocked
          ? "Khoá học dành riêng cho Member và Mentor DSUC."
          : isLocked
            ? "Complete the preceding chapter tests first"
            : null,
        test_result:
          !isLocked && last && isObject(last.result)
            ? {
                score: Number(last.result.score),
                total: Number(last.result.total),
                passed: last.result.passed === true,
              }
            : null,
        lessons: items.map((i) => ({
          ...lessonRef(i),
          question_count:
            i.lesson.kind === "test"
              ? drawSize(course.published._academy.tests[i.lesson.id]!)
              : course.published._academy.lessons[i.lesson.id]!.questions
                  .length,
          completed: !isLocked && done(s, i, course),
        })),
      };
    }),
  };
}
export async function listTracks(db: RouteDatabase, user: Account) {
  return userTransaction(
    db,
    user.id,
    async (client) =>
      (
        await client.query<{
          key: string;
          title: string;
          description: string | null;
        }>("SELECT key,title,description FROM tracks ORDER BY sort_order,key")
      ).rows,
  );
}
export async function listCourses(
  db: RouteDatabase,
  user: Account,
  query: URLSearchParams,
) {
  for (const key of query.keys())
    if (
      !["limit", "status", "track"].includes(key) ||
      query.getAll(key).length !== 1
    )
      throw new AcademyError(400, "invalid_query", "Invalid course query", key);
  const raw = query.get("limit") ?? "100";
  if (!/^[1-9]\d{0,2}$/.test(raw) || Number(raw) > 100)
    throw new AcademyError(400, "invalid_query", "Invalid limit", "limit");
  const status = query.get("status"),
    track = query.get("track");
  if (status !== null && !["in_progress", "completed"].includes(status))
    throw new AcademyError(400, "invalid_query", "Invalid status", "status");
  if (track !== null && !safeText(track, 1000))
    throw new AcademyError(400, "invalid_query", "Invalid track", "track");
  return userTransaction(db, user.id, async (client, actual) => {
    const out = [];
    for (const c of await courses(client)) {
      if (track !== null && c.published.track_key !== track) continue;
      const s = allowed(c, actual) ? await state(client, user.id, c) : EMPTY_STATE;
      const item = summary(c, s, actual);
      if (
        (status === "completed" && item.progress !== 100) ||
        (status === "in_progress" &&
          (item.progress === null || item.progress === 100))
      )
        continue;
      out.push(item);
      if (out.length === Number(raw)) break;
    }
    return out;
  });
}
export async function getCourse(
  db: RouteDatabase,
  user: Account,
  slug: string,
) {
  return userTransaction(db, user.id, async (client, actual) => {
    const course = (await courses(client)).find((c) => c.published.slug === slug);
    if (!course) missing();
    const s = allowed(course, actual) ? await state(client, user.id, course) : EMPTY_STATE;
    return courseDetail(client, actual, course, s);
  });
}
async function acceptedCode(
  db: Query,
  userId: string,
  lessonId: string,
  q: PrivateQuestion,
  course: Course,
): Promise<boolean> {
  const raw = (
    course.published._academy as unknown as {
      exercises?: Record<string, unknown>;
    }
  ).exercises?.[q.exercise_id ?? ""];
  let exercise;
  try {
    exercise = bundle(raw);
  } catch {
    return false;
  }
  if (exercise.public_config.question_id !== q.id || !(await approvalFor(db, exercise)))
    return false;
  const bundleDigest = digest(exercise),
    testDigest = digest(exercise.official_tests);
  const proofs = await db.query<{ submitted_files: unknown; result: unknown }>(
    `SELECT es.submitted_files,es.result FROM exercise_submissions es JOIN exercises e ON e.id=es.exercise_id
    WHERE es.user_id=$1 AND e.lesson_id=$2 AND es.exercise_id=$3 AND es.accepted=true
      AND es.result->>'bundle_digest'=$4`,
    [userId, lessonId, q.exercise_id, bundleDigest],
  );
  return proofs.rows.some(
    ({ submitted_files, result: r }) =>
      isObject(r) &&
      r.version === 1 &&
      r.status === "graded" &&
      typeof r.nonce === "string" &&
      uuid.test(r.nonce) &&
      r.bundle_digest === bundleDigest &&
      r.test_digest === testDigest &&
      r.source_digest === digest(submitted_files) &&
      r.program_id === exercise.program_id &&
      r.genesis_hash === devnetGenesis &&
      r.lesson_id === lessonId &&
      r.question_id === q.id &&
      Number.isInteger(r.total) &&
      r.total === exercise.official_tests.length &&
      r.total > 0 &&
      r.passed === r.total,
  );
}
export async function getLesson(db: RouteDatabase, user: Account, id: string) {
  return userTransaction(db, user.id, async (client, actual) => {
    const { course, item } = await byLesson(client, actual, id, false),
      s = await state(client, user.id, course);
    checkLock(course, s, item.chapterIndex);
    const items = visibleLessons(course),
      index = items.findIndex((i) => i.lesson.id === id),
      body = course.published._academy.lessons[id]!;
    const answers = [];
    for (const q of body.questions) {
      const a = s.answers.get(q.id);
      if (q.type === "code") {
        if (await acceptedCode(client, user.id, id, q, course))
          answers.push({
            question_id: q.id,
            answer: "accepted",
            correct: true,
            correct_answer: null,
            explanation: null,
          });
      } else if (a)
        answers.push({
          question_id: q.id,
          answer: a.answer,
          correct: correct(q, a.answer),
          correct_answer: null,
          explanation: null,
        });
    }
    const neighbor = (offset: number) => {
      const n = items[index + offset];
      return n && !locked(course, s, n.chapterIndex) ? lessonRef(n) : null;
    };
    const videoAssetIds: string[] = [];
    if (body.content && typeof body.content === "object") {
      const c = body.content as Record<string, unknown>;
      if (typeof c.video_asset_id === "string") videoAssetIds.push(c.video_asset_id);
      if (Array.isArray(c.media)) {
        for (const m of c.media) {
          if (m && typeof m === "object" && typeof (m as Record<string, unknown>).video_asset_id === "string") {
            videoAssetIds.push((m as Record<string, unknown>).video_asset_id as string);
          }
        }
      }
    }
    const subtitleMap = await loadPublishedSubtitleSummaries(client, videoAssetIds);
    return {
      id,
      course_slug: course.published.slug,
      course_title: course.published.title,
      number: item.number,
      title: item.lesson.title,
      kind: item.lesson.kind,
      duration_minutes: item.lesson.duration_minutes,
      chapter: { number: item.chapterIndex + 1, title: item.chapter.title },
      completed: s.completed.has(id),
      prev: neighbor(-1),
      next: neighbor(1),
      content: publicContent(body.content, item.lesson.kind, subtitleMap),
      questions: body.questions.map((q) => publicQuestion(q, true)),
      answers,
    };
  });
}

export async function getLessonSubtitles(
  db: RouteDatabase,
  user: Account,
  id: string,
  params: URLSearchParams,
  ifNoneMatch: string | undefined,
) {
  return userTransaction(db, user.id, async (client, actual) => {
    const { course, item } = await byLesson(client, actual, id, false);
    const s = await state(client, user.id, course);
    checkLock(course, s, item.chapterIndex);
    const body = course.published._academy.lessons[id];
    if (!body) throw new AcademyError(404, "not_found", "Lesson not found");
    const c = body.content as Record<string, unknown>;

    const requestedVideoId = params.get("video_asset_id")?.trim() || null;
    const requestedMediaId = params.get("media_id")?.trim() || null;
    const clipParam = params.get("clip")?.trim().toLowerCase();
    const clip = clipParam === "true" || clipParam === "1";
    const langsParam = params.get("langs")?.trim() ?? "";
    const langs = langsParam
      ? langsParam.split(",").map((l) => validateLang(l, "langs"))
      : null;

    let target: LearnerSubtitleTarget | null = null;
    if (item.lesson.kind === "video") {
      const lessonAssetId = typeof c.video_asset_id === "string" ? c.video_asset_id : null;
      if (!lessonAssetId) throw new AcademyError(404, "not_found", "Lesson has no linked video asset");
      if (requestedVideoId && requestedVideoId !== lessonAssetId) {
        throw new AcademyError(404, "not_found", "video_asset_id does not belong to this lesson");
      }
      target = {
        video_asset_id: lessonAssetId,
        start_seconds: typeof c.start_seconds === "number" ? c.start_seconds : null,
        end_seconds: typeof c.end_seconds === "number" ? c.end_seconds : null,
      };
    } else if (item.lesson.kind === "reading") {
      if (!requestedVideoId && !requestedMediaId) {
        throw new AcademyError(422, "invalid_field", "video_asset_id or media_id is required for reading lessons", "video_asset_id");
      }
      const media = Array.isArray(c.media) ? (c.media as Record<string, unknown>[]) : [];
      let found: Record<string, unknown> | undefined;
      if (requestedMediaId) {
        found = media.find((m) => m.id === requestedMediaId);
        if (!found) {
          throw new AcademyError(404, "not_found", "media_id does not belong to this lesson");
        }
        const foundVideoId = typeof found.video_asset_id === "string" ? found.video_asset_id : null;
        if (!foundVideoId) {
          throw new AcademyError(404, "not_found", "Media item has no linked video asset");
        }
        if (requestedVideoId && requestedVideoId !== foundVideoId) {
          throw new AcademyError(404, "not_found", "video_asset_id does not match media_id");
        }
        target = {
          video_asset_id: foundVideoId,
          media_id: requestedMediaId,
          start_seconds: typeof found.start_seconds === "number" ? found.start_seconds : null,
          end_seconds: typeof found.end_seconds === "number" ? found.end_seconds : null,
        };
      } else {
        found = media.find((m) => m.video_asset_id === requestedVideoId);
        if (!found) {
          throw new AcademyError(404, "not_found", "video_asset_id does not belong to this lesson");
        }
        target = {
          video_asset_id: requestedVideoId!,
          start_seconds: typeof found.start_seconds === "number" ? found.start_seconds : null,
          end_seconds: typeof found.end_seconds === "number" ? found.end_seconds : null,
        };
      }
    } else {
      throw new AcademyError(404, "not_found", "Lesson does not support subtitles");
    }

    return fetchPublishedSubtitlesForTarget(client, target, langs, clip, ifNoneMatch);
  });
}
function parseMultiChoiceAnswer(
  q: PrivateQuestion,
  value: unknown,
  allowEmpty: boolean,
  field: string,
): string[] {
  if (
    !Array.isArray(value) ||
    value.length > 20 ||
    (!allowEmpty && value.length === 0)
  )
    invalid(field);
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (
      !safeText(item, 100) ||
      seen.has(item) ||
      !q.options!.some((o) => o.id === item)
    )
      invalid(field);
    seen.add(item);
    out.push(item);
  }
  return out;
}
export async function gradeAnswer(
  db: RouteDatabase,
  user: Account,
  id: string,
  input: unknown,
) {
  if (
    !isObject(input) ||
    Object.keys(input).sort().join(",") !== "answer,question_id" ||
    !safeText(input.question_id, 100)
  )
    invalid("answer");
  return userTransaction(db, user.id, async (client, actual) => {
    const { course, item } = await byLesson(client, actual, id, false),
      s = await state(client, user.id, course);
    checkLock(course, s, item.chapterIndex);
    const q = course.published._academy.lessons[id]!.questions.find(
      (q) => q.id === input.question_id,
    );
    if (!q) invalid("question_id");
    if (q.type === "code")
      throw new AcademyError(
        403,
        "grader_required",
        "Code answers require an accepted server grader result",
      );
    let answer: LearnerAnswer;
    if (q.type === "multi_choice") {
      answer = parseMultiChoiceAnswer(q, input.answer, false, "answer");
    } else {
      if (!safeText(input.answer, 4000)) invalid("answer");
      answer = input.answer;
      if (q.type === "choice" && !q.options!.some((o) => o.id === answer))
        invalid("answer");
    }
    const result = correct(q, answer);
    await client.query(
      `INSERT INTO lesson_answers(user_id,question_id,answer,answer_json,correct) VALUES($1,$2,$3,$4::jsonb,$5)
      ON CONFLICT(user_id,question_id) DO UPDATE SET answer=EXCLUDED.answer,answer_json=EXCLUDED.answer_json,correct=EXCLUDED.correct,submitted_at=clock_timestamp()`,
      [
        user.id,
        q.id,
        Array.isArray(answer) ? JSON.stringify(answer) : answer,
        Array.isArray(answer) ? JSON.stringify(answer) : null,
        result,
      ],
    );
    return {
      question_id: q.id,
      answer,
      correct: result,
      correct_answer: null,
      explanation: null,
    };
  });
}
async function maybeCertificate(
  client: Query,
  user: User,
  course: Course,
  now: Date,
) {
  if (!course.published.certificate) return;
  const s = await state(client, user.id, course),
    items = visibleLessons(course);
  if (
    !items.length ||
    !items.every((i) => done(s, i, course)) ||
    !items.some(
      (i) =>
        i.lesson.kind === "test" &&
        course.published._academy.tests[i.lesson.id]!.is_final &&
        s.attempts.some(
          (a) =>
            a.test_id === i.lesson.id &&
            isObject(a.result) &&
            a.result.passed === true &&
            isObject(a.policy_snapshot) &&
            a.policy_snapshot.version === 1 &&
            a.policy_snapshot.course_id === course.id &&
            a.policy_snapshot.is_final === true &&
            a.policy_snapshot.certificate_enabled === true,
        ),
    )
  )
    return;
  const holder = user.display_name?.trim() || user.handle?.trim();
  if (!holder) return;
  for (let tries = 0; tries < 5; tries++) {
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
    const bytes = randomBytes(8);
    const code =
      "DSUC-" +
      [...bytes.subarray(0, 2)].map((b) => alphabet[b % 36]).join("") +
      "-" +
      [...bytes.subarray(2)].map((b) => alphabet[b % 36]).join("");
    const inserted = await client.query<{ id: string }>(
      `INSERT INTO certificates(id,user_id,course_id,course_slug,course_title,holder_name,issued_at)
      VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING RETURNING id`,
      [
        code,
        user.id,
        course.id,
        course.published.slug,
        course.published.title,
        holder,
        now,
      ],
    );
    if (inserted.rowCount) {
      await client.query(
        `INSERT INTO audit_log(actor_user_id,action,table_name,record_id,after) VALUES($1,'create','certificates',$2,$3::jsonb)`,
        [
          user.id,
          code,
          JSON.stringify({
            course_id: course.id,
            source: "academy_completion",
          }),
        ],
      );
      return;
    }
    if (
      (
        await client.query(
          "SELECT 1 FROM certificates WHERE user_id=$1 AND course_id=$2",
          [user.id, course.id],
        )
      ).rowCount
    )
      return;
  }
  throw new Error("Certificate code allocation failed");
}
export async function completeLesson(
  db: RouteDatabase,
  user: Account,
  id: string,
) {
  return userTransaction(db, user.id, async (client, actual, now) => {
    const { course, item } = await byLesson(client, actual, id, false),
      s = await state(client, user.id, course);
    checkLock(course, s, item.chapterIndex);
    for (const q of course.published._academy.lessons[id]!.questions) {
      if (q.type === "code") {
        if (!(await acceptedCode(client, user.id, id, q, course)))
          throw new AcademyError(
            409,
            "questions_incomplete",
            "Complete every lesson question first",
          );
      } else if (
        !s.answers.has(q.id) ||
        !correct(q, s.answers.get(q.id)!.answer)
      )
        throw new AcademyError(
          409,
          "questions_incomplete",
          "Complete every lesson question first",
        );
    }
    await client.query(
      "INSERT INTO lesson_progress(user_id,lesson_id,completed_at) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
      [user.id, id, now],
    );
    await maybeCertificate(client, actual, course, now);
    return {
      completed: true,
      course_progress:
        percent(course, await state(client, user.id, course)) ?? 0,
    };
  });
}
function policyFor(
  course: Course,
  item: ReturnType<typeof visibleLessons>[number],
): AttemptPolicy {
  const test = course.published._academy.tests[item.lesson.id]!;
  return {
    version: 1,
    course_id: course.id,
    course_slug: course.published.slug,
    course_title: course.published.title,
    chapter_id: item.chapter.id,
    chapter_number: item.chapterIndex + 1,
    chapter_title: item.chapter.title,
    lesson_id: item.lesson.id,
    pass_percent: test.pass_percent,
    max_attempts: test.max_attempts,
    cooldown_minutes: test.cooldown_minutes,
    time_limit_minutes: test.time_limit_minutes,
    is_final: course.published.certificate && test.is_final,
    certificate_enabled: course.published.certificate,
  };
}
function attemptDto(a: AttemptRow) {
  attemptPolicy(a.policy_snapshot);
  return {
    id: a.id,
    test_id: a.test_id,
    attempt_number: a.attempt_number,
    started_at: a.started_at.toISOString(),
    expires_at: a.expires_at.toISOString(),
    questions: privateQuestions(a.questions_snapshot).map((q) => publicQuestion(q)),
    answers: a.answers,
    flagged: a.flagged,
    saved_at: a.saved_at?.toISOString() ?? null,
  };
}
function resultDto(value: unknown) {
  if (!isObject(value) || !Array.isArray(value.review))
    throw new AcademyError(
      409,
      "attempt_policy_unavailable",
      "Attempt result unavailable",
    );
  return {
    attempt_id: value.attempt_id,
    score: value.score,
    total: value.total,
    percent: value.percent,
    passed: value.passed,
    pass_percent: value.pass_percent,
    duration_seconds: value.duration_seconds,
    attempt_number: value.attempt_number,
    max_attempts: value.max_attempts,
    attempts_left: value.attempts_left,
    next_attempt_at: value.next_attempt_at,
    submitted_at: value.submitted_at,
    auto_submitted: value.auto_submitted,
    review: value.review.map((r) => {
      if (!isObject(r)) throw new Error("Invalid result");
      return {
        question_id: r.question_id,
        number: r.number,
        prompt: r.prompt,
        correct: r.correct,
        your_answer: r.your_answer,
        correct_answer: null,
        explanation: null,
        lesson: null,
      };
    }),
    unlocked: isObject(value.unlocked)
      ? {
          chapter_number: value.unlocked.chapter_number,
          title: value.unlocked.title,
          lesson_count: value.unlocked.lesson_count,
          first_lesson: isObject(value.unlocked.first_lesson)
            ? {
                id: value.unlocked.first_lesson.id,
                number: value.unlocked.first_lesson.number,
                title: value.unlocked.first_lesson.title,
                kind: value.unlocked.first_lesson.kind,
                duration_minutes: value.unlocked.first_lesson.duration_minutes,
              }
            : null,
        }
      : null,
  };
}
async function finish(
  client: PoolClient,
  user: User,
  course: Course,
  a: AttemptRow,
  now: Date,
  auto: boolean,
) {
  const policy = attemptPolicy(a.policy_snapshot);
  if (policy.course_id !== course.id || policy.lesson_id !== a.test_id)
    throw new AcademyError(
      409,
      "attempt_policy_unavailable",
      "Attempt identity differs",
    );
  if (a.submitted_at) return resultDto(a.result);
  const qs = privateQuestions(a.questions_snapshot);
  const score = qs.filter((q) => correct(q, a.answers[q.id])).length,
    total = qs.length,
    percentage = Math.floor((score * 100) / total),
    didPass = percentage >= policy.pass_percent;
  const before = await state(client, user.id, course);
  const wasNextLocked = locked(course, before, policy.chapter_number);
  const at = auto ? a.expires_at : now;
  const result = {
    attempt_id: a.id,
    score,
    total,
    percent: percentage,
    passed: didPass,
    pass_percent: policy.pass_percent,
    duration_seconds: Math.max(
      0,
      Math.floor(
        (Math.min(at.getTime(), a.expires_at.getTime()) -
          a.started_at.getTime()) /
          1000,
      ),
    ),
    attempt_number: a.attempt_number,
    max_attempts: policy.max_attempts,
    attempts_left: Math.max(0, policy.max_attempts - a.attempt_number),
    next_attempt_at:
      !didPass && a.attempt_number < policy.max_attempts
        ? new Date(at.getTime() + policy.cooldown_minutes * 60000).toISOString()
        : null,
    submitted_at: at.toISOString(),
    auto_submitted: auto,
    review: qs.map((q, index) => ({
      question_id: q.id,
      number: index + 1,
      prompt: q.prompt,
      correct: correct(q, a.answers[q.id]),
      your_answer: a.answers[q.id] ?? null,
      correct_answer: null,
      explanation: null,
      lesson: null,
    })),
    unlocked: null as unknown,
  };
  await client.query(
    "UPDATE test_attempts SET result=$2::jsonb,submitted_at=$3 WHERE id=$1",
    [a.id, JSON.stringify(result), at],
  );
  a.result = result;
  a.submitted_at = at;
  if (didPass) {
    await client.query(
      "INSERT INTO lesson_progress(user_id,lesson_id,completed_at) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
      [user.id, a.test_id, at],
    );
    const s = await state(client, user.id, course);
    const next = course.published.chapters[policy.chapter_number];
    if (next && wasNextLocked && !locked(course, s, policy.chapter_number)) {
      const nextItems = visibleLessons(course).filter(
        (i) => i.chapter.id === next.id,
      );
      result.unlocked = {
        chapter_number: policy.chapter_number + 1,
        title: next.title,
        lesson_count: nextItems.length,
        first_lesson: nextItems[0] ? lessonRef(nextItems[0]) : null,
      };
      await client.query(
        "UPDATE test_attempts SET result=$2::jsonb WHERE id=$1",
        [a.id, JSON.stringify(result)],
      );
    }
    // The final assessment may precede this test. The helper requires an
    // authorized pinned final pass plus every current visible item complete.
    await maybeCertificate(client, user, course, at);
  }
  return resultDto(result);
}
async function expire(
  client: PoolClient,
  user: User,
  course: Course,
  attempts: AttemptRow[],
  now: Date,
) {
  for (const a of attempts)
    if (!a.submitted_at && a.expires_at <= now)
      await finish(client, user, course, a, now, true);
}
export async function getTest(db: RouteDatabase, user: Account, id: string) {
  return userTransaction(db, user.id, async (client, actual) => {
    const { course, item } = await byLesson(client, actual, id, true);
    const now = await serverNow(client);
    let s = await state(client, user.id, course);
    checkLock(course, s, item.chapterIndex);
    const attempts = s.attempts.filter((a) => a.test_id === id);
    await expire(client, actual, course, attempts, now);
    s = await state(client, user.id, course);
    const last = s.attempts
        .filter((a) => a.test_id === id && a.submitted_at)
        .at(-1),
      open = s.attempts.find((a) => a.test_id === id && !a.submitted_at),
      test = course.published._academy.tests[id]!;
    if (open) attemptPolicy(open.policy_snapshot);
    return {
      id,
      course_slug: course.published.slug,
      course_title: course.published.title,
      chapter: { number: item.chapterIndex + 1, title: item.chapter.title },
      title: item.lesson.title,
      description: test.description,
      question_count: drawSize(test),
      time_limit_minutes: test.time_limit_minutes,
      pass_percent: test.pass_percent,
      max_attempts: test.max_attempts,
      attempts_used: s.attempts.filter((a) => a.test_id === id).length,
      cooldown_minutes: test.cooldown_minutes,
      next_attempt_at:
        last &&
        isObject(last.result) &&
        typeof last.result.next_attempt_at === "string"
          ? last.result.next_attempt_at
          : null,
      passed: passed(s, id, course.id),
      is_final: test.is_final && course.published.certificate,
      open_attempt_id: open?.id ?? null,
      last_result: last ? resultDto(last.result) : null,
    };
  });
}
export async function startAttempt(
  db: RouteDatabase,
  user: Account,
  id: string,
) {
  return userTransaction(db, user.id, async (client, actual) => {
    const { course, item } = await byLesson(client, actual, id, true);
    const now = await serverNow(client);
    const s = await state(client, user.id, course);
    checkLock(course, s, item.chapterIndex);
    const attempts = s.attempts.filter((a) => a.test_id === id);
    await expire(client, actual, course, attempts, now);
    const open = attempts.find((a) => !a.submitted_at);
    if (open) return attemptDto(open);
    const policy = policyFor(course, item),
      last = attempts.at(-1);
    if (attempts.length >= policy.max_attempts)
      return new AcademyError(409, "no_attempts_left", "No attempts left");
    const next =
      last &&
      isObject(last.result) &&
      typeof last.result.next_attempt_at === "string"
        ? new Date(last.result.next_attempt_at)
        : null;
    if (next && next > now)
      return new AcademyError(
        429,
        "cooldown",
        "Wait before starting another attempt",
        undefined,
        Math.ceil((next.getTime() - now.getTime()) / 1000),
      );
    const a = (
      await client.query<AttemptRow>(
        `INSERT INTO test_attempts(user_id,test_id,attempt_number,started_at,expires_at,questions_snapshot,policy_snapshot)
      VALUES($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb) RETURNING ${attemptColumns}`,
        [
          user.id,
          id,
          attempts.length + 1,
          now,
          new Date(now.getTime() + policy.time_limit_minutes * 60000),
          JSON.stringify(
            drawAttemptQuestions(course.published._academy.tests[id]!),
          ),
          JSON.stringify(policy),
        ],
      )
    ).rows[0]!;
    return attemptDto(a);
  });
}
async function ownedAttempt(client: Query, user: User, id: string) {
  if (!uuid.test(id)) missing();
  const a = (
    await client.query<AttemptRow>(
      `SELECT ${attemptColumns} FROM test_attempts WHERE id=$1 AND user_id=$2`,
      [id, user.id],
    )
  ).rows[0];
  if (!a) missing();
  const policy = attemptPolicy(a.policy_snapshot);
  const { course, item } = await byLesson(client, user, a.test_id, true);
  if (policy.course_id !== course.id || policy.lesson_id !== a.test_id)
    throw new AcademyError(
      409,
      "attempt_policy_unavailable",
      "Attempt identity differs",
    );
  checkLock(course, await state(client, user.id, course), item.chapterIndex);
  return { a, course };
}
export async function getAttempt(db: RouteDatabase, user: Account, id: string) {
  return userTransaction(db, user.id, async (client, actual) => {
    const { a, course } = await ownedAttempt(client, actual, id);
    const now = await serverNow(client);
    await expire(client, actual, course, [a], now);
    return attemptDto(a);
  });
}
export async function patchAttempt(
  db: RouteDatabase,
  user: Account,
  id: string,
  input: unknown,
) {
  if (
    !isObject(input) ||
    Object.keys(input).some((k) => !["answers", "flagged"].includes(k))
  )
    invalid();
  return userTransaction(db, user.id, async (client, actual) => {
    const { a, course } = await ownedAttempt(client, actual, id);
    const now = await serverNow(client);
    await expire(client, actual, course, [a], now);
    if (a.submitted_at)
      return new AcademyError(
        409,
        "attempt_closed",
        "Attempt is already closed",
      );
    const qs = privateQuestions(a.questions_snapshot),
      ids = new Set(qs.map((q) => q.id));
    const answers = { ...a.answers };
    let flagged = a.flagged;
    if (Object.hasOwn(input, "answers")) {
      if (
        !isObject(input.answers) ||
        Object.keys(input.answers).length > qs.length
      )
        invalid("answers");
      for (const [key, value] of Object.entries(input.answers)) {
        const q = qs.find((q) => q.id === key);
        if (!q || !ids.has(key)) invalid("answers");
        if (q.type === "multi_choice") {
          answers[key] = parseMultiChoiceAnswer(q, value, true, "answers");
        } else {
          if (!safeText(value, 4000)) invalid("answers");
          if (
            q.type === "choice" &&
            value !== "" &&
            !q.options!.some((o) => o.id === value)
          )
            invalid("answers");
          answers[key] = value;
        }
      }
    }
    if (Object.hasOwn(input, "flagged")) {
      if (
        !Array.isArray(input.flagged) ||
        input.flagged.length > qs.length ||
        !input.flagged.every((id) => typeof id === "string" && ids.has(id)) ||
        new Set(input.flagged).size !== input.flagged.length
      )
        invalid("flagged");
      flagged = input.flagged as string[];
    }
    await client.query(
      "UPDATE test_attempts SET answers=$2::jsonb,flagged=$3::jsonb,saved_at=$4 WHERE id=$1",
      [a.id, JSON.stringify(answers), JSON.stringify(flagged), now],
    );
    return { saved_at: now.toISOString() };
  });
}
export async function submitAttempt(
  db: RouteDatabase,
  user: Account,
  id: string,
) {
  return userTransaction(db, user.id, async (client, actual) => {
    const { a, course } = await ownedAttempt(client, actual, id);
    const now = await serverNow(client);
    return finish(client, actual, course, a, now, a.expires_at <= now);
  });
}
export async function learning(db: RouteDatabase, user: Account) {
  return userTransaction(db, user.id, async (client, actual) => {
    const items = [];
    for (const c of (await courses(client)).filter((c) => allowed(c, actual))) {
      const s = await state(client, user.id, c),
        progress = percent(c, s);
      if (progress === null) continue;
      const next = visibleLessons(c).find(
        (i) => !done(s, i, c) && !locked(c, s, i.chapterIndex),
      );
      const times = [
        ...s.completed.values(),
        ...s.attempts.map((a) => a.submitted_at ?? a.saved_at ?? a.started_at),
      ];
      const answerTimes = await client.query<{ at: Date | null }>(
        `SELECT max(submitted_at) AS at FROM lesson_answers WHERE user_id=$1 AND question_id=ANY($2::uuid[])`,
        [
          user.id,
          Object.values(c.published._academy.lessons).flatMap((l) =>
            l.questions.map((q) => q.id),
          ),
        ],
      );
      if (answerTimes.rows[0]?.at) times.push(answerTimes.rows[0].at);
      const last = new Date(Math.max(...times.map((t) => t.getTime())));
      items.push({
        course: base(c),
        progress,
        next_lesson: next
          ? {
              id: next.lesson.id,
              number: next.number,
              title: next.lesson.title,
              kind: next.lesson.kind === "video" ? "video" : "text",
              duration_minutes: next.lesson.duration_minutes,
            }
          : null,
        last_activity_at: last.toISOString(),
      });
    }
    return items.sort((a, b) =>
      b.last_activity_at.localeCompare(a.last_activity_at),
    );
  });
}
export async function certificates(db: RouteDatabase, user: Account) {
  return userTransaction(db, user.id, async (client) => {
    const { rows } = await client.query<{
      id: string;
      course_slug: string;
      course_title: string;
      issued_at: Date;
    }>(
      "SELECT id,course_slug,course_title,issued_at FROM certificates WHERE user_id=$1 AND revoked_at IS NULL ORDER BY issued_at DESC,id",
      [user.id],
    );
    return rows.map((row) => ({
      ...row,
      issued_at: row.issued_at.toISOString(),
      certificate_url: `https://dsuc.website/verify/${row.id}`,
    }));
  });
}
export async function verifyCertificate(db: RouteDatabase, code: string) {
  if (!/^DSUC-[A-Z0-9]{2}-[A-Z0-9]{6}$/.test(code)) missing();
  const row = (
    await db.query<{
      id: string;
      course_slug: string;
      course_title: string;
      holder_name: string;
      issuer: string;
      issued_at: Date;
      revoked_at: Date | null;
    }>(
      "SELECT id,course_slug,course_title,holder_name,issuer,issued_at,revoked_at FROM certificates WHERE id=$1",
      [code],
    )
  ).rows[0];
  if (!row) missing();
  return {
    ...row,
    issued_at: row.issued_at.toISOString(),
    revoked_at: row.revoked_at?.toISOString() ?? null,
    certificate_url: `https://dsuc.website/verify/${row.id}`,
    status: row.revoked_at ? "revoked" : "valid",
  };
}
