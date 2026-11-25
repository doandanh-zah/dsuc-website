import type { PoolClient } from "pg";
import { AdminInputError } from "../admin-users/common.ts";
import {
  publication,
  AcademyError,
  type PrivateQuestion,
  type Publication,
} from "../academy/model.ts";
import { bundle, type ExerciseBundle } from "../playground/model.ts";
import { approvalFor } from "../playground/approvals.ts";
import type { CourseDraft } from "./model.ts";

function invalidCourse(reason: string, field?: string): never {
  throw new AdminInputError(422, "invalid_course", reason, field);
}
/** Publish only validated relational content, under the owning course write lock. */
export async function buildPublication(
  client: PoolClient,
  courseId: string,
  draft: CourseDraft,
  authoringRevision = 0,
): Promise<Publication> {
  if (!draft.track_key) invalidCourse("Choose a course track");
  if (!draft.chapters.some((c) => c.lessons.some((l) => l.visible)))
    invalidCourse("At least one visible lesson is required");
  const snapshot: Publication & {
    _academy: Publication["_academy"] & {
      authoring_revision: number;
      exercises: Record<string, ExerciseBundle>;
    };
  } = {
    ...structuredClone(draft),
    _academy: {
      version: 1,
      authoring_revision: authoringRevision,
      level: "beginner",
      mentor: null,
      tags: [],
      prerequisites: [],
      lessons: {},
      tests: {},
      exercises: {},
    },
  };
  let finals = 0;
  const questionIds = new Set<string>();
  for (const chapter of snapshot.chapters) {
    if (!chapter.title.trim()) invalidCourse("Every chapter needs a title");
    if (chapter.lessons.filter((l) => l.kind === "test").length > 1)
      invalidCourse("A chapter can contain at most one test");
    for (const lesson of chapter.lessons) {
      if (!lesson.title.trim()) invalidCourse("Every lesson needs a title");
      if (!lesson.visible) continue;
      const source = (
        await client.query(
          "SELECT id,course_id,chapter_id,kind,content FROM lessons WHERE id=$1",
          [lesson.id],
        )
      ).rows[0];
      if (
        !source ||
        source.course_id !== courseId ||
        source.chapter_id !== chapter.id ||
        source.kind !== lesson.kind
      )
        invalidCourse("Lesson ownership differs from draft");
      const rows = (
        await client.query(
          "SELECT id,lesson_id,prompt,kind,options,correct_answer,explanation,shuffle_options FROM questions WHERE lesson_id=$1 ORDER BY sort_order,id",
          [lesson.id],
        )
      ).rows;
      const qs: PrivateQuestion[] = [];
      for (const q of rows) {
        if (questionIds.has(q.id))
          invalidCourse("A question identity cannot appear twice");
        questionIds.add(q.id);
        const privateQuestion: PrivateQuestion = {
          id: q.id,
          type: q.kind,
          prompt: q.prompt,
          explanation: q.explanation,
        };
        if (q.kind === "choice" || q.kind === "multi_choice") {
          privateQuestion.options = q.options;
          privateQuestion.shuffle_options = q.shuffle_options === true;
        }
        if (q.kind !== "code")
          privateQuestion.correct_answer = q.correct_answer;
        else {
          const exercises = (
            await client.query(
              "SELECT id,lesson_id,title,program_id,public_config,official_tests FROM exercises WHERE lesson_id=$1 AND public_config->>'question_id'=$2 ORDER BY id",
              [lesson.id, q.id],
            )
          ).rows;
          if (exercises.length !== 1)
            invalidCourse(
              "Code questions require exactly one matching exercise",
              `lessons.${lesson.id}`,
            );
          const e = exercises[0]!;
          let exercise: ExerciseBundle;
          try {
            exercise = bundle({
              version: 1,
              program_id: e.program_id,
              public_config: { ...e.public_config, title: e.title },
              official_tests: e.official_tests,
            });
          } catch (error) {
            if (error instanceof AcademyError)
              invalidCourse(
                "Code exercise content is incomplete or invalid",
                `lessons.${lesson.id}`,
              );
            throw error;
          }
          if (!(await approvalFor(client, exercise)))
            invalidCourse(
              "Code exercise program and official tests require approval: operator approval in server settings, or a President/Vice President in Admin (Exercise approvals)",
              `lessons.${lesson.id}`,
            );
          snapshot._academy.exercises[e.id] = exercise;
          privateQuestion.exercise_id = e.id;
          privateQuestion.playground_url =
            e.public_config.playground_url ?? null;
          privateQuestion.test_count = exercise.official_tests.length;
        }
        qs.push(privateQuestion);
      }
      // Snapshot the authoritative count; the learner never trusts a UI count.
      lesson.question_count = qs.length;
      if (lesson.kind === "test") {
        const test = (
          await client.query(
            "SELECT id,course_id,chapter_id,time_limit_minutes,pass_percent,max_attempts,cooldown_minutes,is_final,shuffle_questions,questions_per_attempt FROM tests WHERE id=$1",
            [lesson.id],
          )
        ).rows[0];
        if (
          !test ||
          test.course_id !== courseId ||
          test.chapter_id !== chapter.id
        )
          invalidCourse("Test ownership differs from draft");
        if (test.is_final) finals++;
        if (
          test.questions_per_attempt !== null &&
          test.questions_per_attempt > qs.length
        )
          invalidCourse(
            "questions_per_attempt exceeds the number of test questions",
            `lessons.${lesson.id}`,
          );
        snapshot._academy.tests[lesson.id] = {
          description: null,
          time_limit_minutes: test.time_limit_minutes,
          pass_percent: test.pass_percent,
          max_attempts: test.max_attempts,
          cooldown_minutes: test.cooldown_minutes,
          is_final: draft.certificate && test.is_final,
          questions: qs,
          shuffle_questions: test.shuffle_questions === true,
          questions_per_attempt: test.questions_per_attempt ?? null,
        };
      } else {
        const c = source.content as Record<string, unknown> | null;
        const referencedVideoIds: string[] = [];
        if (c && typeof c === "object") {
          if (typeof c.video_asset_id === "string") referencedVideoIds.push(c.video_asset_id);
          if (Array.isArray(c.media)) {
            for (const m of c.media) {
              if (m && typeof m === "object" && typeof (m as Record<string, unknown>).video_asset_id === "string") {
                referencedVideoIds.push((m as Record<string, unknown>).video_asset_id as string);
              }
            }
          }
        }
        if (referencedVideoIds.length > 0) {
          const uniqueIds = [...new Set(referencedVideoIds)];
          const found = (await client.query<{ id: string }>(
            "SELECT id::text FROM video_assets WHERE id = ANY($1::uuid[])",
            [uniqueIds],
          )).rows.map((r) => r.id);
          if (found.length !== uniqueIds.length) {
            invalidCourse("Referenced video_asset_id does not exist", `lessons.${lesson.id}`);
          }
        }
        snapshot._academy.lessons[lesson.id] = {
          content: source.content,
          questions: qs,
        };
      }
    }
  }
  if (draft.certificate && finals !== 1)
    invalidCourse("Certificate courses require exactly one visible final test");
  let badLesson: string | undefined;
  if (!publication(snapshot, (id) => (badLesson ??= id)))
    invalidCourse(
      "Visible content, questions or test policy are incomplete or invalid",
      badLesson ? `lessons.${badLesson}` : undefined,
    );
  return snapshot;
}
