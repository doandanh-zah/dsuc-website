import type { RouteHandler } from "./types.ts";
import { AcademyError } from "../features/academy/model.ts";
import { readAcademyJson } from "../features/academy/body.ts";
import {
  certificates,
  completeLesson,
  getAttempt,
  getCourse,
  getLesson,
  getTest,
  gradeAnswer,
  learning,
  listCourses,
  listTracks,
  patchAttempt,
  startAttempt,
  submitAttempt,
  verifyCertificate,
} from "../features/academy/store.ts";
export const handleAcademy: RouteHandler = async (ctx) => {
  const certificate = /^\/certificates\/([^/]+)$/.exec(ctx.path);
  const course = /^\/courses\/([^/]+)$/.exec(ctx.path);
  const lesson = /^\/lessons\/([^/]+)(?:\/(answers|complete))?$/.exec(ctx.path);
  const attempt = /^\/tests\/attempts\/([^/]+)(?:\/(submit))?$/.exec(ctx.path);
  const test = /^\/tests\/([^/]+)(?:\/(attempts))?$/.exec(ctx.path);
  const get = ctx.method === "GET",
    post = ctx.method === "POST",
    patch = ctx.method === "PATCH";
  const matched =
    (get &&
      (["/tracks", "/courses", "/me/learning", "/me/certificates"].includes(
        ctx.path,
      ) ||
        certificate ||
        course ||
        (lesson && !lesson[2]) ||
        (attempt && !attempt[2]) ||
        (test && !test[2]))) ||
    (post &&
      ((lesson && lesson[2]) ||
        attempt?.[2] === "submit" ||
        test?.[2] === "attempts")) ||
    (patch && attempt && !attempt[2]);
  if (!matched) return false;
  try {
    const decode = (s: string) => decodeURIComponent(s);
    if (certificate && get)
      ctx.send(200, await verifyCertificate(ctx.db, decode(certificate[1]!)));
    else {
      const user = ctx.account;
      if (!user)
        throw new AcademyError(401, "unauthorized", "Authentication required");
      if (ctx.path === "/tracks") ctx.send(200, await listTracks(ctx.db, user));
      else if (ctx.path === "/courses")
        ctx.send(200, await listCourses(ctx.db, user, ctx.url.searchParams));
      else if (ctx.path === "/me/learning")
        ctx.send(200, await learning(ctx.db, user));
      else if (ctx.path === "/me/certificates")
        ctx.send(200, await certificates(ctx.db, user));
      else if (course)
        ctx.send(200, await getCourse(ctx.db, user, decode(course[1]!)));
      else if (lesson) {
        const id = decode(lesson[1]!);
        if (get) ctx.send(200, await getLesson(ctx.db, user, id));
        else if (lesson[2] === "answers")
          ctx.send(
            200,
            await gradeAnswer(ctx.db, user, id, await readAcademyJson(ctx.req)),
          );
        else ctx.send(200, await completeLesson(ctx.db, user, id));
      } else if (attempt) {
        const id = decode(attempt[1]!);
        if (get) ctx.send(200, await getAttempt(ctx.db, user, id));
        else if (patch)
          ctx.send(
            200,
            await patchAttempt(
              ctx.db,
              user,
              id,
              await readAcademyJson(ctx.req),
            ),
          );
        else ctx.send(200, await submitAttempt(ctx.db, user, id));
      } else if (test)
        ctx.send(
          200,
          post
            ? await startAttempt(ctx.db, user, decode(test[1]!))
            : await getTest(ctx.db, user, decode(test[1]!)),
        );
    }
  } catch (error) {
    if (!(error instanceof AcademyError)) throw error;
    if (error.status === 400) {
      ctx.res.setHeader("Connection", "close");
      ctx.req.resume();
    }
    if (error.retryAfter !== undefined)
      ctx.res.setHeader("Retry-After", String(error.retryAfter));
    ctx.fail(error.status, error.code, error.message, error.field);
  }
  return true;
};
