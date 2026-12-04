import { isAdmin } from "../accounts.ts";
import { isAdminPath, isPublicGet } from "../security.ts";
import { handlePublicContent } from "./public-content.ts";
import { handleProfile } from "./profile.ts";
import { handleMembers } from "./members.ts";
import { handleAcademy } from "./academy.ts";
import { handleAdminUsers } from "./admin-users.ts";
import { handleBadges } from "./badges.ts";
import { handleAdminCourses } from "./admin-courses.ts";
import { handlePlayground } from "./playground.ts";
import { handleSocial } from "./social.ts";
import { handleSubtitles } from "./subtitles.ts";
import { handleAdminEmails } from "./admin-emails.ts";
import { handleMeet, handleMeetPublic } from "./meet.ts";
import { defaultAgentAccess } from "../features/agent-access/index.ts";
import type { RouteContext, RouteHandler, RouteRegistry } from "./types.ts";

export interface RouteModules {
  publicContent: RouteHandler;
  profile: RouteHandler;
  members: RouteHandler;
  academy: RouteHandler;
  adminUsers: RouteHandler;
  badges: RouteHandler;
  adminCourses: RouteHandler;
  playground: RouteHandler;
  social: RouteHandler;
  subtitles: RouteHandler;
  adminEmails: RouteHandler;
  meet: RouteHandler;
  meetPublic: RouteHandler;
  agentConnections: RouteHandler;
}

const defaultModules: RouteModules = {
  publicContent: handlePublicContent, profile: handleProfile, members: handleMembers,
  academy: handleAcademy, adminUsers: handleAdminUsers, badges: handleBadges,
  adminCourses: handleAdminCourses, playground: handlePlayground, social: handleSocial,
  subtitles: handleSubtitles, adminEmails: handleAdminEmails,
  meet: handleMeet, meetPublic: handleMeetPublic,
  agentConnections: (context) => defaultAgentAccess().connections(context)
};

async function dispatch(handlers: readonly RouteHandler[], context: RouteContext): Promise<boolean> {
  for (const handler of handlers) {
    if (await handler(context)) return true;
  }
  return false;
}

/** Imports stay stable while each domain implements its separately owned module. */
export function createRouteRegistry(overrides: Partial<RouteModules> = {}): RouteRegistry {
  const modules = { ...defaultModules, ...overrides };
  return {
    async public(context) {
      // Health is handled by core. Public handlers never receive another path/method.
      if (context.path === "/health" || !isPublicGet(context.path, context.method)) return false;
      return dispatch([modules.publicContent, modules.academy, modules.meetPublic], context);
    },
    async authenticated(context) {
      if (!context.account) throw new Error("Authenticated context required");
      if (isAdminPath(context.path) && !isAdmin(context.account)) {
        throw new Error("Admin context required");
      }
      return dispatch([
        modules.profile, modules.members, modules.subtitles, modules.academy, modules.adminUsers,
        modules.badges, modules.adminCourses, modules.playground, modules.social,
        modules.adminEmails, modules.meet, modules.agentConnections
      ], context);
    }
  };
}

export const routeRegistry = createRouteRegistry();
