import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:net";
import { fileURLToPath, pathToFileURL } from "node:url";
import { databaseTarget, runTests } from "../scripts/test.mjs";

const runner = fileURLToPath(new URL("../scripts/test.mjs", import.meta.url));
const unsafe = [
  "postgresql://test:private-password@db.example.com/test",
  "postgres://test:private-password@localhost/test?host=db.example.com",
  "postgres://test:private-password@127.0.0.1/test?%68%6fst=db.example.com",
  "postgres://test:private-password@[::1]/test?host%61ddr=203.0.113.1",
  "postgres://localhost/test?HOST=203.0.113.1",
  "postgres://localhost/test?host=127.0.0.1",
  "postgres://localhost.example.com/test", "postgres://localhost@db.example.com/test",
  "https://localhost/test", "postgresql:///test", "postgres://127.0.0.2/test",
  "postgres://localhost/test\n", "postgres://localhost/test\\other", "",
];
function capture() {
  let value = "";
  return { write(text: string) { value += text; }, get value() { return value; } };
}
async function execute(env: NodeJS.ProcessEnv, args: string[], entry = runner) {
  const standalone = { ...env };
  // Exercise the command as a new top-level test run, not a nested test worker.
  delete standalone.NODE_TEST_CONTEXT;
  const child = spawn(process.execPath, [entry, ...args], { env: standalone, stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "", stderr = "";
  child.stdout.on("data", chunk => { stdout += chunk; });
  child.stderr.on("data", chunk => { stderr += chunk; });
  const [status, signal] = await once(child, "close");
  return { status, signal, stdout, stderr };
}

test("test target classifies only PostgreSQL loopback authorities and missing configuration", () => {
  assert.equal(databaseTarget(undefined), "missing");
  for (const url of ["postgres://localhost/test", "postgresql://test:p%40ss@127.0.0.1:5432/test", "postgres://[::1]/test?sslmode=disable"])
    assert.equal(databaseTarget(url), "loopback");
  for (const url of unsafe) assert.throws(() => databaseTarget(url), { message: "Unsafe API test database target" });
});

test("test target refusal precedes file discovery and child execution and redacts diagnostics", () => {
  for (const url of unsafe) {
    const stderr = capture(); let calls = 0;
    const status = runTests({ env: { DATABASE_URL: url }, directory: "/nonexistent-api-test-directory", stderr,
      launch() { calls++; throw Error("Must not launch"); } });
    assert.equal(status, 1); assert.equal(calls, 0);
    assert.match(stderr.value, /No tests were started/);
    for (const secret of ["private-password", "db.example.com", "203.0.113.1"]) assert.ok(!stderr.value.includes(secret));
  }
});

test("test runner forwards filters and enumerates test paths deterministically without a shell", () => {
  const directory = mkdtempSync(join(tmpdir(), "api test paths "));
  try {
    mkdirSync(join(directory, "src"));
    for (const name of ["z.test.ts", "a.test.ts", "ignored.ts"]) writeFileSync(join(directory, "src", name), "");
    let calls = 0;
    const status = runTests({ env: {}, args: ["--test-name-pattern=selected name"], directory, stderr: capture(),
      launch(command: string, args: string[], options: { shell: boolean; cwd: string }) {
        calls++; assert.equal(command, process.execPath);
        assert.deepEqual(args, ["--experimental-strip-types", "--test", "--test-name-pattern=selected name", join(directory, "src/a.test.ts"), join(directory, "src/z.test.ts")]);
        assert.equal(options.shell, false); assert.equal(options.cwd, directory);
        return { status: 7 };
      } });
    assert.equal(calls, 1); assert.equal(status, 7);
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test("unsafe test command never starts the child preload or makes its network connection", async t => {
  const directory = mkdtempSync(join(tmpdir(), "api-test-preimport-"));
  const marker = join(directory, "child-started"), preload = join(directory, "preload.mjs");
  let connections = 0;
  const server = createServer(socket => { connections++; socket.destroy(); });
  server.listen(0, "127.0.0.1"); await once(server, "listening");
  const address = server.address(); assert.ok(address && typeof address !== "string");
  writeFileSync(preload, `import fs from 'node:fs'; import net from 'node:net'; fs.writeFileSync(${JSON.stringify(marker)}, 'started'); const socket=net.connect(${address.port},'127.0.0.1',()=>process.exit(92)); socket.on('error',()=>process.exit(92)); setTimeout(()=>process.exit(92),1000);`);
  t.after(async () => { await new Promise<void>(resolve => server.close(() => resolve())); rmSync(directory, { recursive: true, force: true }); });
  for (const url of unsafe) {
    const result = await execute({ ...process.env, DATABASE_URL: url }, [`--import=${pathToFileURL(preload).href}`]);
    assert.equal(result.status, 1); assert.equal(result.signal, null); assert.equal(result.stdout, "");
    assert.match(result.stderr, /No tests were started/);
    for (const secret of ["private-password", "db.example.com"]) assert.ok(!result.stderr.includes(secret));
  }
  assert.equal(existsSync(marker), false); assert.equal(connections, 0);
});

test("standard runner executes filtered tests with safe or missing database configuration", async () => {
  const directory = mkdtempSync(join(tmpdir(), "api test subprocess "));
  try {
    mkdirSync(join(directory, "src"));
    const entry = join(directory, "run.mjs");
    writeFileSync(entry, `import {runTests} from ${JSON.stringify(pathToFileURL(runner).href)}; process.exitCode=runTests({directory:${JSON.stringify(directory)}});`);
    for (const target of [undefined, "postgres://127.0.0.1:1/unused"]) {
      const env = { ...process.env };
      if (target === undefined) delete env.DATABASE_URL; else env.DATABASE_URL = target;
      writeFileSync(join(directory, "src/fixture.test.ts"), `import {test} from 'node:test'; import assert from 'node:assert/strict'; test('selected fixture',()=>assert.equal(process.env.DATABASE_URL,${JSON.stringify(target)})); test('excluded fixture',()=>assert.fail('filter was lost'));`);
      const result = await execute(env, ["--test-name-pattern=^selected fixture$"], entry);
      assert.equal(result.status, 0, result.stderr + result.stdout);
      assert.match(result.stdout, /ok .*selected fixture/);
      if (target === undefined) assert.match(result.stderr, /not database acceptance/);
    }
  } finally { rmSync(directory, { recursive: true, force: true }); }
});
