import type { IncomingMessage } from "node:http";
import type { RouteHandler } from "./types.ts";
import { readAdminJson, uuidPattern } from "../features/admin-users/common.ts";
import { canAccessSocial } from "../features/social/permissions.ts";
import {
  isAgentId,
  isChannelKey,
  parseAgentPatch,
  parseBatchApprove,
  parseChannelConnect,
  parseDraftCaption,
  parseEmergencyPause,
  parsePlanCreate,
  parsePlanPatch,
  parsePostInput,
  parseReschedule,
  parseResumeAll,
  parseReviewNote,
  parseSubmissionCreate,
  parseSuggestSchedule,
  SocialInputError,
} from "../features/social/validation.ts";
import { draftSocialCaption, suggestSocialSchedule } from "../features/social/llm.ts";
import { completeChannelOAuth, startChannelOAuth } from "../features/social/oauth.ts";
import { parsePublisherRunInput, runScheduledSocialPublish } from "../features/social/publisher.ts";
import { loadSocialWorkspace } from "../features/social/workspace.ts";
import {
  batchApproveSocialItems,
  connectOrRenewSocialChannel,
  createSocialPlan,
  createSocialPost,
  createSocialSubmission,
  disconnectSocialChannel,
  emergencyPauseSocialAgents,
  rescheduleSocialPost,
  resumeAllSocialAgents,
  reviewSocialPlan,
  reviewSocialPost,
  submitSocialPlan,
  unscheduleSocialPost,
  updateSocialAgent,
  updateSocialPlan,
  updateSocialPost,
} from "../features/social/mutations.ts";

async function readOptionalJson(req: IncomingMessage): Promise<unknown> {
  const len = req.headers["content-length"];
  const ct = req.headers["content-type"];
  if (!ct && (!len || len === "0")) return undefined;
  return readAdminJson(req);
}

function decodeSegment(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    throw new SocialInputError(400, "invalid_request", "Invalid path segment");
  }
}

function requireUuidSegment(raw: string, label: string): string {
  const value = decodeSegment(raw);
  if (!uuidPattern.test(value)) {
    throw new SocialInputError(404, "not_found", `${label} not found`);
  }
  return value;
}

export const handleSocial: RouteHandler = async (context) => {
  if (!/^\/social(?:\/|$)/.test(context.path)) return false;
  if (!context.account) throw new Error("Authenticated context required");
  if (!canAccessSocial(context.account)) {
    context.fail(403, "forbidden", "Chỉ thành viên ban Media, Core lead hoặc Ban chủ nhiệm mới được truy cập DSUC Social.");
    return true;
  }

  const { method, path, account, db, req } = context;

  try {
    // GET /social/workspace
    if (method === "GET" && path === "/social/workspace") {
      context.send(200, await loadSocialWorkspace(db));
      return true;
    }

    // POST /social/plans
    if (method === "POST" && path === "/social/plans") {
      const input = parsePlanCreate(await readAdminJson(req));
      context.send(201, await createSocialPlan(db, account, input));
      return true;
    }

    // PATCH /social/plans/:id
    const planMatch = path.match(/^\/social\/plans\/([^/]+)$/);
    if (method === "PATCH" && planMatch?.[1]) {
      const id = requireUuidSegment(planMatch[1], "Plan");
      const patch = parsePlanPatch(await readAdminJson(req));
      context.send(200, await updateSocialPlan(db, account, id, patch));
      return true;
    }

    // POST /social/plans/:id/(submit|approve|request-changes)
    const planActionMatch = path.match(/^\/social\/plans\/([^/]+)\/(submit|approve|request-changes)$/);
    if (method === "POST" && planActionMatch?.[1] && planActionMatch[2]) {
      const id = requireUuidSegment(planActionMatch[1], "Plan");
      const action = planActionMatch[2];
      if (action === "submit") {
        context.send(200, await submitSocialPlan(db, account, id));
        return true;
      }
      const decision = action === "approve" ? "approve" : "changes_requested";
      const note = parseReviewNote(await readOptionalJson(req), decision === "changes_requested");
      context.send(200, await reviewSocialPlan(db, account, id, decision, note));
      return true;
    }

    // POST /social/posts
    if (method === "POST" && path === "/social/posts") {
      const input = parsePostInput(await readAdminJson(req));
      context.send(201, await createSocialPost(db, account, input));
      return true;
    }

    // PATCH /social/posts/:id
    const postMatch = path.match(/^\/social\/posts\/([^/]+)$/);
    if (method === "PATCH" && postMatch?.[1]) {
      const id = requireUuidSegment(postMatch[1], "Post");
      const input = parsePostInput(await readAdminJson(req));
      context.send(200, await updateSocialPost(db, account, id, input));
      return true;
    }

    // POST /social/posts/:id/(unschedule|reschedule|approve|request-changes)
    const postActionMatch = path.match(/^\/social\/posts\/([^/]+)\/(unschedule|reschedule|approve|request-changes)$/);
    if (method === "POST" && postActionMatch?.[1] && postActionMatch[2]) {
      const id = requireUuidSegment(postActionMatch[1], "Post");
      const action = postActionMatch[2];
      if (action === "unschedule") {
        context.send(200, await unscheduleSocialPost(db, account, id));
        return true;
      }
      if (action === "reschedule") {
        const { scheduled_date, scheduled_time } = parseReschedule(await readAdminJson(req));
        context.send(200, await rescheduleSocialPost(db, account, id, scheduled_date, scheduled_time));
        return true;
      }
      const decision = action === "approve" ? "approve" : "changes_requested";
      const note = parseReviewNote(await readOptionalJson(req), decision === "changes_requested");
      context.send(200, await reviewSocialPost(db, account, id, decision, note));
      return true;
    }

    // POST /social/approvals/batch-approve
    if (method === "POST" && path === "/social/approvals/batch-approve") {
      const items = parseBatchApprove(await readAdminJson(req));
      context.send(200, await batchApproveSocialItems(db, account, items));
      return true;
    }

    // POST /social/submissions
    if (method === "POST" && path === "/social/submissions") {
      const input = parseSubmissionCreate(await readAdminJson(req));
      context.send(201, await createSocialSubmission(db, account, input));
      return true;
    }

    // POST /social/agents/emergency-pause
    if (method === "POST" && path === "/social/agents/emergency-pause") {
      const reason = parseEmergencyPause(await readAdminJson(req));
      context.send(200, await emergencyPauseSocialAgents(db, account, reason));
      return true;
    }

    // POST /social/agents/resume-all
    if (method === "POST" && path === "/social/agents/resume-all") {
      const catchUp = parseResumeAll(await readOptionalJson(req));
      context.send(200, await resumeAllSocialAgents(db, account, catchUp));
      return true;
    }

    // POST /social/agents/draft-caption
    if (method === "POST" && path === "/social/agents/draft-caption") {
      const input = parseDraftCaption(await readAdminJson(req));
      context.send(200, await draftSocialCaption(db, account, input));
      return true;
    }

    // POST /social/agents/suggest-schedule
    if (method === "POST" && path === "/social/agents/suggest-schedule") {
      const input = parseSuggestSchedule(await readAdminJson(req));
      context.send(200, await suggestSocialSchedule(db, account, input));
      return true;
    }

    // PATCH /social/agents/:id
    const agentMatch = path.match(/^\/social\/agents\/([^/]+)$/);
    if (method === "PATCH" && agentMatch?.[1]) {
      const agentId = decodeSegment(agentMatch[1]);
      if (!isAgentId(agentId)) {
        context.fail(404, "not_found", "Agent not found");
        return true;
      }
      const patch = parseAgentPatch(await readAdminJson(req));
      context.send(200, await updateSocialAgent(db, account, agentId, patch));
      return true;
    }

    // POST /social/publisher/run
    if (method === "POST" && path === "/social/publisher/run") {
      const input = parsePublisherRunInput(await readOptionalJson(req));
      context.send(
        200,
        await runScheduledSocialPublish(db, {
          actor: account,
          forceOutsideWindow: input.force_outside_window,
          limit: input.limit,
        }),
      );
      return true;
    }

    // POST /social/channels/:key/oauth/(start|callback)
    const channelOAuthMatch = path.match(/^\/social\/channels\/([^/]+)\/oauth\/(start|callback)$/);
    if (method === "POST" && channelOAuthMatch?.[1] && channelOAuthMatch[2]) {
      const key = decodeSegment(channelOAuthMatch[1]);
      if (!isChannelKey(key)) {
        context.fail(404, "not_found", "Channel not found");
        return true;
      }
      if (channelOAuthMatch[2] === "start") {
        context.send(200, await startChannelOAuth(account, key, await readOptionalJson(req)));
        return true;
      }
      context.send(200, await completeChannelOAuth(db, account, key, await readAdminJson(req)));
      return true;
    }

    // POST /social/channels/:key/(connect|disconnect)
    const channelMatch = path.match(/^\/social\/channels\/([^/]+)\/(connect|disconnect)$/);
    if (method === "POST" && channelMatch?.[1] && channelMatch[2]) {
      const key = decodeSegment(channelMatch[1]);
      if (!isChannelKey(key)) {
        context.fail(404, "not_found", "Channel not found");
        return true;
      }
      const action = channelMatch[2];
      if (action === "connect") {
        const accountName = parseChannelConnect(await readOptionalJson(req));
        context.send(200, await connectOrRenewSocialChannel(db, account, key, accountName));
        return true;
      }
      context.send(200, await disconnectSocialChannel(db, account, key));
      return true;
    }

    return false;
  } catch (error) {
    if (error instanceof SocialInputError) {
      context.fail(error.status, error.code, error.message, error.field);
      return true;
    }
    throw error;
  }
};
