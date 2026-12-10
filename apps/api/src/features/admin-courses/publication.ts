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
import {
  extractReferencedVideoAssetIds,
  normalizeAndValidateLessonContent,
} from "./content-normalize.ts";
import { projectDraft, type CourseDraft, type LessonKind } from "./model.ts";

export interface CourseValidationIssue {
  course_id: string;
  chapter_id: string | null;
  lesson_id: string | null;
  field: string;
  code: string;
  message: string;
  suggested_fix: string;
}

function diagnoseLessonContent(
  courseId: string,
  chapterId: string,
  lessonId: string,
  kind: LessonKind,
  rawContent: unknown,
): CourseValidationIssue[] {
  if (rawContent === null || rawContent === undefined) {
    return [{
      course_id: courseId,
      chapter_id: chapterId,
      lesson_id: lessonId,
      field: `lessons.${lessonId}`,
      code: "missing_content",
      message: `Visible ${kind} lesson has no content`,
      suggested_fix: `Call set_lesson_content for lesson ${lessonId} with a valid ${kind} content object, or set visible=false.`,
    }];
  }
  try {
    normalizeAndValidateLessonContent(kind, rawContent);
  } catch (e) {
    if (e instanceof AdminInputError) {
      return [{
        course_id: courseId,
        chapter_id: chapterId,
        lesson_id: lessonId,
        field: `lessons.${lessonId}${e.field ? `.${e.field}` : ""}`,
        code: e.code,
        message: e.message,
        suggested_fix: `Fix ${e.field ?? "content"} on lesson ${lessonId} and re-save via set_lesson_content.`,
      }];
    }
    throw e;
  }
  // Check legacy draft rows missing required normalized keys before backfill
  if (kind === "reading" && rawContent && typeof rawContent === "object") {
    const files = (rawContent as Record<string, unknown>).files;
    if (Array.isArray(files)) {
      const issues: CourseValidationIssue[] = [];
      files.forEach((f, idx) => {
        if (f && typeof f === "object") {
          const file = f as Record<string, unknown>;
          if (!Object.hasOwn(file, "language") || typeof file.language !== "string" || !file.language.trim()) {
            issues.push({
              course_id: courseId,
              chapter_id: chapterId,
              lesson_id: lessonId,
              field: `lessons.${lessonId}.content.files[${idx}].language`,
              code: "missing_file_language",
              message: `Reading file[${idx}] is missing required language string`,
              suggested_fix: `Re-save lesson ${lessonId} via set_lesson_content (language will normalize to "text") or specify a language.`,
            });
          }
          if (!Array.isArray(file.highlight)) {
            issues.push({
              course_id: courseId,
              chapter_id: chapterId,
              lesson_id: lessonId,
              field: `lessons.${lessonId}.content.files[${idx}].highlight`,
              code: "missing_file_highlight",
              message: `Reading file[${idx}] is missing required highlight array`,
              suggested_fix: `Re-save lesson ${lessonId} via set_lesson_content (highlight will normalize to []).`,
            });
          }
        }
      });
      if (issues.length > 0) return issues;
    }
  }
  if (kind === "slide" && rawContent && typeof rawContent === "object") {
    const pages = (rawContent as Record<string, unknown>).pages;
    if (Array.isArray(pages)) {
      const issues: CourseValidationIssue[] = [];
      pages.forEach((p, idx) => {
        if (p && typeof p === "object" && typeof (p as Record<string, unknown>).alt !== "string") {
          issues.push({
            course_id: courseId,
            chapter_id: chapterId,
            lesson_id: lessonId,
            field: `lessons.${lessonId}.content.pages[${idx}].alt`,
            code: "missing_slide_alt",
            message: `Slide page[${idx}] is missing alt string`,
            suggested_fix: `Re-save lesson ${lessonId} via set_lesson_content (alt will normalize to "").`,
          });
        }
      });
      if (issues.length > 0) return issues;
    }
  }
  return [];
}

/** Collect all publication readiness issues for a course without stopping at the first error. */
export async function collectCourseValidationIssues(
  client: PoolClient,
  courseId: string,
  draft: CourseDraft,
): Promise<CourseValidationIssue[]> {
  const issues: CourseValidationIssue[] = [];
  if (!draft.track_key) {
    issues.push({
      course_id: courseId,
      chapter_id: null,
      lesson_id: null,
      field: "track_key",
      code: "missing_track",
      message: "Choose a course track",
      suggested_fix: "Set track_key to an existing track from list_tracks via update_course.",
    });
  }
  if (!draft.chapters.some((c) => c.lessons.some((l) => l.visible))) {
    issues.push({
      course_id: courseId,
      chapter_id: null,
      lesson_id: null,
      field: "chapters",
      code: "no_visible_lessons",
      message: "At least one visible lesson is required",
      suggested_fix: "Mark at least one lesson visible=true via update_course.",
    });
  }

  let finals = 0;
  for (const chapter of draft.chapters) {
    if (!chapter.title.trim()) {
      issues.push({
        course_id: courseId,
        chapter_id: chapter.id,
        lesson_id: null,
        field: `chapters.${chapter.id}.title`,
        code: "empty_chapter_title",
        message: "Every chapter needs a title",
        suggested_fix: `Provide a non-empty title for chapter ${chapter.id}.`,
      });
    }
    if (chapter.lessons.filter((l) => l.kind === "test").length > 1) {
      issues.push({
        course_id: courseId,
        chapter_id: chapter.id,
        lesson_id: null,
        field: `chapters.${chapter.id}`,
        code: "multiple_tests_in_chapter",
        message: "A chapter can contain at most one test",
        suggested_fix: `Keep at most one test lesson in chapter ${chapter.id}.`,
      });
    }
    for (const lesson of chapter.lessons) {
      if (!lesson.title.trim()) {
        issues.push({
          course_id: courseId,
          chapter_id: chapter.id,
          lesson_id: lesson.id,
          field: `lessons.${lesson.id}.title`,
          code: "empty_lesson_title",
          message: "Every lesson needs a title",
          suggested_fix: `Provide a non-empty title for lesson ${lesson.id}.`,
        });
      }
      if (!lesson.visible) continue;
      const source = (
        await client.query(
          "SELECT id,course_id,chapter_id,kind,content FROM lessons WHERE id=$1",
          [lesson.id],
        )
      ).rows[0];
      if (!source || source.course_id !== courseId || source.chapter_id !== chapter.id || source.kind !== lesson.kind) {
        issues.push({
          course_id: courseId,
          chapter_id: chapter.id,
          lesson_id: lesson.id,
          field: `lessons.${lesson.id}`,
          code: "lesson_ownership_mismatch",
          message: "Lesson ownership differs from draft",
          suggested_fix: "Re-save course structure via update_course to sync lesson rows.",
        });
        continue;
      }
      const qs = (
        await client.query(
          "SELECT id,lesson_id,prompt,kind,options,correct_answer,explanation,shuffle_options FROM questions WHERE lesson_id=$1 ORDER BY sort_order,id",
          [lesson.id],
        )
      ).rows;
      for (const q of qs) {
        if (q.kind === "code") {
          const exercises = (
            await client.query(
              "SELECT id,lesson_id,title,program_id,public_config,official_tests FROM exercises WHERE lesson_id=$1 AND public_config->>'question_id'=$2 ORDER BY id",
              [lesson.id, q.id],
            )
          ).rows;
          if (exercises.length !== 1) {
            issues.push({
              course_id: courseId,
              chapter_id: chapter.id,
              lesson_id: lesson.id,
              field: `lessons.${lesson.id}`,
              code: "missing_code_exercise",
              message: "Code questions require exactly one matching exercise",
              suggested_fix: `Create an exercise for code question ${q.id} via create_exercise.`,
            });
          } else {
            const e = exercises[0]!;
            try {
              const ex = bundle({
                version: 1,
                program_id: e.program_id,
                public_config: { ...e.public_config, title: e.title },
                official_tests: e.official_tests,
              });
              if (!(await approvalFor(client, ex))) {
                issues.push({
                  course_id: courseId,
                  chapter_id: chapter.id,
                  lesson_id: lesson.id,
                  field: `lessons.${lesson.id}`,
                  code: "exercise_approval_required",
                  message: "Code exercise program and official tests require approval",
                  suggested_fix: `Have a President or Vice President approve exercise ${e.id}.`,
                });
              }
            } catch (err) {
              if (err instanceof AcademyError) {
                issues.push({
                  course_id: courseId,
                  chapter_id: chapter.id,
                  lesson_id: lesson.id,
                  field: `lessons.${lesson.id}`,
                  code: "invalid_code_exercise",
                  message: "Code exercise content is incomplete or invalid",
                  suggested_fix: `Inspect and update exercise ${e.id} via get_exercise / update_exercise.`,
                });
              } else throw err;
            }
          }
        }
      }
      if (lesson.kind === "test") {
        const t = (
          await client.query(
            "SELECT id,course_id,chapter_id,time_limit_minutes,pass_percent,max_attempts,cooldown_minutes,is_final,shuffle_questions,questions_per_attempt FROM tests WHERE id=$1",
            [lesson.id],
          )
        ).rows[0];
        if (!t || t.course_id !== courseId || t.chapter_id !== chapter.id) {
          issues.push({
            course_id: courseId,
            chapter_id: chapter.id,
            lesson_id: lesson.id,
            field: `lessons.${lesson.id}`,
            code: "missing_test_policy",
            message: "Test ownership differs from draft",
            suggested_fix: `Configure test policy for ${lesson.id} via set_test_policy.`,
          });
        } else {
          if (t.is_final) finals++;
          if (qs.length === 0) {
            issues.push({
              course_id: courseId,
              chapter_id: chapter.id,
              lesson_id: lesson.id,
              field: `lessons.${lesson.id}`,
              code: "empty_test_questions",
              message: "Visible test lesson must have at least one question",
              suggested_fix: `Add at least one question to test ${lesson.id} via create_question.`,
            });
          } else if (t.questions_per_attempt !== null && t.questions_per_attempt > qs.length) {
            issues.push({
              course_id: courseId,
              chapter_id: chapter.id,
              lesson_id: lesson.id,
              field: `lessons.${lesson.id}`,
              code: "invalid_questions_per_attempt",
              message: "questions_per_attempt exceeds the number of test questions",
              suggested_fix: `Lower questions_per_attempt or add more questions to test ${lesson.id}.`,
            });
          }
        }
      } else {
        issues.push(...diagnoseLessonContent(courseId, chapter.id, lesson.id, lesson.kind, source.content));
        const videoIds = extractReferencedVideoAssetIds(
          source.content && typeof source.content === "object"
            ? (source.content as Record<string, unknown>)
            : null,
        );
        if (videoIds.length > 0) {
          const found = new Set(
            (
              await client.query<{ id: string }>(
                "SELECT id::text FROM video_assets WHERE id = ANY($1::uuid[])",
                [videoIds],
              )
            ).rows.map((r) => r.id),
          );
          for (const vid of videoIds) {
            if (!found.has(vid)) {
              issues.push({
                course_id: courseId,
                chapter_id: chapter.id,
                lesson_id: lesson.id,
                field: `lessons.${lesson.id}.content.video_asset_id`,
                code: "missing_video_asset",
                message: `Referenced video_asset_id (${vid}) does not exist`,
                suggested_fix: `Create the video asset via upsert_video or remove video_asset_id on lesson ${lesson.id}.`,
              });
            }
          }
        }
      }
    }
  }
  if (draft.certificate && finals !== 1) {
    issues.push({
      course_id: courseId,
      chapter_id: null,
      lesson_id: null,
      field: "certificate",
      code: "invalid_final_test_count",
      message: "Certificate courses require exactly one visible final test",
      suggested_fix: "Set is_final=true on exactly one visible test lesson (or set certificate=false).",
    });
  }
  return issues;
}

/** Validate a single lesson's draft readiness without mutating anything. */
export async function validateLessonDraft(
  client: PoolClient,
  lessonId: string,
): Promise<{
  valid: boolean;
  course_id: string;
  chapter_id: string;
  lesson_id: string;
  kind: LessonKind;
  visible: boolean;
  issues: CourseValidationIssue[];
}> {
  const row = (
    await client.query<{
      id: string;
      course_id: string;
      chapter_id: string;
      kind: LessonKind;
      visible: boolean;
      content: unknown;
      draft: unknown;
    }>(
      `SELECT l.id::text, l.course_id::text, l.chapter_id::text, l.kind, l.visible, l.content, c.draft
       FROM lessons l JOIN courses c ON c.id = l.course_id
       WHERE l.id = $1`,
      [lessonId],
    )
  ).rows[0];
  if (!row) throw new AdminInputError(404, "not_found", "Resource not found");
  const allCourseIssues = await collectCourseValidationIssues(client, row.course_id, projectDraft(row.draft));
  const lessonIssues = allCourseIssues.filter((i) => i.lesson_id === lessonId);
  // Even if lesson is currently hidden, diagnose its content when non-null
  if (!row.visible && row.kind !== "test" && row.content !== null) {
    lessonIssues.push(...diagnoseLessonContent(row.course_id, row.chapter_id, row.id, row.kind, row.content));
  }
  return {
    valid: lessonIssues.length === 0,
    course_id: row.course_id,
    chapter_id: row.chapter_id,
    lesson_id: row.id,
    kind: row.kind,
    visible: row.visible,
    issues: lessonIssues,
  };
}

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
