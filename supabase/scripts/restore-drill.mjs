import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { chmodSync, copyFileSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// Deliberately no DATABASE_URL fallback, URL query parameters, passwords, or
// environment-file loading. Local trust authentication requires a disposable
// server bound to loopback; this helper is not a hosted backup command.
function targetFromEnvironment() {
  const raw = process.env.RESTORE_DRILL_DATABASE_URL || "";
  const match = /^(?:postgresql|postgres):\/\/([a-z_][a-z0-9_]{0,62})@(127\.0\.0\.1|localhost|\[::1\]):([0-9]{1,5})\/postgres$/.exec(raw);
  if (!match || match[0] !== raw || Number(match[3]) < 1 || Number(match[3]) > 65535) {
    throw new Error("Target denied: use an explicit password-free loopback URI with username, port and /postgres; queries and host overrides are forbidden.");
  }
  if (process.env.RESTORE_DRILL_CONFIRM !== "disposable-local-cluster") {
    throw new Error("Target denied: RESTORE_DRILL_CONFIRM must acknowledge disposable-local-cluster.");
  }
  return { user: match[1], host: match[2] === "localhost" ? "127.0.0.1" : match[2].replace(/[\[\]]/g, ""), port: String(Number(match[3])) };
}

const quote = (value) => `'${value.replaceAll("'", "''")}'`;
const ident = (value) => `"${value.replaceAll('"', '""')}"`;
const root = fileURLToPath(new URL("../../", import.meta.url));
let target;
try {
  target = targetFromEnvironment();
} catch (error) {
  process.stderr.write(`${error.message}\n`);
  process.exit(1);
}

const started = Date.now();
const token = randomUUID().replaceAll("-", "");
const source = `dsuc_drill_src_${token}`;
const destination = `dsuc_drill_dst_${token}`;
const owned = new Map();
let privateDirectory;
let child;
let forceStop;
let signal;
let cleaning = false;
let phase = "preflight";
let summary;
const binaries = {
  psql: join(process.env.RESTORE_DRILL_PG_BIN || "", "psql"),
  dump: join(process.env.RESTORE_DRILL_PG_BIN || "", "pg_dump"),
  restore: join(process.env.RESTORE_DRILL_PG_BIN || "", "pg_restore"),
  cli: process.env.SUPABASE_CLI_PATH || "supabase"
};
// Inherited libpq service/password/host options, CLI access tokens and project
// configuration cannot redirect a child. No HOME, .pgpass or psqlrc is read.
const environment = {
  PATH: process.env.PATH || "/usr/bin:/bin",
  LANG: "C", LC_ALL: "C", TZ: "UTC",
  PGHOST: target.host, PGHOSTADDR: target.host, PGPORT: target.port,
  PGUSER: target.user, PGSSLMODE: "disable", PGCONNECT_TIMEOUT: "5",
  PGCLIENTENCODING: "UTF8", PGAPPNAME: `dsuc-restore-drill-${token}`,
  PGOPTIONS: "-c statement_timeout=15000 -c lock_timeout=5000",
  DO_NOT_TRACK: "1"
};

function stopChild() {
  if (!child?.pid) return;
  const pid = child.pid;
  try { process.kill(-pid, "SIGTERM"); } catch { /* Child may have exited. */ }
  forceStop ||= setTimeout(() => {
    try { process.kill(-pid, "SIGKILL"); } catch { /* Already exited. */ }
  }, 2_000);
}
for (const name of ["SIGINT", "SIGTERM"]) {
  process.on(name, () => {
    signal ||= name;
    if (!cleaning) stopChild();
  });
}

function run(executable, args, database = "postgres", input = "", timeout = 120_000) {
  if (signal && !cleaning) throw new Error("Interrupted");
  return new Promise((accept, reject) => {
    const processHandle = spawn(executable, args, {
      cwd: privateDirectory || root,
      env: { ...environment, PGDATABASE: database },
      detached: true, stdio: ["pipe", "pipe", "pipe"]
    });
    child = processHandle;
    let stdout = "";
    let stderr = "";
    let oversized = false;
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      stopChild();
    }, timeout);
    const killTimer = setTimeout(() => {
      try { process.kill(-processHandle.pid, "SIGKILL"); } catch { /* Already exited. */ }
    }, timeout + 2_000);
    processHandle.stdout.on("data", (bytes) => {
      if (stdout.length + bytes.length > 8 * 1024 * 1024) { oversized = true; stopChild(); }
      else stdout += bytes.toString("utf8");
    });
    processHandle.stderr.on("data", (bytes) => {
      if (stderr.length + bytes.length > 1024 * 1024) { oversized = true; stopChild(); }
      else stderr += bytes.toString("utf8");
    });
    processHandle.stdin.on("error", () => {});
    processHandle.stdin.end(input);
    processHandle.on("error", () => {});
    processHandle.on("close", (status) => {
      clearTimeout(timer);
      clearTimeout(killTimer);
      clearTimeout(forceStop);
      forceStop = undefined;
      if (child === processHandle) child = undefined;
      // Never expose child output: connection libraries and SQL errors may
      // include connection strings or fixture values. No automatic retry.
      if (status !== 0 || timedOut || oversized || (signal && !cleaning) || /"_tag"\s*:\s*"Error"/.test(stdout)) {
        reject(new Error("Tool failed, timed out or interrupted"));
      } else accept(stdout.trim());
    });
  });
}
function sql(database, query) {
  return run(binaries.psql, ["-X", "--no-password", "--quiet", "--tuples-only", "--no-align", "--set", "ON_ERROR_STOP=1"], database, query);
}
async function json(database, query) { return JSON.parse(await sql(database, query)); }
// Helper-authored check failures are safe to print; tool/SQL errors are not.
class CheckError extends Error {}
function check(condition, description) { if (!condition) throw new CheckError(description); }
// Names only the snapshot sections that differ (never values), e.g. catalog.functions.
function differingSections(left, right) {
  const paths = [];
  for (const top of new Set([...Object.keys(left), ...Object.keys(right)])) {
    const a = left[top], b = right[top];
    if (a && b && typeof a === "object" && typeof b === "object" && !Array.isArray(a) && !Array.isArray(b)) {
      for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
        if (JSON.stringify(a[key]) !== JSON.stringify(b[key])) paths.push(`${top}.${key}`);
      }
    } else if (JSON.stringify(a) !== JSON.stringify(b)) paths.push(top);
  }
  return paths.join(",") || "none";
}

async function create(database) {
  // Track intent before CREATE, so interruption between server commit and
  // child exit cannot strand an untracked database. Never overwrite a name.
  check(!await json("postgres", `SELECT EXISTS(SELECT FROM pg_database WHERE datname=${quote(database)})::text;`), "Database name collision");
  owned.set(database, false);
  await sql("postgres", `CREATE DATABASE ${ident(database)} TEMPLATE template0 ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C';`);
  await sql("postgres", `COMMENT ON DATABASE ${ident(database)} IS ${quote(`dsuc restore drill ${token}`)};`);
  owned.set(database, true);
}

async function snapshot(database) {
  const tables = await json(database, `SELECT json_agg(tablename ORDER BY tablename) FROM pg_tables WHERE schemaname='dsuc';`);
  const rows = {};
  for (const table of tables) {
    rows[table] = await json(database, `SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text),'[]') FROM dsuc.${ident(table)} t;`);
  }
  // ACLs are compared as effective privileges: an explicit owner-only ACL left
  // by REVOKE and a restored NULL (implicit default) grant exactly the same.
  const catalog = await json(database, `SELECT json_build_object(
    'tables', (SELECT json_agg(x ORDER BY x.name) FROM (SELECT c.relname name, c.relrowsecurity rls, c.relforcerowsecurity force_rls, coalesce(c.relacl, acldefault('r', c.relowner))::text acl FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='dsuc' AND c.relkind='r') x),
    'columns', (SELECT json_agg(x ORDER BY x.table_name,x.ordinal_position) FROM (SELECT table_name,column_name,ordinal_position,data_type,udt_name,is_nullable,column_default FROM information_schema.columns WHERE table_schema='dsuc') x),
    'column_grants', (SELECT json_agg(x ORDER BY x.table_name,x.column_name,x.grantee,x.privilege_type) FROM (SELECT table_name,column_name,grantee,privilege_type,is_grantable FROM information_schema.column_privileges WHERE table_schema='dsuc') x),
    'constraints', (SELECT json_agg(x ORDER BY x.table_name,x.name) FROM (SELECT c.relname table_name,k.conname name,k.convalidated valid,pg_get_constraintdef(k.oid) definition FROM pg_constraint k JOIN pg_class c ON c.oid=k.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='dsuc') x),
    'indexes', (SELECT json_agg(x ORDER BY x.indexname) FROM (SELECT c.relname tablename,i.relname indexname,k.indisvalid valid,k.indisready ready,pg_get_indexdef(i.oid) definition FROM pg_index k JOIN pg_class c ON c.oid=k.indrelid JOIN pg_class i ON i.oid=k.indexrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='dsuc') x),
    'policies', (SELECT json_agg(x ORDER BY x.tablename,x.policyname) FROM (SELECT tablename,policyname,permissive,roles,cmd,qual,with_check FROM pg_policies WHERE schemaname='dsuc') x),
    'triggers', (SELECT json_agg(x ORDER BY x.table_name,x.name) FROM (SELECT c.relname table_name,t.tgname name,t.tgenabled enabled,pg_get_triggerdef(t.oid) definition FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='dsuc' AND NOT t.tgisinternal) x),
    'functions', (SELECT json_agg(x ORDER BY x.name) FROM (SELECT p.proname name,coalesce(p.proacl, acldefault('f', p.proowner))::text acl,pg_get_functiondef(p.oid) definition FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='dsuc') x),
    'schema_acl', (SELECT coalesce(nspacl, acldefault('n', nspowner))::text FROM pg_namespace WHERE nspname='dsuc'),
    'default_acl', (SELECT json_agg(x ORDER BY x.role,x.type) FROM (SELECT d.defaclrole::regrole::text role,d.defaclobjtype type,d.defaclacl::text acl FROM pg_default_acl d JOIN pg_namespace n ON n.oid=d.defaclnamespace WHERE n.nspname='dsuc') x),
    'sequences', (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='dsuc' AND c.relkind='S')
  );`);
  const history = await json(database, `SELECT json_agg(version ORDER BY version) FROM supabase_migrations.schema_migrations;`);
  return { rows, catalog, history };
}

async function probe(database, actor) {
  // Expected SQLSTATE checks occur inside rollback-only transactions. A failed
  // check raises, rather than treating arbitrary SQL failure as a successful denial.
  const denied = (statement, state) => `DO $probe$ BEGIN BEGIN ${statement}; EXCEPTION WHEN SQLSTATE '${state}' THEN RETURN; END; RAISE EXCEPTION 'expected denial missing'; END $probe$;`;
  await sql(database, `BEGIN; SET LOCAL ROLE dsuc_api;
    ${denied("CREATE TABLE dsuc.restore_probe(id int)", "42501")}
    ${denied("UPDATE dsuc.audit_log SET action='changed'", "42501")}
    ${denied("DELETE FROM dsuc.audit_log", "42501")}
    ${denied("TRUNCATE dsuc.audit_log", "42501")}
    ${denied("DELETE FROM dsuc.badge_award_events", "42501")}
    ${denied(`INSERT INTO dsuc.users(privy_did,member_number) VALUES ('did:privy:duplicate-number',1)`, "23505")}
    ${denied(`INSERT INTO dsuc.users(privy_did) SELECT privy_did FROM dsuc.users WHERE id='${actor}'`, "23505")}
    ${denied("INSERT INTO dsuc.users(privy_did,member_number) VALUES ('did:privy:zero-number',0)", "23514")}
    ${denied("INSERT INTO dsuc.projects(user_id,title) VALUES ('00000000-0000-0000-0000-000000000000','missing owner')", "23503")}
    ${denied("INSERT INTO dsuc.audit_log(actor_source,actor_user_id,action,table_name,record_id) VALUES ('user',NULL,'invalid','users','invalid')", "23514")}
    ${denied(`INSERT INTO dsuc.audit_log(actor_source,actor_user_id,action,table_name,record_id) VALUES ('system','${actor}','invalid','users','invalid')`, "23514")}
    UPDATE dsuc.users SET bio='rollback-only runtime probe' WHERE id='${actor}';
    INSERT INTO dsuc.audit_log(actor_source,actor_user_id,action,table_name,record_id) VALUES ('user','${actor}','restore_probe','users','${actor}');
    ROLLBACK;`);
  for (const role of ["anon", "authenticated", "service_role"]) {
    await sql(database, `BEGIN; SET LOCAL ROLE ${ident(role)}; ${denied("SELECT * FROM dsuc.users", "42501")} ROLLBACK;`);
  }
  await sql(database, `BEGIN;
    ${denied("UPDATE dsuc.audit_log SET action='changed'", "P0001")}
    ${denied("TRUNCATE dsuc.audit_log", "P0001")}
    ROLLBACK;`);
}

async function main() {
  process.umask(0o077);
  privateDirectory = mkdtempSync(join(tmpdir(), "dsuc-restore-"));
  chmodSync(privateDirectory, 0o700);
  environment.PGPASSFILE = join(privateDirectory, "empty.pgpass");
  writeFileSync(environment.PGPASSFILE, "", { mode: 0o600, flag: "wx" });
  environment.XDG_CONFIG_HOME = join(privateDirectory, "config");
  mkdirSync(environment.XDG_CONFIG_HOME, { mode: 0o700 });
  const isolated = join(privateDirectory, "supabase");
  mkdirSync(join(isolated, "migrations"), { recursive: true, mode: 0o700 });
  copyFileSync(join(root, "supabase/config.toml"), join(isolated, "config.toml"));
  const migrationFiles = readdirSync(join(root, "supabase/migrations")).filter((name) => /^\d{14}_[a-z0-9_]+\.sql$/.test(name)).sort();
  check(migrationFiles.length > 0, "No canonical migrations");
  for (const name of migrationFiles) copyFileSync(join(root, "supabase/migrations", name), join(isolated, "migrations", name));
  const versions = {
    cli: await run(binaries.cli, ["--version"]),
    dump: await run(binaries.dump, ["--version"]),
    restore: await run(binaries.restore, ["--version"]),
    psql: await run(binaries.psql, ["--version"])
  };
  check(versions.cli === "3.2.0", "Supabase CLI 3.2.0 required");
  const server = await json("postgres", `SELECT json_build_object('version',current_setting('server_version_num')::int,'superuser',r.rolsuper,'loopback',inet_server_addr() IN ('127.0.0.1'::inet,'::1'::inet)) FROM pg_roles r WHERE rolname=current_user;`);
  check(server.superuser && server.loopback, "Dedicated local superuser and loopback server required");
  for (const value of [versions.dump, versions.restore, versions.psql]) {
    check(Number(value.match(/\b(\d+)\./)?.[1]) === Math.floor(server.version / 10000), "Client/server major version mismatch");
  }
  const roles = await json("postgres", `SELECT json_agg(json_build_object('name',rolname,'safe',NOT (rolcanlogin OR rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls OR rolinherit) AND NOT EXISTS(SELECT FROM pg_auth_members WHERE member=pg_roles.oid)) ORDER BY rolname) FROM pg_roles WHERE rolname IN ('dsuc_api','anon','authenticated','service_role');`);
  check(roles?.length === 4 && roles.some((role) => role.name === "dsuc_api" && role.safe), "Precreate prerequisite roles in the disposable cluster; helper never changes global roles");
  phase = "create-source";
  await create(source);
  phase = "canonical-migrations";
  const host = target.host === "::1" ? "[::1]" : target.host;
  await run(binaries.cli, ["db", "push", `--remote=postgresql://${target.user}@${host}:${target.port}/${source}`, "--skip-vault", "--yes", "--workdir", privateDirectory]);
  phase = "restricted-fixture";
  const actor = randomUUID();
  const project = randomUUID();
  await sql(source, `BEGIN; SET LOCAL ROLE dsuc_api;
    INSERT INTO dsuc.departments(key,name) VALUES ('restore-drill','Synthetic restore drill');
    INSERT INTO dsuc.users(id,privy_did,handle,display_name,role,department,member_number) VALUES ('${actor}','did:privy:restore-${token}','restore_member','Before restore drill','member','restore-drill',1);
    INSERT INTO dsuc.projects(id,user_id,title) VALUES ('${project}','${actor}','Synthetic restore project');
    WITH before_row AS MATERIALIZED (SELECT to_jsonb(u) snapshot FROM dsuc.users u WHERE id='${actor}'), changed AS (UPDATE dsuc.users SET display_name='After restore drill',updated_at=clock_timestamp() WHERE id='${actor}' RETURNING *)
    INSERT INTO dsuc.audit_log(actor_source,actor_user_id,action,table_name,record_id,before,after,created_at)
      SELECT 'user','${actor}','restore_drill_update','users','${actor}',before_row.snapshot,to_jsonb(changed),clock_timestamp() FROM before_row,changed;
    INSERT INTO dsuc.audit_log(actor_source,actor_user_id,action,table_name,record_id,after) VALUES ('system',NULL,'restore_drill_fixture','projects','${project}','{"synthetic":true}');
    COMMIT;`);
  const before = await snapshot(source);
  check(before.history.join(",") === migrationFiles.map((name) => name.slice(0, 14)).join(","), "Canonical history mismatch");
  check(Object.keys(before.rows).length > 0 && before.catalog.tables.every((table) => table.rls), "Expected private RLS tables");
  check(before.rows.users.length === 1 && before.rows.users[0].member_number === 1 && before.rows.audit_log.length === 2, "Fixture row mismatch");
  check(before.rows.audit_log.some((row) => row.actor_source === "user" && row.actor_user_id === actor && row.before.display_name === "Before restore drill" && row.after.display_name === "After restore drill") && before.rows.audit_log.some((row) => row.actor_source === "system" && row.actor_user_id === null), "Audit actor or before/after mismatch");
  await probe(source, actor);
  check(JSON.stringify(before) === JSON.stringify(await snapshot(source)), "Source probes changed data");
  // Sequence state and ownership are not compared; fail loudly if a future
  // migration adds one so the comparison is extended deliberately.
  check(before.catalog.sequences === 0, "Sequences exist; extend the drill comparison first");
  phase = "dump";
  const archive = join(privateDirectory, "database.dump");
  writeFileSync(archive, "", { mode: 0o600, flag: "wx" });
  await run(binaries.dump, ["--no-password", "--format=custom", "--schema=dsuc", "--schema=supabase_migrations", "--file", archive], source);
  const archiveStat = lstatSync(archive);
  check(archiveStat.isFile() && (archiveStat.mode & 0o777) === 0o600 && archiveStat.size > 0 && (lstatSync(privateDirectory).mode & 0o777) === 0o700, "Artifact privacy check failed");
  phase = "restore";
  await create(destination);
  await run(binaries.restore, ["--no-password", "--exit-on-error", "--single-transaction", "--no-owner", "--dbname", destination, archive], destination);
  phase = "verify";
  const restored = await snapshot(destination);
  check(JSON.stringify(before) === JSON.stringify(restored), `Restored data or metadata mismatch in ${differingSections(before, restored)}`);
  await probe(destination, actor);
  check(JSON.stringify(before) === JSON.stringify(await snapshot(destination)), "Destination probes changed data");
  summary = { status: "PASS", versions, migrations: before.history, tables: Object.keys(before.rows).length, auditEvents: before.rows.audit_log.length, sourceAndDestinationCompared: true, effectivePrivilegeAndConstraintProbes: true, privateArchive: "0600", privateDirectory: "0700", elapsedMs: Date.now() - started };
}

async function cleanup() {
  cleaning = true;
  let failed = false;
  for (const [database, created] of [...owned].reverse()) {
    try {
      check(database === source || database === destination, "Unowned cleanup target");
      const current = await json("postgres", `SELECT coalesce((SELECT json_build_object('owner',pg_get_userbyid(datdba),'marker',shobj_description(oid,'pg_database')) FROM pg_database WHERE datname=${quote(database)}),'null'::json);`);
      if (!current) continue;
      // An interrupted CREATE may not have written its comment. The random
      // name was checked absent before creation, and must still have our owner.
      check(current.owner === target.user && (current.marker === `dsuc restore drill ${token}` || (!created && current.marker === null)), "Cleanup ownership mismatch");
      await sql("postgres", `DROP DATABASE ${ident(database)};`);
      check(!await json("postgres", `SELECT EXISTS(SELECT FROM pg_database WHERE datname=${quote(database)})::text;`), "Database cleanup failed");
    } catch { failed = true; }
  }
  if (privateDirectory) {
    try {
      const info = lstatSync(privateDirectory);
      check(info.isDirectory() && !info.isSymbolicLink() && info.uid === process.getuid(), "Artifact cleanup ownership mismatch");
      rmSync(privateDirectory, { recursive: true });
    } catch { failed = true; }
  }
  if (failed) process.stderr.write(`${JSON.stringify({ cleanup: "incomplete", ownedDatabases: [...owned.keys()], privateDirectory })}\nNo forced drop or automatic retry was attempted; inspect only these local resources.\n`);
  return !failed;
}

let failed = false;
try { await main(); } catch (error) {
  failed = true;
  const reason = error instanceof CheckError ? ` (${error.message})` : "";
  process.stderr.write(`Restore drill failed in ${phase}${reason}; child output suppressed. No automatic retry.\n`);
}
const cleaned = await cleanup();
if (signal) {
  process.stderr.write(`Restore drill interrupted (${signal}); cleanup ${cleaned ? "complete" : "incomplete"}.\n`);
  process.exitCode = signal === "SIGINT" ? 130 : 143;
} else if (failed || !cleaned) process.exitCode = 1;
else process.stdout.write(`${JSON.stringify({ ...summary, cleanup: "complete" })}\n`);
