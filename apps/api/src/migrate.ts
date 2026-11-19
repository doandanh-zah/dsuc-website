import { readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type pg from "pg";
import { makePool } from "./db.ts";

// Compatibility for existing callers: this is now a read-only readiness check.
// Only the Supabase CLI writes migration history or executes migration SQL.
export async function runMigrations(pool: pg.Pool): Promise<string[]> {
  const migrationDir = fileURLToPath(new URL("../../../supabase/migrations/", import.meta.url));
  const versions = (await readdir(migrationDir))
    .filter(name => /^\d{14}_[a-z0-9_]+\.sql$/.test(name)).map(name => name.slice(0, 14)).sort();
  if (!versions.length) throw new Error("No Supabase migrations found");
  const { rows } = await pool.query<{version: string}>(
    "SELECT version FROM supabase_migrations.schema_migrations ORDER BY version"
  );
  if (rows.map(row => row.version).join(",") !== versions.join(",")) {
    throw new Error("Migration history differs; use the Supabase CLI deployment procedure");
  }
  return [];
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const pool = makePool();
  runMigrations(pool).then(() => {
    process.stdout.write("Supabase migration history is current (read-only check).\n");
  }).catch(() => {
    process.stderr.write("Migration readiness failed; run the documented Supabase CLI procedure.\n");
    process.exitCode = 1;
  }).finally(() => pool.end());
}
