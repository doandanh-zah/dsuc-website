import { test } from "node:test";
import assert from "node:assert/strict";
import { makePool } from "./db.ts";

test("remote API pools verify TLS and ignore URL overrides of TLS/search path", async () => {
  const pool = makePool("postgresql://api:example@db.example.invalid/postgres?sslmode=disable&ssl=false&uselibpqcompat=true&options=-c%20search_path%3Dpublic");
  try {
    assert.equal(pool.options.options, "-c search_path=dsuc,pg_catalog");
    assert.equal((pool.options.ssl as { rejectUnauthorized: boolean }).rejectUnauthorized, true);
    const url = new URL(pool.options.connectionString!);
    assert.equal(url.searchParams.has("sslmode"), false);
    assert.equal(url.searchParams.has("ssl"), false);
    assert.equal(url.searchParams.has("options"), false);
    assert.equal(url.searchParams.has("uselibpqcompat"), false);
  } finally { await pool.end(); }
});
