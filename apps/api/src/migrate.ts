import { readdir, readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { makePool } from "./db.ts";
const { Pool } = pg;
export async function runMigrations(pool: pg.Pool): Promise<string[]> {
  const migrationDir = fileURLToPath(new URL("../migrations/", import.meta.url));
  const filenames = (await readdir(migrationDir)).filter((f) => /^\d+_[a-z0-9_]+\.sql$/.test(f)).sort();
  if (!filenames.length) throw new Error("No SQL migrations found");
  const client = await pool.connect();
  const applied: string[] = [];
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(774367123)");
    await client.query("CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())");
    for (const name of filenames) {
      const sql = await readFile(new URL("../migrations/" + name, import.meta.url), "utf8");
      const checksum = createHash("sha256").update(sql).digest("hex");
      const old = await client.query<{checksum: string}>("SELECT checksum FROM schema_migrations WHERE name = $1", [name]);
      if (old.rows.length) {
        if (old.rows[0]?.checksum !== checksum) throw new Error("Migration checksum changed: " + name);
        continue;
      }
      await client.query(sql);
      await client.query("INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)", [name, checksum]);
      applied.push(name);
    }
    await client.query("COMMIT");
    return applied;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const pool = makePool();
  runMigrations(pool).then((files) => {
    process.stdout.write("Database migrations applied: " + files.length + "\n");
  }).catch(() => {
    process.stderr.write("Database migration failed; inspect trusted service logs.\n");
    process.exitCode = 1;
  }).finally(() => pool.end());
}
