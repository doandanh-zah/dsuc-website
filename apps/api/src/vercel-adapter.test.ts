import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import {
  createServer,
  request,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { once } from "node:events";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import {
  createApp,
  type AuthServices,
  type AwaitableRequestListener,
  type AppRoutingOptions,
} from "./app.ts";
import { createVercelHandler, createVercelPool } from "./vercel-handler.ts";
import { vercelPilotConfig } from "./vercel-config.ts";
import { makePool, type DatabasePoolSettings } from "./db.ts";
import { readAdminJson } from "./features/admin-users/common.ts";
import type { Account } from "./accounts.ts";

const env = () => ({
  DSUC_VERCEL_PILOT: "enabled",
  NODEJS_HELPERS: "0",
  DATABASE_URL: "postgresql://fixture@127.0.0.1/fixture",
  PRIVY_APP_ID: "fixture-app",
  PRIVY_APP_SECRET: "fixture-secret",
  CORS_ORIGINS: "https://fe.example.invalid",
});
const account = {
  id: "00000000-0000-0000-0000-000000000001",
  privy_did: "did:privy:fixture",
  role: "community",
  position: null,
  status: "active",
} as Account;
const services: AuthServices = {
  corsOrigins: new Set(["https://fe.example.invalid"]),
  identity: {
    async verify() {
      return {
        did: account.privy_did,
        email: null,
        embeddedSolanaAddress: null,
        frozen: false,
      };
    },
  },
  accounts: {
    async find() {
      return account;
    },
    async upsert() {
      return account;
    },
  },
};
const deferred = () => {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
};
async function open(t: TestContext, handler: AwaitableRequestListener) {
  const tasks: Promise<void>[] = [];
  const server = createServer((req, res) => {
    tasks.push(handler(req, res));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = (server.address() as { port: number }).port;
  t.after(async () => {
    server.closeAllConnections();
    server.close();
    await once(server, "close");
    await Promise.all(tasks);
  });
  return {
    tasks,
    async call(
      path: string,
      method = "GET",
      chunks: Buffer[] = [],
      headers: Record<string, string> = {},
    ) {
      return new Promise<{
        status: number;
        body: any;
        headers: Record<string, unknown>;
      }>((resolve, reject) => {
        const req = request(
          {
            host: "127.0.0.1",
            port,
            path,
            method,
            headers: { authorization: "Bearer fixture", ...headers },
          },
          (res) => {
            const parts: Buffer[] = [];
            res.on("data", (chunk) => parts.push(chunk));
            res.on("end", () => {
              const raw = Buffer.concat(parts).toString();
              resolve({
                status: res.statusCode!,
                body: raw ? JSON.parse(raw) : null,
                headers: res.headers,
              });
            });
          },
        );
        req.on("error", reject);
        req.setTimeout(3000, () =>
          req.destroy(new Error("Fixture request timed out")),
        );
        for (const chunk of chunks) req.write(chunk);
        req.end();
      });
    },
  };
}
function app(routing: AppRoutingOptions = {}) {
  return createApp(
    {
      async query() {
        return [];
      },
    },
    services,
    {
      routes: {
        async public(ctx) {
          ctx.send(200, { path: ctx.path });
          return true;
        },
        async authenticated(ctx) {
          ctx.send(200, { path: ctx.path });
          return true;
        },
      },
      ...routing,
    },
  );
}

test("pilot gates fail before initialization and never echo configuration", async (t) => {
  for (const overrides of [
    { DSUC_VERCEL_PILOT: undefined },
    { DSUC_VERCEL_PILOT: "true" },
    { NODEJS_HELPERS: undefined },
    { NODEJS_HELPERS: "1" },
    { PRIVY_APP_SECRET: undefined },
    { DATABASE_URL: "https://invalid.example.invalid" },
    { CORS_ORIGINS: "*" },
  ]) {
    let initialized = 0;
    const runtime = await open(
      t,
      createVercelHandler(
        () => {
          initialized++;
          return app();
        },
        { ...env(), ...overrides },
        () => {},
      ),
    );
    const r = await runtime.call("/health");
    assert.equal(r.status, 503);
    assert.equal(initialized, 0);
    assert.doesNotMatch(
      JSON.stringify(r.body),
      /fixture-secret|postgres|CORS|NODEJS/,
    );
  }
  assert.throws(() => vercelPilotConfig({ ...env(), CORS_ORIGINS: "" }));
});
test("one warm app is reused while mandatory gates are checked on every call", async (t) => {
  let initialized = 0,
    held = 0;
  const config = env();
  const runtime = await open(
    t,
    createVercelHandler(
      () => {
        initialized++;
        return app();
      },
      config,
      () => {
        held++;
      },
    ),
  );
  assert.equal((await runtime.call("/health")).status, 200);
  assert.equal((await runtime.call("/departments")).status, 200);
  assert.equal(initialized, 1);
  assert.equal(held, 2);
  config.NODEJS_HELPERS = "1";
  assert.equal((await runtime.call("/health")).status, 503);
  assert.equal(initialized, 1);
});
test("raw fixed/chunked bytes and original encoded paths/query reach domain readers unchanged", async (t) => {
  const seen: string[] = [];
  const rawApp = app({
    routes: {
      async public() {
        return false;
      },
      async authenticated(ctx) {
        seen.push(ctx.req.url!);
        ctx.send(200, await readAdminJson(ctx.req));
        return true;
      },
    },
  });
  const runtime = await open(
    t,
    createVercelHandler(
      () => rawApp,
      env(),
      () => {},
    ),
  );
  const bytes = Buffer.from(
    JSON.stringify({ label: "Tiếng Việt 😀", value: 1 }),
  );
  const path = "/me?key=a%2Fb&key=x%20y";
  const fixed = await runtime.call(path, "PATCH", [bytes], {
    "content-type": "application/json",
    "content-length": String(bytes.length),
    "x-original-path": "/admin/users",
    "x-matched-path": "/admin/users",
  });
  assert.equal(fixed.status, 200);
  assert.equal(fixed.body.label, "Tiếng Việt 😀");
  const chunked = await runtime.call(
    "/me?key=%25",
    "PATCH",
    [bytes.subarray(0, 13), bytes.subarray(13, 19), bytes.subarray(19)],
    { "content-type": "application/json", "transfer-encoding": "chunked" },
  );
  assert.equal(chunked.status, 200);
  assert.deepEqual(chunked.body, fixed.body);
  assert.deepEqual(seen, [path, "/me?key=%25"]);
  const bad = await runtime.call("/me", "PATCH", [Buffer.from("{broken")], {
    "content-type": "application/json",
  });
  // This fixture intentionally has no domain-specific error-to-DTO catch.
  assert.equal(bad.status, 500);
  const denied = await runtime.call("/%61dmin/users?x=1");
  assert.equal(denied.status, 403);
  assert.equal(seen.length, 3);
});
test("adapter retains origin/auth/oversize denials without entering business work", async (t) => {
  let business = 0;
  const rawApp = app({
    hardening: { ingress: { bodyBytes: 32 } },
    routes: {
      async public() {
        return false;
      },
      async authenticated(ctx) {
        business++;
        ctx.send(200, {});
        return true;
      },
    },
  });
  const runtime = await open(
    t,
    createVercelHandler(
      () => rawApp,
      env(),
      () => {},
    ),
  );
  assert.equal(
    (
      await runtime.call("/me", "GET", [], {
        origin: "https://bad.example.invalid",
      })
    ).status,
    403,
  );
  assert.equal(
    (await runtime.call("/me", "GET", [], { authorization: "" })).status,
    401,
  );
  assert.equal(
    (
      await runtime.call("/me", "PATCH", [Buffer.alloc(33, 120)], {
        "content-type": "application/json",
        "content-length": "33",
      })
    ).status,
    400,
  );
  assert.equal(business, 0);
  const preflight = await runtime.call("/me", "OPTIONS", [], {
    origin: "https://fe.example.invalid",
  });
  assert.equal(preflight.status, 204);
});
test("returned promise covers a delayed success and full work after an HTTP deadline", async (t) => {
  for (const timeout of [false, true]) {
    const started = deferred(),
      release = deferred();
    let completed = false,
      settled = false;
    const held: Promise<void>[] = [];
    const rawApp = app({
      hardening: { ingress: { operationTimeoutMs: timeout ? 30 : 1000 } },
      routes: {
        async public() {
          return false;
        },
        async authenticated(ctx) {
          started.resolve();
          await release.promise;
          completed = true;
          ctx.send(200, { done: true });
          return true;
        },
      },
    });
    const runtime = await open(
      t,
      createVercelHandler(
        () => rawApp,
        env(),
        (task) => held.push(task),
      ),
    );
    const response = runtime.call("/me");
    await started.promise;
    runtime.tasks[0]!.then(() => {
      settled = true;
    });
    try {
      if (timeout) {
        assert.equal((await response).status, 500);
        assert.equal(completed, false);
        assert.equal(settled, false);
      } else {
        assert.equal(settled, false);
      }
    } finally {
      release.resolve();
    }
    assert.equal((await response).status, timeout ? 500 : 200);
    await runtime.tasks[0];
    assert.equal(completed, true);
    assert.equal(settled, true);
    assert.equal(held.length, 1);
    await held[0];
  }
});
test("optional pool settings validate bounds without replacing TLS/private context or Render defaults", async () => {
  const unchanged = makePool("postgresql://fixture@127.0.0.1/fixture");
  const pilot = createVercelPool(
    "postgresql://fixture:unused@db.example.invalid/fixture?sslmode=disable&options=-c%20search_path%3Dpublic",
  );
  try {
    assert.equal(unchanged.options.max, 10);
    assert.equal(unchanged.options.idleTimeoutMillis, 30000);
    assert.equal(unchanged.options.connectionTimeoutMillis, 5000);
    assert.equal(pilot.options.max, 1);
    assert.equal(pilot.options.idleTimeoutMillis, 5000);
    assert.equal(pilot.options.connectionTimeoutMillis, 5000);
    assert.equal(
      pilot.options.options,
      "-c search_path=dsuc,pg_catalog,pg_temp",
    );
    assert.equal(
      (pilot.options.ssl as { rejectUnauthorized: boolean }).rejectUnauthorized,
      true,
    );
    assert.ok(pilot.listenerCount("release") >= 1);
    for (const settings of [
      { max: 0 },
      { max: 1.5 },
      { max: 101 },
      { idleTimeoutMillis: -1 },
      { idleTimeoutMillis: 300001 },
      { connectionTimeoutMillis: Infinity },
      { connectionTimeoutMillis: 60001 },
      { ssl: false },
      { options: "public" },
    ])
      assert.throws(
        () =>
          makePool(
            "postgresql://fixture@127.0.0.1/fixture",
            settings as DatabasePoolSettings,
          ),
        /Invalid database pool settings/,
      );
  } finally {
    await pilot.end();
    await unchanged.end();
  }
});
test("native entry runs the checked JavaScript build without a TypeScript loader or automatic opt-in", () => {
  const config = JSON.parse(
    readFileSync(new URL("../vercel.json", import.meta.url), "utf8"),
  );
  assert.deepEqual(config.functions, { "api/index.js": { maxDuration: 60 } });
  assert.deepEqual(config.rewrites, [
    { source: "/(.*)", destination: "/api/index" },
  ]);
  assert.equal(config.env?.DSUC_VERCEL_PILOT, undefined);
  assert.deepEqual(config.regions, ["sin1"]);
  const require = createRequire(import.meta.url);
  const scratchParent = new URL("../.vercel/", import.meta.url);
  mkdirSync(scratchParent, { recursive: true });
  const scratch = mkdtempSync(new URL("entry-test-", scratchParent));
  try {
    const checked = spawnSync(
      process.execPath,
      [
        require.resolve("typescript/bin/tsc"),
        "-p",
        fileURLToPath(new URL("../tsconfig.vercel.json", import.meta.url)),
        "--outDir", `${scratch}/dist/vercel`,
        "--noEmitOnError",
        "--pretty", "false",
      ],
      { encoding: "utf8", timeout: 30000 },
    );
    assert.equal(checked.status, 0, checked.stdout + checked.stderr);
    mkdirSync(`${scratch}/api`);
    copyFileSync(new URL("../api/index.js", import.meta.url), `${scratch}/api/index.js`);
    const executed = spawnSync(
      process.execPath,
      ["--no-experimental-strip-types", "--input-type=module", "-e", `
        import assert from 'node:assert/strict';
        import { createServer } from 'node:http';
        import { once } from 'node:events';
        import handler from './api/index.js';
        import { vercelHandler } from './dist/vercel/src/vercel-handler.js';
        assert.equal(handler, vercelHandler);
        const server = createServer(handler);
        server.listen(0, '127.0.0.1');
        await once(server, 'listening');
        try {
          const response = await fetch('http://127.0.0.1:' + server.address().port + '/health');
          assert.equal(response.status, 503);
          assert.equal((await response.json()).error.code, 'service_unavailable');
        } finally {
          server.closeAllConnections();
          await new Promise(resolve => server.close(resolve));
        }
      `],
      {
        cwd: scratch,
        env: { ...process.env, DSUC_VERCEL_PILOT: "", NODEJS_HELPERS: "", NODE_OPTIONS: "" },
        encoding: "utf8",
        timeout: 30000,
      },
    );
    assert.equal(executed.status, 0, executed.stdout + executed.stderr);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});
