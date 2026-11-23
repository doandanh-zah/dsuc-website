import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { makePool } from "./db.ts";

const migration = new URL("../../../supabase/migrations/20261119182755_freeze_attempt_policy.sql", import.meta.url);

test("forward policy migration keeps old attempt answers/questions and gives an explicit unknown policy", async t => {
  if (!process.env.DATABASE_URL) { t.skip("DATABASE_URL missing"); return; }
  const pool = makePool(); const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Exercise the checked-in forward SQL against an old-row fixture without
    // altering application tables or rewriting Supabase migration history.
    await client.query("CREATE TEMP TABLE policy_upgrade_fixture (id uuid PRIMARY KEY, questions_snapshot jsonb NOT NULL, answers jsonb NOT NULL)");
    const questions = [{id: "question-one", correct_answer: "private answer", prompt: "Question"}];
    const answers = {"question-one": "submitted answer"};
    const id = randomUUID();
    await client.query("INSERT INTO policy_upgrade_fixture VALUES ($1,$2,$3)", [id, JSON.stringify(questions), JSON.stringify(answers)]);
    const source = await readFile(migration, "utf8");
    assert.equal(source.split("ALTER TABLE dsuc.test_attempts").length, 2);
    await client.query(source.replace("ALTER TABLE dsuc.test_attempts", "ALTER TABLE pg_temp.policy_upgrade_fixture"));
    const result = (await client.query("SELECT * FROM policy_upgrade_fixture WHERE id=$1", [id])).rows[0];
    assert.deepEqual(result.policy_snapshot, {});
    assert.deepEqual(result.questions_snapshot, questions);
    assert.deepEqual(result.answers, answers);
  } finally { await client.query("ROLLBACK"); client.release(); await pool.end(); }
});

test("attempt policy snapshots are nonnullable JSON objects and preserve private schema protection", async t => {
  if (!process.env.DATABASE_URL) { t.skip("DATABASE_URL missing"); return; }
  const pool = makePool(); const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const user = randomUUID(), course = randomUUID(), testId = randomUUID();
    await client.query("INSERT INTO users(id,privy_did) VALUES ($1,$2)", [user, `did:privy:policy-${user}`]);
    await client.query("INSERT INTO courses(id,slug) VALUES ($1,$2)", [course, `policy-${course}`]);
    await client.query("INSERT INTO tests(id,course_id,title) VALUES ($1,$2,'Policy test')", [testId, course]);
    const policy = {version: 1, course_id: course, course_slug: `policy-${course}`, course_title: "Course at start", chapter: null, lesson: null, pass_percent: 70, max_attempts: 3, cooldown_minutes: 30, time_limit_minutes: 15, is_final: true, certificate_enabled: true};
    const row = (await client.query("INSERT INTO test_attempts(user_id,test_id,attempt_number,expires_at,policy_snapshot) VALUES ($1,$2,1,now()+interval '15 minutes',$3) RETURNING id, policy_snapshot", [user, testId, JSON.stringify(policy)])).rows[0];
    assert.deepEqual(row.policy_snapshot, policy);
    for (const [invalid, code] of [["[]", "23514"], ["null", "23514"], [null, "23502"]]) {
      await client.query("SAVEPOINT invalid_policy");
      await assert.rejects(client.query("UPDATE test_attempts SET policy_snapshot=$1 WHERE id=$2", [invalid, row.id]), (error: unknown) => (error as {code: string}).code === code);
      await client.query("ROLLBACK TO SAVEPOINT invalid_policy");
    }
    const defaultRow = (await client.query("INSERT INTO test_attempts(user_id,test_id,attempt_number,expires_at,submitted_at) VALUES ($1,$2,2,now()+interval '15 minutes',now()) RETURNING policy_snapshot", [user, testId])).rows[0];
    assert.deepEqual(defaultRow.policy_snapshot, {});
    const tables = (await client.query("SELECT count(*)::int AS total, bool_and(c.relrowsecurity) AS all_rls FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='dsuc' AND c.relkind='r'")).rows[0];
    assert.equal(tables.total, 32);
    assert.equal(tables.all_rls, true);
    for (const role of ["anon", "authenticated", "service_role"]) {
      const access = (await client.query("SELECT has_schema_privilege($1,'dsuc','USAGE') AS schema_access, has_column_privilege($1,'dsuc.test_attempts','policy_snapshot','SELECT,INSERT,UPDATE') AS column_access", [role])).rows[0];
      assert.equal(access.schema_access, false);
      assert.equal(access.column_access, false);
    }
  } finally { await client.query("ROLLBACK"); client.release(); await pool.end(); }
});
