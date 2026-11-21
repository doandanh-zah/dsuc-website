import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { connect } from "node:net";
import { createApp } from "./app.ts";
import type { Account } from "./accounts.ts";

async function fixture(t: TestContext) {
  const calls = { query: 0, verify: 0, accounts: 0, route: 0, listener: 0 };
  const app = createApp(
    {
      async query() {
        calls.query++;
        return [];
      },
    },
    {
      corsOrigins: new Set(["https://allowed.example.invalid"]),
      identity: {
        async verify() {
          calls.verify++;
          return {
            did: "did:privy:header-fixture",
            email: null,
            embeddedSolanaAddress: null,
            frozen: false,
          };
        },
      },
      accounts: {
        async find() {
          calls.accounts++;
          return {
            id: "fixture",
            role: "community",
            status: "active",
          } as Account;
        },
        async upsert() {
          throw new Error("Unexpected provisioning");
        },
      },
    },
    {
      routes: {
        async public(ctx) {
          calls.route++;
          ctx.send(200, {});
          return true;
        },
        async authenticated(ctx) {
          calls.route++;
          ctx.send(200, {});
          return true;
        },
      },
    },
  );
  // A 64KiB native parser ensures the application, not Node's 16KiB guard,
  // receives each oversized request in this regression.
  const tasks: Promise<void>[] = [];
  const server = createServer({ maxHeaderSize: 65536 }, (req, res) => {
    calls.listener++;
    tasks.push(app(req, res));
  });
  server.maxHeadersCount = 0;
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    server.closeAllConnections();
    server.close();
    await once(server, "close");
    await Promise.all(tasks);
  });
  const port = (server.address() as { port: number }).port;
  async function raw(
    path: string,
    headers: [string, string][],
    encoding: BufferEncoding = "utf8",
  ) {
    return new Promise<{ status: number; body: unknown; text: string }>(
      (resolve, reject) => {
        const socket = connect({ host: "127.0.0.1", port });
        let text = "";
        socket.setTimeout(3000, () =>
          socket.destroy(new Error("Fixture socket timed out")),
        );
        socket.on("connect", () =>
          socket.write(
            Buffer.from(
              `GET ${path} HTTP/1.1\r\n${headers.map(([name, value]) => `${name}: ${value}\r\n`).join("")}\r\n`,
              encoding,
            ),
          ),
        );
        socket.on("data", (chunk) => {
          text += chunk.toString("utf8");
        });
        socket.on("error", reject);
        socket.on("end", () => {
          try {
            const status = Number(/^HTTP\/1\.1 (\d+)/.exec(text)?.[1]);
            const body = JSON.parse(text.split("\r\n\r\n")[1]!);
            resolve({ status, body, text });
          } catch (error) {
            reject(error);
          }
        });
      },
    );
  }
  return { calls, raw };
}
const base: [string, string][] = [
  ["Host", "local"],
  ["Connection", "close"],
];
const canonicalBytes = (headers: [string, string][]) =>
  Buffer.byteLength(
    headers.map(([name, value]) => `${name}: ${value}\r\n`).join("") + "\r\n",
    "utf8",
  );
const padded = (bytes: number): [string, string][] => {
  const fixed: [string, string][] = [...base, ["X-Pad", ""]];
  return [...base, ["X-Pad", "x".repeat(bytes - canonicalBytes(fixed))]];
};

test("24KiB headers fail at the application boundary before health DB, origin, auth or routes", async (t) => {
  const f = await fixture(t);
  for (const path of ["/health", "/me"]) {
    const headers: [string, string][] = [
      ...base,
      ["Origin", "https://denied.example.invalid"],
      ["Authorization", "Bearer private-fixture-token"],
      ["X-Private", "private-marker-" + "x".repeat(24 * 1024)],
    ];
    const r = await f.raw(path, headers);
    assert.equal(r.status, 431);
    assert.deepEqual(r.body, {
      error: { code: "invalid_request", message: "Invalid request" },
    });
    assert.doesNotMatch(
      r.text,
      /private-marker|private-fixture-token|denied\.example|Vary: Origin/i,
    );
  }
  assert.deepEqual(f.calls, {
    query: 0,
    verify: 0,
    accounts: 0,
    route: 0,
    listener: 2,
  });
});
test("canonical header block accepts exactly 16384 bytes and rejects one byte over", async (t) => {
  const f = await fixture(t),
    exact = padded(16384),
    over = padded(16385);
  assert.equal(canonicalBytes(exact), 16384);
  assert.equal(canonicalBytes(over), 16385);
  assert.equal((await f.raw("/health", exact)).status, 200);
  assert.equal(f.calls.query, 1);
  assert.equal((await f.raw("/health", over)).status, 431);
  assert.equal(f.calls.query, 1);
  assert.equal(f.calls.listener, 2);
  assert.equal(f.calls.verify, 0);
});
test("aggregate bound applies across individually small header fields", async (t) => {
  const f = await fixture(t);
  const headers: [string, string][] = [
    ...base,
    ...Array.from(
      { length: 20 },
      (_, i) => [`X-Part-${i}`, "x".repeat(1000)] as [string, string],
    ),
  ];
  assert.ok(canonicalBytes(headers) > 16384);
  assert.ok(headers.length < 64);
  assert.equal((await f.raw("/health", headers)).status, 431);
  assert.deepEqual(f.calls, {
    query: 0,
    verify: 0,
    accounts: 0,
    route: 0,
    listener: 1,
  });
});
test("normal requests and existing duplicate/header-count checks keep their behavior", async (t) => {
  const f = await fixture(t);
  assert.equal((await f.raw("/health", base)).status, 200);
  assert.equal(
    (await f.raw("/me", [...base, ["Authorization", "Bearer fixture"]])).status,
    200,
  );
  assert.deepEqual(f.calls, {
    query: 1,
    verify: 1,
    accounts: 1,
    route: 1,
    listener: 2,
  });
  assert.equal(
    (
      await f.raw("/me", [
        ...base,
        ["Authorization", "Bearer first"],
        ["Authorization", "Bearer second"],
      ])
    ).status,
    400,
  );
  const many: [string, string][] = [
    ...base,
    ...Array.from(
      { length: 63 },
      (_, i) => [`X-Count-${i}`, "1"] as [string, string],
    ),
  ];
  assert.ok(canonicalBytes(many) < 16384);
  assert.equal(many.length, 65);
  assert.equal((await f.raw("/health", many)).status, 400);
  assert.deepEqual(f.calls, {
    query: 1,
    verify: 1,
    accounts: 1,
    route: 1,
    listener: 4,
  });
});

test("application-visible UTF-8 byte accounting is conservative for non-ASCII header values", async (t) => {
  const f = await fixture(t);
  // Node HTTP/1 exposes these wire Latin-1 bytes as U+00E9 characters. Their
  // canonical UTF-8 representation is two bytes each, not one JS code unit.
  const headers: [string, string][] = [...base, ["X-Pad", "é".repeat(8192)]];
  assert.ok(canonicalBytes(headers) > 16384);
  assert.equal((await f.raw("/health", headers, "latin1")).status, 431);
  assert.deepEqual(f.calls, {
    query: 0,
    verify: 0,
    accounts: 0,
    route: 0,
    listener: 1,
  });
});
