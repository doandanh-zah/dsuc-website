import { test } from "node:test";
import assert from "node:assert/strict";
import { handleAuthenticatedRoute, handlePublicRoute } from "./routes/index.ts";
import type { RouteContext } from "./routes/types.ts";

function context(): RouteContext {
  return {
    req: {} as RouteContext["req"], res: {} as RouteContext["res"],
    db: { query: async () => [] },
    url: new URL("http://localhost/public/stats"), path: "/public/stats",
    method: "GET", account: null,
    send: () => {}, fail: () => {}, empty: () => {}
  };
}
test("public routing leaves unimplemented modules as 404 fallbacks", async () => {
  assert.equal(await handlePublicRoute(context()), false);
});
test("authenticated registry never executes without server-verified account", async () => {
  await assert.rejects(() => handleAuthenticatedRoute(context()), /Authenticated context required/);
});
