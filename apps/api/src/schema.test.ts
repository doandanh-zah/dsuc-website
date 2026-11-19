import { test } from "node:test";
import assert from "node:assert/strict";
import { makePool } from "./db.ts";
import { runMigrations } from "./migrate.ts";
test("PostgreSQL migrations are idempotent and create required tables", async (t) => {
  if (!process.env.DATABASE_URL) { t.skip("DATABASE_URL missing"); return; }
  const pool = makePool();
  try {
    const changed = await runMigrations(pool);
    assert.deepEqual(changed, []);
    const { rows } = await pool.query<{ name: string }>(
      "SELECT table_name AS name FROM information_schema.tables WHERE table_schema = 'public'"
    );
    const names = new Set(rows.map((r) => r.name));
    for (const table of ["users","departments","role_requests","projects","badges","user_badges","badge_award_events","tracks","courses","chapters","lessons","tests","test_attempts","lesson_progress","certificates","site_stats","partners","audit_log"]) {
      assert.ok(names.has(table), "Missing table " + table);
    }
    const role = await pool.query<{role: string; status: string}>("SELECT column_default FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'role'");
    assert.equal(role.rowCount, 1);
  } finally { await pool.end(); }
});
