import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const apiDirectory = fileURLToPath(new URL("../", import.meta.url));
const refusal = "API tests require a PostgreSQL loopback DATABASE_URL without host/hostaddr query overrides. No tests were started.\n";

/** Validate before discovering, importing or spawning any database test. */
export function databaseTarget(raw) {
  if (raw === undefined) return "missing";
  try {
    // Avoid parser differences around stripped controls or backslashes.
    if (typeof raw !== "string" || /[\u0000-\u0020\u007f\\]/u.test(raw)) throw Error();
    const url = new URL(raw);
    if (!["postgres:", "postgresql:"].includes(url.protocol) ||
        !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || url.hash)
      throw Error();
    // URLSearchParams decodes encoded names before comparing them. The pg URL
    // parser can otherwise replace the authority's host with a query value.
    for (const key of url.searchParams.keys())
      if (["host", "hostaddr"].includes(key.toLowerCase())) throw Error();
    return "loopback";
  } catch {
    throw new Error("Unsafe API test database target");
  }
}

export function runTests({ env = process.env, args = process.argv.slice(2), directory = apiDirectory, launch = spawnSync, stderr = process.stderr } = {}) {
  let target;
  try { target = databaseTarget(env.DATABASE_URL); }
  catch { stderr.write(refusal); return 1; }
  if (target === "missing")
    stderr.write("DATABASE_URL missing: database tests may skip; this run is not database acceptance.\n");
  const files = readdirSync(resolve(directory, "src"))
    .filter(name => name.endsWith(".test.ts"))
    .sort()
    .map(name => resolve(directory, "src", name));
  if (!files.length) { stderr.write("No API test files found.\n"); return 1; }
  const result = launch(process.execPath, ["--experimental-strip-types", "--test", ...args, ...files], {
    cwd: directory, env, stdio: "inherit", shell: false,
  });
  if (result.error || result.signal) { stderr.write("API test process did not exit cleanly.\n"); return 1; }
  return result.status ?? 1;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url)
  process.exitCode = runTests();
