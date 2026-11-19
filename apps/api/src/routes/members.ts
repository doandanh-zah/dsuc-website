import type { RouteHandler } from "./types.ts";
import { getMember, listFeaturedMembers, listMembers, MemberQueryError } from "../features/members/directory.ts";

export const handleMembers: RouteHandler = async context => {
  if (context.method !== "GET" || !/^\/members(?:\/[^/]+)?$/.test(context.path)) return false;
  if (!context.account) throw new Error("Authenticated account required");
  try {
    if (context.path === "/members") {
      context.send(200, await listMembers(context.db, context.url.searchParams));
    } else if (context.path === "/members/featured") {
      context.send(200, await listFeaturedMembers(context.db));
    } else {
      const member = await getMember(context.db, decodeURIComponent(context.path.slice("/members/".length)));
      if (!member) context.fail(404, "not_found", "Member not found");
      else context.send(200, member);
    }
  } catch (error) {
    if (!(error instanceof MemberQueryError)) throw error;
    context.fail(400, "invalid_query", error.message, error.field);
  }
  return true;
};
