import type { RouteHandler } from "./types.ts";
import { AcademyError } from "../features/academy/model.ts";
import { readPlaygroundJson } from "../features/playground/body.ts";
import { configuredGrader, type Grader } from "../features/playground/grader.ts";
import { getExercise, submitExercise } from "../features/playground/store.ts";

export function createPlaygroundHandler(grader: Grader = configuredGrader()): RouteHandler {
  return async ctx => {
    const match = /^\/exercises\/([^/]+)(\/submissions)?$/.exec(ctx.path);
    if (!match || (match[2] ? ctx.method !== "POST" : ctx.method !== "GET")) return false;
    try {
      if (!ctx.account) throw new AcademyError(401, "unauthorized", "Authentication required");
      const id = decodeURIComponent(match[1]!);
      if (match[2]) ctx.send(201, await submitExercise(ctx.db, ctx.account, id, await readPlaygroundJson(ctx.req), grader));
      else ctx.send(200, await getExercise(ctx.db, ctx.account, id));
    } catch (e) {
      if (!(e instanceof AcademyError)) throw e;
      if (e.retryAfter !== undefined) ctx.res.setHeader("Retry-After", String(e.retryAfter));
      if (e.status === 400) { ctx.res.setHeader("Connection", "close"); ctx.req.resume(); }
      ctx.fail(e.status, e.code, e.message, e.field);
    }
    return true;
  };
}
export const handlePlayground = createPlaygroundHandler();
