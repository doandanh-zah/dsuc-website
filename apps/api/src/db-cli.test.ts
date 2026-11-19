import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { mkdtempSync, writeFileSync, chmodSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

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

test("hosted CLI enforces verified TLS, redacts secrets and rejects structured zero-exit failures", () => {
  const directory = mkdtempSync(join(tmpdir(), "dsuc-cli-test-"));
  const executable = join(directory, "supabase");
  writeFileSync(executable, `#!/usr/bin/env node
if (process.argv.includes('--version')) { process.stdout.write('3.2.0'); process.exit(0); }
if (process.env.PGSSLMODE !== 'verify-full') process.exit(3);
if (process.argv[2] === 'db' && process.argv[3] === 'lint') {
  process.stdout.write(JSON.stringify({_tag:'Error', error:{message:process.env.SUPABASE_DB_PASSWORD}}));
} else {
  process.stdout.write(process.env.SUPABASE_ACCESS_TOKEN);
}
`);
  chmodSync(executable, 0o700);
  try {
    const env = { ...baseline, SUPABASE_ACCESS_TOKEN: "token-sensitive-test", SUPABASE_DB_PASSWORD: "password-sensitive-test", SUPABASE_PROJECT_REF: "qhjlstvpybbkzfcojthg", SUPABASE_CLI_PATH: executable, PGSSLMODE: "disable" };
    const result = spawnSync(process.execPath, [script, "apply"], { env, encoding: "utf8", timeout: 15000, stdio: ["ignore", "pipe", "pipe"] });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /phase 'db lint' failed/);
    assert.match(result.stderr, /Earlier phases may already have completed/);
    assert.match(result.stdout, /\[REDACTED\]/);
    assert.doesNotMatch(result.stdout + result.stderr, /token-sensitive-test|password-sensitive-test/);
  } finally { rmSync(directory, { recursive: true, force: true }); }
});
