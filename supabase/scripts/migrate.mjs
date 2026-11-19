import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const expectedRef = "qhjlstvpybbkzfcojthg";
const root = fileURLToPath(new URL("../../", import.meta.url));
const cli = process.env.SUPABASE_CLI_PATH || "supabase";
const mode = process.argv[2] || "dry-run";
if (!["preflight", "dry-run", "apply"].includes(mode)) {
  process.stderr.write("Usage: node supabase/scripts/migrate.mjs preflight|dry-run|apply\n");
  process.exit(1);
}
for (const key of ["SUPABASE_ACCESS_TOKEN", "SUPABASE_DB_PASSWORD", "SUPABASE_PROJECT_REF"]) {
  if (!process.env[key]) {
    process.stderr.write(`Missing ${key}; no network or database action was attempted.\n`);
    process.exit(1);
  }
}
if (process.env.SUPABASE_PROJECT_REF !== expectedRef) {
  process.stderr.write("Project reference does not match the approved dsuc-website project.\n");
  process.exit(1);
}
function redact(output = "") {
  for (const key of ["SUPABASE_ACCESS_TOKEN", "SUPABASE_DB_PASSWORD"]) {
    for (const secret of [process.env[key], encodeURIComponent(process.env[key])]) {
      output = output.split(secret).join("[REDACTED]");
    }
  }
  return output.replace(/(postgres(?:ql)?:\/\/[^\s:@]+:)[^\s@]+@/gi, "$1[REDACTED]@");
}
function run(args, capture = false) {
  const phase = args.slice(0, 2).join(" ");
  const result = spawnSync(cli, args, {
    // Never inherit a permissive mode that could send hosted DB credentials
    // after TLS failure. PGSSLROOTCERT may point at the provider's trusted CA.
    cwd: root, env: { ...process.env, PGSSLMODE: "verify-full" }, timeout: 120_000,
    // EOF immediately rejects unexpected prompts. Never put secrets in argv.
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: 4 * 1024 * 1024,
    encoding: "utf8"
  });
  if (!capture) process.stdout.write(redact(result.stdout));
  process.stderr.write(redact(result.stderr));
  // Some CLI structured failures (for example a missing lint extension) exit 0.
  const structuredError = /"_tag"\s*:\s*"Error"/.test(result.stdout || "");
  if (result.error || result.status !== 0 || structuredError) {
    process.stderr.write(`Supabase phase '${phase}' failed or timed out; no automatic retry. Earlier phases may already have completed.\n`);
    process.exit(1);
  }
  return result.stdout?.trim();
}
const version = run(["--version"], true);
if (version !== "3.2.0") {
  process.stderr.write("Supabase CLI 3.2.0 is required; inspect new command help before changing this pin.\n");
  process.exit(1);
}
process.stdout.write(`Supabase CLI ${version}; approved project ${expectedRef}.\n`);
run(["link", "--help"]);
run(["db", "push", "--help"]);
if (mode === "preflight") process.exit(0);
run(["link", "--project-ref", expectedRef, "--yes"]);
run(["db", "push", "--remote", "--dry-run", "--skip-vault", "--yes"]);
if (mode === "apply") {
  run(["db", "push", "--remote", "--skip-vault", "--yes"]);
  run(["migration", "list", "--remote"]);
  run(["db", "lint", "--remote", "--schema", "dsuc", "--fail-on", "error"]);
  run(["db", "advisors", "--remote", "--type", "security", "--fail-on", "error"]);
}
