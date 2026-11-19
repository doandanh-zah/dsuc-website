import { test } from "node:test";
import assert from "node:assert/strict";
import { makePool } from "./db.ts";
import pg from "pg";

test("remote API pools verify TLS and ignore URL overrides of TLS/search path", async () => {
  const pool = makePool("postgresql://api:example@db.example.invalid/postgres?sslmode=disable&ssl=false&uselibpqcompat=true&options=-c%20search_path%3Dpublic");
  try {
    assert.equal(pool.options.options, "-c search_path=dsuc,pg_catalog,pg_temp");
    assert.equal((pool.options.ssl as { rejectUnauthorized: boolean }).rejectUnauthorized, true);
    const url = new URL(pool.options.connectionString!);
    assert.equal(url.searchParams.has("sslmode"), false);
    assert.equal(url.searchParams.has("ssl"), false);
    assert.equal(url.searchParams.has("options"), false);
    assert.equal(url.searchParams.has("uselibpqcompat"), false);
    const client = new pg.Client(pool.options);
    const effective = (client as unknown as { connectionParameters: {host: string; ssl: {rejectUnauthorized: boolean}; options: string} }).connectionParameters;
    assert.equal(effective.host, "db.example.invalid");
    assert.equal(effective.ssl.rejectUnauthorized, true);
    assert.equal(effective.options, "-c search_path=dsuc,pg_catalog,pg_temp");
  } finally { await pool.end(); }
});

test("a loopback URL cannot override the effective host to bypass remote TLS", () => {
  for (const key of ["host", "hostaddr"]) {
    assert.throws(() => makePool(`postgresql://api@localhost/test?${key}=remote.invalid`), /host overrides are not allowed/);
  }
});
