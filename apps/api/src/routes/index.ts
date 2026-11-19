import type { RouteContext, RouteHandler } from "./types.ts";
import { handlePublicContent } from "./public-content.ts";
import { handleProfile } from "./profile.ts";
import { handleMembers } from "./members.ts";
import { handleAcademy } from "./academy.ts";
import { handleAdminUsers } from "./admin-users.ts";
import { handleBadges } from "./badges.ts";
import { handleAdminCourses } from "./admin-courses.ts";
import { handlePlayground } from "./playground.ts";

// The application authenticates and authorizes BEFORE invoking these handlers.
// Do not turn protected module paths into public routes.
const publicHandlers: readonly RouteHandler[] = [
  handlePublicContent, handleAcademy
];
const authenticatedHandlers: readonly RouteHandler[] = [
  handleProfile, handleMembers, handleAcademy, handleAdminUsers,
  handleBadges, handleAdminCourses, handlePlayground
];
async function dispatch(handlers: readonly RouteHandler[], context: RouteContext): Promise<boolean> {
  for (const handler of handlers) {
    if (await handler(context)) return true;
  }
  return false;
}
export async function handlePublicRoute(context: RouteContext): Promise<boolean> {
  return dispatch(publicHandlers, context);
}
export async function handleAuthenticatedRoute(context: RouteContext): Promise<boolean> {
  if (!context.account) throw new Error("Authenticated context required");
  return dispatch(authenticatedHandlers, context);
}
