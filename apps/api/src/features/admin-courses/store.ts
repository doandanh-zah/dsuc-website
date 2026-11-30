import { randomUUID } from "node:crypto";
import type { PoolClient, QueryResultRow } from "pg";
import type { RouteDatabase } from "../../routes/types.ts";
import { withAdminTransaction, writeAudit } from "../admin-users/audit.ts";
import {
  AdminInputError,
  missing,
  object,
  opaque,
  queryFields,
  text,
  uuidPattern,
} from "../admin-users/common.ts";
import {
  conflict,
  countChanges,
  draftPatch,
  projectDraft,
  slug,
  type CourseDraft,
  infoFields,
} from "./model.ts";
import { buildPublication } from "./publication.ts";

export interface CourseRow extends QueryResultRow {
  id: string;
  slug: string;
  track_key: string | null;
  status: "draft" | "published" | "hidden";
  draft: CourseDraft & { _content_revision?: number };
  published: CourseDraft | null;
  created_at: Date;
  updated_at: Date;
  published_at: Date | null;
}
export const courseColumns =
  "id,slug,track_key,status,draft,published,created_at,updated_at,published_at";
export const updateClock =
  "GREATEST(date_trunc('milliseconds',clock_timestamp()),updated_at+interval '1 millisecond')";
export async function lockCourse(
  client: PoolClient,
  id: string,
): Promise<CourseRow> {
  if (!uuidPattern.test(id)) missing();
  const row = (
    await client.query<CourseRow>(
      `SELECT ${courseColumns} FROM courses WHERE id=$1 FOR UPDATE`,
      [id],
    )
  ).rows[0];
  if (!row) missing();
  return row;
}
export async function audit(
  client: PoolClient,
  actorId: string,
  action: string,
  table: string,
  recordId: string,
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null,
) {
  await writeAudit(client, { actorId, action, table, recordId, before, after });
}
async function learnerCount(client: PoolClient, id: string) {
  return (
    await client.query<{ n: number }>(
      `SELECT count(DISTINCT user_id)::int AS n FROM (
    SELECT p.user_id FROM lesson_progress p JOIN lessons l ON l.id=p.lesson_id WHERE l.course_id=$1
    UNION SELECT a.user_id FROM test_attempts a JOIN tests t ON t.id=a.test_id WHERE t.course_id=$1
    UNION SELECT a.user_id FROM lesson_answers a JOIN questions q ON q.id=a.question_id JOIN lessons l ON l.id=q.lesson_id WHERE l.course_id=$1
    UNION SELECT user_id FROM certificates WHERE course_id=$1
  ) learners`,
      [id],
    )
  ).rows[0]!.n;
}
export async function courseDto(client: PoolClient, row: CourseRow) {
  const d = projectDraft(row.draft),
    p = row.published ? projectDraft(row.published) : null;
  return {
    id: row.id,
    status: row.status,
    created_at: row.created_at.toISOString(),
    updated_at: row.updated_at.toISOString(),
    published_at: row.published_at?.toISOString() ?? null,
    learner_count: await learnerCount(client, row.id),
    pending_changes:
      countChanges(p, d) +
      (p &&
      (row.draft._content_revision ?? 0) !==
        ((
          row.published as unknown as {
            _academy?: { authoring_revision?: number };
          }
        )?._academy?.authoring_revision ?? 0)
        ? 1
        : 0),
    draft: d,
    published: p,
  };
}
async function trackExists(client: PoolClient, key: string | null) {
  if (key === null) return;
  if (
    !(
      await client.query("SELECT 1 FROM tracks WHERE key=$1 FOR KEY SHARE", [
        key,
      ])
    ).rowCount
  )
    throw new AdminInputError(
      422,
      "invalid_field",
      "Unknown track",
      "track_key",
    );
}
async function availableSlug(
  client: PoolClient,
  value: string,
  excluding: string | null = null,
) {
  if (
    (
      await client.query(
        "SELECT 1 FROM courses WHERE id IS DISTINCT FROM $2::uuid AND (slug=$1 OR published->>'slug'=$1)",
        [value, excluding],
      )
    ).rowCount
  )
    conflict("slug_taken", "Course slug is already in use");
}
/** Materialize identities without deleting objects referenced by learning history. */
export async function syncStructure(
  client: PoolClient,
  courseId: string,
  d: CourseDraft,
) {
  const chapters = d.chapters.map((c) => c.id),
    lessons = d.chapters.flatMap((c) => c.lessons.map((l) => l.id));
  if (
    (
      await client.query(
        "SELECT 1 FROM chapters WHERE id=ANY($1::uuid[]) AND course_id<>$2 UNION ALL SELECT 1 FROM lessons WHERE id=ANY($3::uuid[]) AND course_id<>$2 UNION ALL SELECT 1 FROM tests WHERE id=ANY($3::uuid[]) AND course_id<>$2 LIMIT 1",
        [chapters, courseId, lessons],
      )
    ).rowCount
  )
    conflict("id_conflict", "An identity belongs to another course");
  // The snapshot uses one namespace for chapter and lesson identities.
  if (
    (
      await client.query(
        "SELECT 1 FROM lessons WHERE id=ANY($1::uuid[]) UNION ALL SELECT 1 FROM chapters WHERE id=ANY($2::uuid[]) LIMIT 1",
        [chapters, lessons],
      )
    ).rowCount
  )
    conflict("id_conflict", "An identity has another content type");
  await client.query("UPDATE chapters SET visible=false WHERE course_id=$1", [
    courseId,
  ]);
  await client.query("UPDATE lessons SET visible=false WHERE course_id=$1", [
    courseId,
  ]);
  for (const [ci, c] of d.chapters.entries()) {
    await client.query(
      `INSERT INTO chapters(id,course_id,title,sort_order,visible) VALUES($1,$2,$3,$4,true)
      ON CONFLICT(id) DO UPDATE SET title=EXCLUDED.title,sort_order=EXCLUDED.sort_order,visible=true`,
      [c.id, courseId, c.title, ci + 1],
    );
    for (const [li, l] of c.lessons.entries()) {
      const previous = (
        await client.query<{ kind: string }>(
          "SELECT kind FROM lessons WHERE id=$1",
          [l.id],
        )
      ).rows[0];
      if (
        previous &&
        previous.kind !== l.kind &&
        (
          await client.query(
            `SELECT 1 FROM lesson_progress WHERE lesson_id=$1 UNION ALL SELECT 1 FROM questions WHERE lesson_id=$1 UNION ALL SELECT 1 FROM tests WHERE id=$1 UNION ALL SELECT 1 FROM exercises WHERE lesson_id=$1 LIMIT 1`,
            [l.id],
          )
        ).rowCount
      )
        conflict("record_in_use", "A referenced lesson cannot change kind");
      await client.query(
        `INSERT INTO lessons(id,course_id,chapter_id,title,kind,sort_order,visible) VALUES($1,$2,$3,$4,$5,$6,$7)
        ON CONFLICT(id) DO UPDATE SET chapter_id=EXCLUDED.chapter_id,title=EXCLUDED.title,kind=EXCLUDED.kind,sort_order=EXCLUDED.sort_order,visible=EXCLUDED.visible`,
        [l.id, courseId, c.id, l.title, l.kind, li + 1, l.visible],
      );
      if (l.kind === "test")
        await client.query(
          `INSERT INTO tests(id,course_id,chapter_id,title) VALUES($1,$2,$3,$4)
        ON CONFLICT(id) DO UPDATE SET chapter_id=EXCLUDED.chapter_id,title=EXCLUDED.title`,
          [l.id, courseId, c.id, l.title],
        );
    }
  }
}
export async function listCourses(
  db: RouteDatabase,
  actor: string,
  params: URLSearchParams,
) {
  queryFields(params, ["track"]);
  const track = params.has("track")
    ? opaque(params.get("track"), "track", false)
    : null;
  return withAdminTransaction(db, actor, async (client) => {
    const rows = (
      await client.query<CourseRow>(
        `SELECT ${courseColumns} FROM courses WHERE ($1::text IS NULL OR track_key=$1) ORDER BY updated_at DESC,id`,
        [track],
      )
    ).rows;
    const out = [];
    for (const row of rows) {
      const dto = await courseDto(client, row);
      out.push({
        id: row.id,
        slug: dto.draft.slug,
        title: dto.draft.title,
        track_key: dto.draft.track_key,
        status: row.status,
        chapter_count: dto.draft.chapters.length,
        lesson_count: dto.draft.chapters.reduce(
          (n, c) => n + c.lessons.length,
          0,
        ),
        learner_count: dto.learner_count,
        pending_changes: dto.pending_changes,
        updated_at: dto.updated_at,
      });
    }
    return out;
  });
}
export async function getCourse(db: RouteDatabase, actor: string, id: string) {
  return withAdminTransaction(db, actor, async (client) =>
    courseDto(client, await lockCourse(client, id)),
  );
}
export async function createCourse(
  db: RouteDatabase,
  actor: string,
  input: unknown,
  generic = false,
) {
  const v = object(
    input,
    generic
      ? [...infoFields, "base_updated_at"]
      : ["title", "slug", "track_key", "visibility", "members_only"],
    ["title", "slug", "track_key"],
  );
  if (generic && v.base_updated_at !== undefined && v.base_updated_at !== null)
    throw new AdminInputError(
      422,
      "invalid_field",
      "New courses have no draft timestamp",
      "base_updated_at",
    );
  const accessPatch = draftPatch({
    ...(Object.hasOwn(v, "visibility") ? { visibility: v.visibility } : {}),
    ...(Object.hasOwn(v, "members_only") ? { members_only: v.members_only } : {}),
    base_updated_at: null,
  }).patch;
  const membersOnly = accessPatch.members_only ?? false;
  const d: CourseDraft = {
    title: text(v.title, "title", 120, false, true)!,
    slug: slug(v.slug),
    track_key: opaque(v.track_key, "track_key", false),
    description: "",
    cover_url: null,
    certificate: true,
    sequential: true,
    members_only: membersOnly,
    visibility: membersOnly ? "member_only" : "public",
    chapters: [],
    ...(generic ? draftPatch({ ...v, base_updated_at: null }).patch : {}),
  };
  return withAdminTransaction(db, actor, async (client) => {
    await trackExists(client, d.track_key);
    await availableSlug(client, d.slug);
    const row = (
      await client.query<CourseRow>(
        `INSERT INTO courses(slug,track_key,draft,created_at,updated_at) VALUES($1,$2,$3::jsonb,date_trunc('milliseconds',clock_timestamp()),date_trunc('milliseconds',clock_timestamp())) RETURNING ${courseColumns}`,
        [d.slug, d.track_key, JSON.stringify(d)],
      )
    ).rows[0]!;
    await syncStructure(client, row.id, d);
    await audit(client, actor, "create", "courses", row.id, null, {
      draft: d,
      status: row.status,
    });
    return courseDto(client, row);
  });
}
export async function saveCourse(
  db: RouteDatabase,
  actor: string,
  id: string,
  input: unknown,
) {
  const { patch, base } = draftPatch(input);
  return withAdminTransaction(db, actor, async (client) => {
    const before = await lockCourse(client, id);
    if (
      base === null ||
      new Date(base).getTime() !== before.updated_at.getTime()
    )
      conflict("stale_draft", "Course draft changed; reload before saving");
    const d = {
      ...projectDraft(before.draft),
      ...patch,
      _content_revision: before.draft._content_revision ?? 0,
    };
    await trackExists(client, d.track_key);
    await availableSlug(client, d.slug, id);
    await syncStructure(client, id, d);
    const row = (
      await client.query<CourseRow>(
        `UPDATE courses SET slug=$2,track_key=$3,draft=$4::jsonb,updated_at=${updateClock} WHERE id=$1 RETURNING ${courseColumns}`,
        [id, d.slug, d.track_key, JSON.stringify(d)],
      )
    ).rows[0]!;
    await audit(
      client,
      actor,
      "update",
      "courses",
      id,
      { draft: projectDraft(before.draft) },
      { draft: d },
    );
    return courseDto(client, row);
  });
}
export async function publishCourse(
  db: RouteDatabase,
  actor: string,
  id: string,
) {
  return withAdminTransaction(db, actor, async (client) => {
    const before = await lockCourse(client, id),
      d = projectDraft(before.draft);
    await trackExists(client, d.track_key);
    await availableSlug(client, d.slug, id);
    await syncStructure(client, id, d);
    const snapshot = await buildPublication(
      client,
      id,
      d,
      before.draft._content_revision ?? 0,
    );
    const row = (
      await client.query<CourseRow>(
        `UPDATE courses SET published=$2::jsonb,status='published',published_at=date_trunc('milliseconds',clock_timestamp()),updated_at=${updateClock} WHERE id=$1 RETURNING ${courseColumns}`,
        [id, JSON.stringify(snapshot)],
      )
    ).rows[0]!;
    await audit(
      client,
      actor,
      "publish",
      "courses",
      id,
      { status: before.status, published: before.published },
      { status: row.status, published: snapshot },
    );
    return courseDto(client, row);
  });
}
export async function unpublishCourse(
  db: RouteDatabase,
  actor: string,
  id: string,
) {
  return withAdminTransaction(db, actor, async (client) => {
    const before = await lockCourse(client, id);
    if (!before.published)
      conflict("not_published", "Course has not been published");
    const row = (
      await client.query<CourseRow>(
        `UPDATE courses SET status='hidden',updated_at=${updateClock} WHERE id=$1 RETURNING ${courseColumns}`,
        [id],
      )
    ).rows[0]!;
    await audit(
      client,
      actor,
      "unpublish",
      "courses",
      id,
      { status: before.status },
      { status: row.status },
    );
    return courseDto(client, row);
  });
}
export async function deleteCourse(
  db: RouteDatabase,
  actor: string,
  id: string,
) {
  return withAdminTransaction(db, actor, async (client) => {
    const before = await lockCourse(client, id);
    // Published identities and any learning history are retained, including hidden courses.
    if (
      before.published ||
      (await learnerCount(client, id)) ||
      (
        await client.query(
          "SELECT 1 FROM exercise_submissions s JOIN exercises e ON e.id=s.exercise_id JOIN lessons l ON l.id=e.lesson_id WHERE l.course_id=$1 LIMIT 1",
          [id],
        )
      ).rowCount
    )
      conflict(
        "course_in_use",
        "Hide courses with published content or learner history",
      );
    await audit(
      client,
      actor,
      "delete",
      "courses",
      id,
      { draft: before.draft, status: before.status },
      null,
    );
    await client.query("DELETE FROM tests WHERE course_id=$1", [id]);
    await client.query(
      "DELETE FROM exercises WHERE lesson_id IN (SELECT id FROM lessons WHERE course_id=$1)",
      [id],
    );
    await client.query(
      "DELETE FROM questions WHERE lesson_id IN (SELECT id FROM lessons WHERE course_id=$1)",
      [id],
    );
    await client.query("DELETE FROM courses WHERE id=$1", [id]);
  });
}
async function tracks(client: PoolClient) {
  return (
    await client.query<{
      key: string;
      title: string;
      description: string | null;
      course_count: number;
    }>(
      `SELECT t.key,t.title,t.description,(SELECT count(*)::int FROM courses c WHERE c.track_key=t.key OR c.published->>'track_key'=t.key) AS course_count FROM tracks t ORDER BY sort_order,key`,
    )
  ).rows;
}
export async function listTracks(db: RouteDatabase, actor: string) {
  return withAdminTransaction(db, actor, tracks);
}
export async function mutateTrack(
  db: RouteDatabase,
  actor: string,
  operation: "create" | "update" | "delete",
  key: string | null,
  input: unknown,
) {
  const v =
    operation === "delete"
      ? {}
      : object(
          input,
          ["title", "description"],
          operation === "create" ? ["title", "description"] : [],
        );
  const title = Object.hasOwn(v, "title")
    ? text(v.title, "title", 120, false, true)
    : undefined;
  const description = Object.hasOwn(v, "description")
    ? text(v.description, "description", 300, true)
    : undefined;
  return withAdminTransaction(db, actor, async (client) => {
    const before =
      key === null
        ? null
        : (
            await client.query(
              "SELECT key,title,description,sort_order FROM tracks WHERE key=$1 FOR UPDATE",
              [key],
            )
          ).rows[0];
    if (operation !== "create" && !before) missing();
    if (operation === "delete") {
      if (
        (
          await client.query(
            "SELECT 1 FROM courses WHERE track_key=$1 OR published->>'track_key'=$1 LIMIT 1",
            [key],
          )
        ).rowCount
      )
        conflict("track_not_empty", "A course still uses this track");
      await client.query("DELETE FROM tracks WHERE key=$1", [key]);
      await audit(client, actor, "delete", "tracks", key!, before!, null);
      return null;
    }
    const actualKey = key ?? randomUUID();
    if (operation === "create")
      await client.query(
        "INSERT INTO tracks(key,title,description,sort_order) VALUES($1,$2,$3,(SELECT coalesce(max(sort_order),0)+1 FROM tracks))",
        [actualKey, title, description],
      );
    else
      await client.query(
        "UPDATE tracks SET title=$2,description=$3,updated_at=clock_timestamp() WHERE key=$1",
        [
          actualKey,
          title ?? before!.title,
          description === undefined ? before!.description : description,
        ],
      );
    const after = (await tracks(client)).find((t) => t.key === actualKey)!;
    await audit(client, actor, operation, "tracks", actualKey, before, after);
    return after;
  });
}
export async function reorderTracks(
  db: RouteDatabase,
  actor: string,
  input: unknown,
) {
  const v = object(input, ["keys"], ["keys"]);
  if (
    !Array.isArray(v.keys) ||
    v.keys.length > 1000 ||
    v.keys.some((k) => typeof k !== "string" || !k || k.length > 1000) ||
    new Set(v.keys).size !== v.keys.length
  )
    throw new AdminInputError(
      422,
      "invalid_field",
      "Invalid track keys",
      "keys",
    );
  const keys = v.keys as string[];
  return withAdminTransaction(db, actor, async (client) => {
    const before = await tracks(client);
    if (
      keys.length !== before.length ||
      keys.some((k) => !before.some((t) => t.key === k))
    )
      throw new AdminInputError(
        422,
        "invalid_field",
        "Supply the complete track key set",
        "keys",
      );
    for (const [i, key] of keys.entries())
      await client.query(
        "UPDATE tracks SET sort_order=$2,updated_at=clock_timestamp() WHERE key=$1",
        [key, i + 1],
      );
    const after = await tracks(client);
    await audit(
      client,
      actor,
      "update",
      "tracks",
      "order",
      { keys: before.map((t) => t.key) },
      { keys },
    );
    return after;
  });
}
