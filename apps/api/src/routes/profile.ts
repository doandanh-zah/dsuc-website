import type { RouteHandler } from "./types.ts";
import { toMe } from "../accounts.ts";
import { AdminInputError } from "../features/admin-users/common.ts";
import { resolveSolanaNft } from "../features/admin-users/nft.ts";
import { createProject, deleteProject, listProjects, patchProfile, updateProject } from "../features/profile/store.ts";
import { ProfileInputError, readProfileJson, validateMePatch, validateProjectPatch } from "../features/profile/validation.ts";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const handleProfile: RouteHandler = async ctx => {
  const projectMatch = /^\/me\/projects\/([^/]+)$/.exec(ctx.path);
  const ownMe = ctx.path === "/me" && ["GET", "PATCH"].includes(ctx.method);
  const resolveNft = ctx.path === "/me/nft/resolve" && ctx.method === "POST";
  const ownProjects = ctx.path === "/me/projects" && ["GET", "POST"].includes(ctx.method);
  if (!ownMe && !resolveNft && !ownProjects && !(projectMatch && ["PATCH", "DELETE"].includes(ctx.method))) return false;
  if (!ctx.account) { ctx.fail(401,"unauthorized","Authentication required"); return true; }
  if (ctx.account.status === "locked") { ctx.fail(403,"account_locked","Account locked"); return true; }
  try {
    if (ownMe) {
      if (ctx.method === "GET") ctx.send(200,toMe(ctx.account));
      else ctx.send(200,toMe(await patchProfile(ctx.db,ctx.account.id,validateMePatch(await readProfileJson(ctx.req)))));
    } else if (resolveNft) {
      ctx.send(200,await resolveSolanaNft(await readProfileJson(ctx.req)));
    } else if (ownProjects) {
      if (ctx.method === "GET") ctx.send(200,await listProjects(ctx.db,ctx.account.id));
      else ctx.send(201,await createProject(ctx.db,ctx.account.id,validateProjectPatch(await readProfileJson(ctx.req),true)));
    } else {
      const projectId = decodeURIComponent(projectMatch![1]!);
      if (!uuid.test(projectId)) { ctx.fail(404,"not_found","Resource not found"); return true; }
      if (ctx.method === "DELETE") {
        if (await deleteProject(ctx.db,ctx.account.id,projectId)) ctx.empty(204);
        else ctx.fail(404,"not_found","Resource not found");
      } else {
        const project = await updateProject(ctx.db,ctx.account.id,projectId,validateProjectPatch(await readProfileJson(ctx.req)));
        if (project) ctx.send(200,project);
        else ctx.fail(404,"not_found","Resource not found");
      }
    }
  } catch (cause) {
    if (!(cause instanceof ProfileInputError) && !(cause instanceof AdminInputError)) throw cause;
    if (cause.status === 400) { ctx.res.setHeader("Connection","close"); ctx.req.resume(); }
    ctx.fail(cause.status,cause.code,cause.message,cause.field);
  }
  return true;
};
