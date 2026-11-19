import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("../../../supabase/scripts/migrate.mjs", import.meta.url));
const baseline = { ...process.env, SUPABASE_ACCESS_TOKEN: "", SUPABASE_DB_PASSWORD: "", SUPABASE_PROJECT_REF: "" };
test("hosted CLI preflight fails before any prompt or network when a credential is missing", () => {
  for (const missing of ["SUPABASE_ACCESS_TOKEN", "SUPABASE_DB_PASSWORD", "SUPABASE_PROJECT_REF"]) {
    const env = { ...baseline, SUPABASE_ACCESS_TOKEN: "test-token-never-print", SUPABASE_DB_PASSWORD: "test-password-never-print", SUPABASE_PROJECT_REF: "qhjlstvpybbkzfcojthg", [missing]: "", SUPABASE_CLI_PATH: "/nonexistent-cli" };
    const result = spawnSync(process.execPath, [script, "apply"], { env, encoding: "utf8", timeout: 1000, stdio: ["ignore", "pipe", "pipe"] });
    assert.equal(result.status, 1);
    assert.match(result.stderr, new RegExp(`Missing ${missing}`));
    assert.doesNotMatch(result.stdout + result.stderr, /test-token-never-print|test-password-never-print/);
  }
});
test("hosted CLI refuses unrelated project references before invoking the executable", () => {
  const env = { ...baseline, SUPABASE_ACCESS_TOKEN: "test", SUPABASE_DB_PASSWORD: "test", SUPABASE_PROJECT_REF: "vunhqgzasfxhabyndpbl", SUPABASE_CLI_PATH: "/nonexistent-cli" };
  const result = spawnSync(process.execPath, [script, "apply"], { env, encoding: "utf8", timeout: 1000, stdio: ["ignore", "pipe", "pipe"] });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /does not match the approved/);
});
