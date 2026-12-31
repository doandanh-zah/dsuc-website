import { withAdminTransaction } from "../admin-users/audit.ts";
import { AdminInputError, opaque, uuidPattern } from "../admin-users/common.ts";
import { listContent, mutateContent } from "../admin-users/content.ts";
import {
  createDepartment,
  createUser,
  decideRoleRequest,
  deleteDepartment,
  listDepartments,
  patchDepartment,
  patchUser,
  setLocked,
} from "../admin-users/membership.ts";
import { listAudit, listRoleRequests, listUsers } from "../admin-users/queries.ts";
import { resolveSolanaNft } from "../admin-users/nft.ts";
import { adminSchema, listTable, mutateTable } from "../admin-users/tables.ts";
import {
  awardBadge,
  deleteBadge,
  history as listBadgeHistory,
  holders as listBadgeHolders,
  listBadges,
  readBadge,
  revokeAward,
  saveBadge,
} from "../admin-badges/service.ts";
import { deleteCourse, mutateTrack, reorderTracks } from "../admin-courses/store.ts";
import {
  cancelEmailBroadcast,
  getEmailBroadcastDetail,
  getEmailHealth,
  listEmailBroadcasts,
  previewEmailAudience,
  renderEmailPreview,
  retryEmailBroadcast,
  sendManualEmailBroadcast,
} from "../admin-emails/service.ts";
import { approveExercise, listExerciseApprovals, revokeExerciseApproval } from "../playground/approvals.ts";
import { ADMIN_SCOPE } from "./config.ts";
import type { JsonSchema } from "./schema.ts";
import { listConnections, revokeConnectionByAdmin } from "./store.ts";
import type { ToolDef } from "./tools.ts";

const uuid = (description: string): JsonSchema => ({
  type: "string",
  pattern: "^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$",
  description,
});
const obj = (
  properties: Record<string, JsonSchema>,
  required: string[],
  additionalProperties = false,
): JsonSchema & { type: "object" } => ({ type: "object", properties, required, additionalProperties });

const idOf = (args: Record<string, unknown>, key: string) => {
  const v = args[key];
  if (typeof v !== "string" || !uuidPattern.test(v)) throw new AdminInputError(422, "invalid_field", "Invalid id", key);
  return v.toLowerCase();
};
const keyOf = (args: Record<string, unknown>, key: string) => opaque(args[key], key, false)!;
const without = (args: Record<string, unknown>, ...keys: string[]) =>
  Object.fromEntries(Object.entries(args).filter(([k]) => !keys.includes(k)));

const ADMIN_TABLES = [
  "site_stats",
  "partners",
  "badges",
  "user_badges",
  "tracks",
  "courses",
  "chapters",
  "lessons",
  "questions",
  "tests",
  "exercises",
];

function buildParams(entries: Array<[string, string | number | boolean | undefined]>): URLSearchParams {
  const params = new URLSearchParams();
  for (const [k, v] of entries) {
    if (v !== undefined) params.set(k, String(v));
  }
  return params;
}

const badgeConditionSchema: JsonSchema = {
  type: "object",
  description:
    "Auto-badge rule: {type:'course_completed', course}, {type:'final_test_score', course, min_percent:1..100}, {type:'lessons_completed', count:1..10000}, {type:'member_days', days:1..3650}, or {type:'has_role', role:'member'|'mentor'}.",
  properties: {
    type: { type: "string", enum: ["course_completed", "final_test_score", "lessons_completed", "member_days", "has_role"] },
    course: { type: "string", maxLength: 200 },
    min_percent: { type: "integer", minimum: 1, maximum: 100 },
    count: { type: "integer", minimum: 1, maximum: 10000 },
    days: { type: "integer", minimum: 1, maximum: 3650 },
    role: { type: "string", enum: ["member", "mentor"] },
  },
  required: ["type"],
  additionalProperties: false,
};

const badgeProps: Record<string, JsonSchema> = {
  name: { type: "string", minLength: 1, maxLength: 40 },
  description: { type: ["string", "null"], maxLength: 160 },
  icon_url: { type: ["string", "null"], maxLength: 2048, description: "http(s) image URL (PNG/JPG/WebP, no SVG) or null." },
  icon: { type: "string", enum: ["award", "sparkle", "users", "code", "star"] },
  tone: { type: "string", enum: ["blue", "purple", "gold", "teal", "graphite"] },
  mode: { type: "string", enum: ["auto", "manual"] },
  conditions: { type: "array", maxItems: 5, items: badgeConditionSchema, description: "Required (1-5) for auto mode; must be empty [] for manual mode." },
  award_existing: { type: "boolean", description: "Auto mode only: immediately award existing eligible active users on save." },
  default_note: { type: ["string", "null"], maxLength: 160 },
  public: { type: "boolean" },
  notify: { type: "boolean" },
  hidden: { type: "boolean" },
};

const roleEnum: JsonSchema = { type: "string", enum: ["community", "member", "mentor"] };
const positionEnum: JsonSchema = { type: ["string", "null"], enum: ["president", "vice_president", "corelead", "media_lead", null] };

export const adminTools: ToolDef[] = [
  // ---------- Academy admin (delete, reorder, exercise approvals) ----------
  {
    name: "delete_track",
    scope: ADMIN_SCOPE,
    readOnly: false,
    destructive: true,
    inputSchema: obj({ track_key: { type: "string", minLength: 1, maxLength: 1000, description: "Track key to delete." } }, ["track_key"]),
    description: "Delete an empty Academy track. Fails with track_not_empty (409) if any course still uses it.",
    run: async (ctx, a) => {
      await mutateTrack(ctx.db, ctx.actor, "delete", keyOf(a, "track_key"), null);
      return { deleted: true };
    },
  },
  {
    name: "reorder_tracks",
    scope: ADMIN_SCOPE,
    readOnly: false,
    inputSchema: obj({ keys: { type: "array", minItems: 1, maxItems: 200, items: { type: "string", minLength: 1, maxLength: 1000 }, description: "Complete ordered list of all existing track keys." } }, ["keys"]),
    description: "Atomically set the display order of all Academy tracks. Must include every existing track key exactly once.",
    run: (ctx, a) => reorderTracks(ctx.db, ctx.actor, { keys: a.keys }),
  },
  {
    name: "delete_course",
    scope: ADMIN_SCOPE,
    readOnly: false,
    destructive: true,
    inputSchema: obj({ course_id: uuid("Course id to delete.") }, ["course_id"]),
    description: "Delete a course and its draft structure. Fails with record_in_use if learners have records blocking deletion.",
    run: async (ctx, a) => {
      await deleteCourse(ctx.db, ctx.actor, idOf(a, "course_id"));
      return { deleted: true };
    },
  },
  {
    name: "list_exercise_approvals",
    scope: ADMIN_SCOPE,
    readOnly: true,
    inputSchema: obj({}, []),
    description: "List the Admin code exercise approval queue (every exercise with status, program_id, test_digest, official_tests, public files, creator metadata) and approval history, plus `can_approve`.",
    run: (ctx) => listExerciseApprovals(ctx.db, ctx.actor),
  },
  {
    name: "approve_exercise",
    scope: ADMIN_SCOPE,
    readOnly: false,
    destructive: true,
    inputSchema: obj({
      exercise_id: uuid("Exercise id (from list_exercise_approvals or get_exercise)."),
      test_digest: { type: "string", pattern: "^[0-9a-f]{64}$", description: "SHA-256 test_digest you reviewed; mismatch returns 409 stale_exercise." },
    }, ["exercise_id", "test_digest"]),
    description: "Approve a code exercise's exact program_id + official_tests pair so the course can be published. Requires the granting admin to hold position president or vice_president.",
    run: (ctx, a) => approveExercise(ctx.db, ctx.actor, { exercise_id: idOf(a, "exercise_id"), test_digest: a.test_digest }),
  },
  {
    name: "revoke_exercise_approval",
    scope: ADMIN_SCOPE,
    readOnly: false,
    destructive: true,
    inputSchema: obj({ approval_id: uuid("Approval id (from list_exercise_approvals).") }, ["approval_id"]),
    description: "Revoke a code exercise approval (preserves history; published courses relying on it stop serving that exercise). Requires president or vice_president.",
    run: (ctx, a) => revokeExerciseApproval(ctx.db, ctx.actor, idOf(a, "approval_id")),
  },

  // ---------- Users & pre-provisioned members ----------
  {
    name: "list_users",
    scope: ADMIN_SCOPE,
    readOnly: true,
    inputSchema: obj({
      q: { type: "string", maxLength: 200, description: "Search by display_name, email, or handle." },
      role: roleEnum,
      admin: { type: "boolean", description: "Filter by admin status (member with president/vice_president/corelead/media_lead or department lead)." },
      status: { type: "string", enum: ["active", "locked"] },
      department: { type: "string", maxLength: 1000, description: "Exact department key." },
      sort: { type: "string", enum: ["created_desc", "last_seen_desc"], description: "Sort order (default created_desc)." },
      cursor: { type: "string", maxLength: 8192 },
      limit: { type: "integer", minimum: 1, maximum: 100 },
    }, []),
    description: "List users (including pre-provisioned accounts with privy_did = null) with optional search, filters, and cursor pagination.",
    run: (ctx, a) => listUsers(ctx.db, buildParams([
      ["q", a.q as string | undefined],
      ["role", a.role as string | undefined],
      ["admin", a.admin as boolean | undefined],
      ["status", a.status as string | undefined],
      ["department", a.department as string | undefined],
      ["sort", a.sort as string | undefined],
      ["cursor", a.cursor as string | undefined],
      ["limit", a.limit as number | undefined],
    ])),
  },
  {
    name: "create_user",
    scope: ADMIN_SCOPE,
    readOnly: false,
    inputSchema: obj({
      email: { type: "string", minLength: 3, maxLength: 254, description: "Member email address. When they first sign in via Privy with this email, their account links automatically and keeps role/position/department/badges." },
      display_name: { type: ["string", "null"], maxLength: 60 },
      handle: { type: ["string", "null"], pattern: "^[a-z0-9_]{3,20}$", description: "Optional unique handle (3-20 lowercase letters, digits, underscore)." },
      role: { ...roleEnum, description: "Defaults to 'member'." },
      position: positionEnum,
      department: { type: ["string", "null"], maxLength: 1000, description: "Existing department key (see list_departments)." },
      member_number: { type: ["integer", "null"], minimum: 1, description: "Optional positive member number; auto-assigned for member/mentor if omitted." },
      title: { type: ["string", "null"], maxLength: 80 },
      bio: { type: ["string", "null"], maxLength: 160 },
      note: { type: ["string", "null"], maxLength: 300, description: "Optional audit note." },
    }, ["email"]),
    description: "Pre-provision a club member/mentor/community account by email before their first Privy login. Auto-links on first Privy sign-in with that email; enforces department, position, uniqueness, media_lead sync, audit, and auto-badge rules.",
    run: (ctx, a) => createUser(ctx.db, ctx.actor, a),
  },
  {
    name: "update_user",
    scope: ADMIN_SCOPE,
    readOnly: false,
    destructive: true,
    inputSchema: obj({
      user_id: uuid("Target user id."),
      handle: { type: "string", pattern: "^[a-z0-9_]{3,20}$", description: "Unique profile handle; cannot be cleared." },
      role: roleEnum,
      position: positionEnum,
      department: { type: ["string", "null"], maxLength: 1000 },
      member_number: { type: ["integer", "null"], minimum: 1 },
      featured: { type: "boolean", description: "Add or remove the user from the curated homepage featured list. Adding requires an active member/mentor with a valid handle and member number." },
      avatar_url: { type: ["string", "null"], maxLength: 2048, description: "Optional https avatar image URL (non-SVG) or null to clear." },
      nft_avatar_url: { type: ["string", "null"], maxLength: 2048, description: "Optional https NFT avatar image URL (non-SVG) or null to clear (also clears nft_mint unless provided)." },
      nft_mint: { type: ["string", "null"], pattern: "^[1-9A-HJ-NP-Za-km-z]{32,44}$", description: "Optional Solana NFT mint address (base58) or null to clear." },
      note: { type: ["string", "null"], maxLength: 300, description: "Optional audit note." },
    }, ["user_id"]),
    description: "Update a user's role, position, department, member_number, avatar_url, nft_avatar_url, nft_mint, or curated homepage featured state. Enforces self_change (cannot change own role/position), last_admin protection, featured eligibility, position_requires_member, media_lead sync, audit, and auto-badge reconciliation.",
    run: (ctx, a) => patchUser(ctx.db, ctx.actor, idOf(a, "user_id"), without(a, "user_id")),
  },
  {
    name: "resolve_nft",
    scope: ADMIN_SCOPE,
    readOnly: true,
    destructive: false,
    inputSchema: obj({
      input: {
        type: "string",
        minLength: 1,
        maxLength: 2048,
        description: "Solana NFT mint address (base58) or Solscan (/token/<mint>), Tensor (/item/<mint>), Magic Eden (/item-details/<mint>), or Solana Explorer (/address/<mint>) URL.",
      },
    }, ["input"]),
    description: "Resolve Solana NFT metadata and a safe HTTPS avatar image URL onchain (DAS getAsset with Metaplex Token Metadata PDA fallback) before calling update_user.",
    run: async (_ctx, a) => resolveSolanaNft(a),
  },
  {
    name: "lock_user",
    scope: ADMIN_SCOPE,
    readOnly: false,
    destructive: true,
    inputSchema: obj({
      user_id: uuid("Target user id."),
      reason: { type: "string", minLength: 1, maxLength: 500, description: "Required lock reason stored in audit log." },
    }, ["user_id", "reason"]),
    description: "Lock a user account so it cannot access protected endpoints (403 account_locked). Refuses self_lock and locking the last active signed-in admin.",
    run: (ctx, a) => setLocked(ctx.db, ctx.actor, idOf(a, "user_id"), true, { reason: a.reason }),
  },
  {
    name: "unlock_user",
    scope: ADMIN_SCOPE,
    readOnly: false,
    inputSchema: obj({
      user_id: uuid("Target user id."),
      note: { type: ["string", "null"], maxLength: 300, description: "Optional unlock note stored in audit log." },
    }, ["user_id"]),
    description: "Unlock a previously locked user account and reconcile automatic badges.",
    run: (ctx, a) => setLocked(ctx.db, ctx.actor, idOf(a, "user_id"), false, { note: a.note ?? null }),
  },

  // ---------- Role requests ----------
  {
    name: "list_role_requests",
    scope: ADMIN_SCOPE,
    readOnly: true,
    inputSchema: obj({
      status: { type: "string", enum: ["pending", "approved", "rejected"] },
      cursor: { type: "string", maxLength: 8192 },
    }, []),
    description: "List membership/mentor role requests with global status counts and cursor pagination.",
    run: (ctx, a) => listRoleRequests(ctx.db, buildParams([
      ["status", a.status as string | undefined],
      ["cursor", a.cursor as string | undefined],
    ])),
  },
  {
    name: "approve_role_request",
    scope: ADMIN_SCOPE,
    readOnly: false,
    destructive: true,
    inputSchema: obj({
      request_id: uuid("Role request id."),
      role: { type: "string", enum: ["member", "mentor"] },
      department: { type: ["string", "null"], maxLength: 1000, description: "Department key or null." },
      position: positionEnum,
      note: { type: ["string", "null"], maxLength: 300 },
    }, ["request_id", "role"]),
    description: "Approve a pending role request and apply the user's new role, department, and position atomically. Refuses self_review (403) and already_decided (409).",
    run: (ctx, a) => decideRoleRequest(ctx.db, ctx.actor, idOf(a, "request_id"), true, {
      role: a.role,
      department: a.department ?? null,
      position: a.position ?? null,
      note: a.note ?? null,
    }),
  },
  {
    name: "reject_role_request",
    scope: ADMIN_SCOPE,
    readOnly: false,
    destructive: true,
    inputSchema: obj({
      request_id: uuid("Role request id."),
      note: { type: ["string", "null"], maxLength: 300 },
    }, ["request_id"]),
    description: "Reject a pending role request with an optional audit note. Refuses self_review (403) and already_decided (409).",
    run: (ctx, a) => decideRoleRequest(ctx.db, ctx.actor, idOf(a, "request_id"), false, { note: a.note ?? null }),
  },

  // ---------- Departments ----------
  {
    name: "list_departments",
    scope: ADMIN_SCOPE,
    readOnly: true,
    inputSchema: obj({}, []),
    description: "List all club departments with lead user and active member_count.",
    run: (ctx) => listDepartments(ctx.db),
  },
  {
    name: "create_department",
    scope: ADMIN_SCOPE,
    readOnly: false,
    inputSchema: obj({ name: { type: "string", minLength: 1, maxLength: 40, description: "Unique department name (1-40 chars)." } }, ["name"]),
    description: "Create a new club department and return it with its server-generated key.",
    run: (ctx, a) => createDepartment(ctx.db, ctx.actor, { name: a.name }),
  },
  {
    name: "update_department",
    scope: ADMIN_SCOPE,
    readOnly: false,
    inputSchema: obj({
      department_key: { type: "string", minLength: 1, maxLength: 1000, description: "Department key (from list_departments)." },
      name: { type: "string", minLength: 1, maxLength: 40 },
      lead_user_id: { type: ["string", "null"], pattern: "^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$", description: "Active member of this department to set as lead, or null to clear. Syncs media_lead for Media." },
    }, ["department_key"]),
    description: "Rename a department and/or assign/clear its department lead. Media lead stays synced bidirectionally with position = media_lead.",
    run: (ctx, a) => patchDepartment(ctx.db, ctx.actor, keyOf(a, "department_key"), without(a, "department_key")),
  },
  {
    name: "delete_department",
    scope: ADMIN_SCOPE,
    readOnly: false,
    destructive: true,
    inputSchema: obj({ department_key: { type: "string", minLength: 1, maxLength: 1000 } }, ["department_key"]),
    description: "Delete an empty department. Fails with department_not_empty (409) if any user still belongs to it.",
    run: async (ctx, a) => {
      await deleteDepartment(ctx.db, ctx.actor, keyOf(a, "department_key"));
      return { deleted: true };
    },
  },

  // ---------- Badges & awards ----------
  {
    name: "list_badges",
    scope: ADMIN_SCOPE,
    readOnly: true,
    inputSchema: obj({}, []),
    description: "List all badges (including hidden) with holders_count, last_awarded_at, and eligible_count for auto badges.",
    run: (ctx) => listBadges(ctx.db),
  },
  {
    name: "get_badge",
    scope: ADMIN_SCOPE,
    readOnly: true,
    inputSchema: obj({ badge_id: uuid("Badge id.") }, ["badge_id"]),
    description: "Get one badge by id with holders_count and eligible_count.",
    run: (ctx, a) => readBadge(ctx.db, idOf(a, "badge_id")),
  },
  {
    name: "create_badge",
    scope: ADMIN_SCOPE,
    readOnly: false,
    inputSchema: obj(badgeProps, ["name", "icon", "tone", "mode"]),
    description: "Create a manual or automatic badge. Auto mode requires 1-5 conditions; manual mode requires empty conditions and award_existing = false. Omitted optional flags default to description=null, icon_url=null, conditions=[], award_existing=false, default_note=null, public=true, notify=false, hidden=false.",
    run: (ctx, a) => saveBadge(ctx.db, ctx.actor, null, {
      description: null,
      icon_url: null,
      conditions: [],
      award_existing: false,
      default_note: null,
      public: true,
      notify: false,
      hidden: false,
      ...a,
    }),
  },
  {
    name: "update_badge",
    scope: ADMIN_SCOPE,
    readOnly: false,
    inputSchema: obj({ badge_id: uuid("Badge id."), ...badgeProps }, ["badge_id"]),
    description: "Update fields of an existing badge. Omitted fields keep their current values.",
    run: (ctx, a) => saveBadge(ctx.db, ctx.actor, idOf(a, "badge_id"), without(a, "badge_id")),
  },
  {
    name: "delete_badge",
    scope: ADMIN_SCOPE,
    readOnly: false,
    destructive: true,
    inputSchema: obj({ badge_id: uuid("Badge id.") }, ["badge_id"]),
    description: "Delete a badge that has never been awarded. Fails with badge_has_holders (409) when award history exists (hide it with update_badge instead).",
    run: async (ctx, a) => {
      await deleteBadge(ctx.db, ctx.actor, idOf(a, "badge_id"));
      return { deleted: true };
    },
  },
  {
    name: "list_badge_holders",
    scope: ADMIN_SCOPE,
    readOnly: true,
    inputSchema: obj({ badge_id: uuid("Badge id.") }, ["badge_id"]),
    description: "List active (unrevoked) holders of a badge with their award_id and awarded_at.",
    run: (ctx, a) => listBadgeHolders(ctx.db, idOf(a, "badge_id")),
  },
  {
    name: "award_badge",
    scope: ADMIN_SCOPE,
    readOnly: false,
    destructive: true,
    inputSchema: obj({
      badge_id: uuid("Badge id."),
      user_ids: { type: "array", minItems: 1, maxItems: 50, items: uuid("Recipient user id."), description: "1 to 50 recipient user ids." },
      note: { type: "string", minLength: 1, maxLength: 300, description: "Required award note stored in history and audit log." },
    }, ["badge_id", "user_ids", "note"]),
    description: "Manually award a visible badge to 1-50 active users (already-holding users are skipped). Refuses hidden badges (409 badge_hidden) and locked recipients (409 recipient_locked).",
    run: (ctx, a) => awardBadge(ctx.db, ctx.actor, idOf(a, "badge_id"), { user_ids: a.user_ids, note: a.note }),
  },
  {
    name: "list_badge_awards",
    scope: ADMIN_SCOPE,
    readOnly: true,
    inputSchema: obj({
      cursor: { type: "string", maxLength: 8192 },
      type: { type: "string", enum: ["award", "auto", "revoke"] },
      badge_id: uuid("Filter by badge id."),
      since: { type: "string", maxLength: 64, description: "ISO 8601 timestamp lower bound (inclusive)." },
    }, []),
    description: "List immutable badge award/auto/revoke history events, newest first.",
    run: (ctx, a) => listBadgeHistory(ctx.db, buildParams([
      ["cursor", a.cursor as string | undefined],
      ["type", a.type as string | undefined],
      ["badge", a.badge_id as string | undefined],
      ["since", a.since as string | undefined],
    ])),
  },
  {
    name: "revoke_badge_award",
    scope: ADMIN_SCOPE,
    readOnly: false,
    destructive: true,
    inputSchema: obj({
      award_id: uuid("Active user_badges award_id (from list_badge_holders)."),
      reason: { type: "string", minLength: 1, maxLength: 300, description: "Required revocation reason." },
    }, ["award_id", "reason"]),
    description: "Revoke an active badge award (preserves history and appends a revoke event + audit row).",
    run: (ctx, a) => revokeAward(ctx.db, ctx.actor, idOf(a, "award_id"), { reason: a.reason }),
  },

  // ---------- Landing content: site_stats & partners ----------
  {
    name: "list_site_stats",
    scope: ADMIN_SCOPE,
    readOnly: true,
    inputSchema: obj({}, []),
    description: "List all landing page statistics (including hidden rows), sorted by sort_order.",
    run: (ctx) => listContent(ctx.db, "site_stats"),
  },
  {
    name: "create_site_stat",
    scope: ADMIN_SCOPE,
    readOnly: false,
    inputSchema: obj({
      value: { type: "string", minLength: 1, maxLength: 12, description: "Short statistic value (1-12 chars), e.g. '150+'." },
      label_vi: { type: "string", minLength: 1, maxLength: 500 },
      label_en: { type: "string", maxLength: 500 },
      sort_order: { type: "integer", minimum: 1 },
      visible: { type: "boolean", description: "At most 6 site_stats may be visible at once (409 max_visible_stats)." },
    }, ["value", "label_vi", "sort_order", "visible"]),
    description: "Create a landing page statistic row. Enforces at most 6 visible stats transactionally.",
    run: (ctx, a) => mutateContent(ctx.db, ctx.actor, "site_stats", "create", null, {
      label_en: "",
      ...a,
    }),
  },
  {
    name: "update_site_stat",
    scope: ADMIN_SCOPE,
    readOnly: false,
    inputSchema: obj({
      stat_id: uuid("Site stat id."),
      value: { type: "string", minLength: 1, maxLength: 12 },
      label_vi: { type: "string", minLength: 1, maxLength: 500 },
      label_en: { type: "string", maxLength: 500 },
      sort_order: { type: "integer", minimum: 1 },
      visible: { type: "boolean" },
    }, ["stat_id"]),
    description: "Update fields (including sort_order or visible) of a landing page statistic.",
    run: (ctx, a) => mutateContent(ctx.db, ctx.actor, "site_stats", "update", idOf(a, "stat_id"), without(a, "stat_id")),
  },
  {
    name: "delete_site_stat",
    scope: ADMIN_SCOPE,
    readOnly: false,
    destructive: true,
    inputSchema: obj({ stat_id: uuid("Site stat id.") }, ["stat_id"]),
    description: "Delete a landing page statistic row.",
    run: async (ctx, a) => {
      await mutateContent(ctx.db, ctx.actor, "site_stats", "delete", idOf(a, "stat_id"));
      return { deleted: true };
    },
  },
  {
    name: "list_partners",
    scope: ADMIN_SCOPE,
    readOnly: true,
    inputSchema: obj({}, []),
    description: "List all landing page partners (including hidden rows), sorted by sort_order.",
    run: (ctx) => listContent(ctx.db, "partners"),
  },
  {
    name: "create_partner",
    scope: ADMIN_SCOPE,
    readOnly: false,
    inputSchema: obj({
      name: { type: "string", minLength: 1, maxLength: 200 },
      logo_url: { type: "string", minLength: 1, maxLength: 2048, description: "http(s) image URL (PNG/JPG/WebP; SVG rejected)." },
      url: { type: "string", minLength: 1, maxLength: 2048, description: "Partner website http(s) URL." },
      sort_order: { type: "integer", minimum: 1 },
      visible: { type: "boolean" },
    }, ["name", "logo_url", "url", "sort_order", "visible"]),
    description: "Create a landing page partner row. Rejects SVG logo URLs.",
    run: (ctx, a) => mutateContent(ctx.db, ctx.actor, "partners", "create", null, a),
  },
  {
    name: "update_partner",
    scope: ADMIN_SCOPE,
    readOnly: false,
    inputSchema: obj({
      partner_id: uuid("Partner id."),
      name: { type: "string", minLength: 1, maxLength: 200 },
      logo_url: { type: "string", minLength: 1, maxLength: 2048 },
      url: { type: "string", minLength: 1, maxLength: 2048 },
      sort_order: { type: "integer", minimum: 1 },
      visible: { type: "boolean" },
    }, ["partner_id"]),
    description: "Update a landing page partner row.",
    run: (ctx, a) => mutateContent(ctx.db, ctx.actor, "partners", "update", idOf(a, "partner_id"), without(a, "partner_id")),
  },
  {
    name: "delete_partner",
    scope: ADMIN_SCOPE,
    readOnly: false,
    destructive: true,
    inputSchema: obj({ partner_id: uuid("Partner id.") }, ["partner_id"]),
    description: "Delete a landing page partner row.",
    run: async (ctx, a) => {
      await mutateContent(ctx.db, ctx.actor, "partners", "delete", idOf(a, "partner_id"));
      return { deleted: true };
    },
  },

  // ---------- Generic allowlisted CRUD tables, audit log & agent connections ----------
  {
    name: "get_admin_schema",
    scope: ADMIN_SCOPE,
    readOnly: true,
    inputSchema: obj({}, []),
    description: "Get the Admin allowlisted CRUD tables schema, field metadata, and row counts.",
    run: (ctx) => adminSchema(ctx.db),
  },
  {
    name: "list_table_records",
    scope: ADMIN_SCOPE,
    readOnly: true,
    inputSchema: obj({
      table: { type: "string", enum: ADMIN_TABLES, description: "Allowlisted table name (see get_admin_schema)." },
      q: { type: "string", maxLength: 200 },
      filters: { type: "object", additionalProperties: true, description: "Optional exact field filters as {\"<field>\": \"<value>\"}." },
      cursor: { type: "string", maxLength: 8192 },
      limit: { type: "integer", minimum: 1, maximum: 100 },
    }, ["table"]),
    description: "List records from an allowlisted Admin CRUD table with optional search, exact field filters, and cursor pagination.",
    run: (ctx, a) => {
      const params = buildParams([
        ["q", a.q as string | undefined],
        ["cursor", a.cursor as string | undefined],
        ["limit", a.limit as number | undefined],
      ]);
      if (a.filters && typeof a.filters === "object" && !Array.isArray(a.filters)) {
        for (const [k, v] of Object.entries(a.filters as Record<string, unknown>)) {
          if (typeof v !== "string") throw new AdminInputError(422, "invalid_field", "Filter values must be strings", `filters.${k}`);
          params.set(`filter[${k}]`, v);
        }
      }
      return listTable(ctx.db, String(a.table), params);
    },
  },
  {
    name: "create_table_record",
    scope: ADMIN_SCOPE,
    readOnly: false,
    inputSchema: obj({
      table: { type: "string", enum: ADMIN_TABLES },
      data: { type: "object", additionalProperties: true, description: "Record fields validated by the table's Admin domain adapter." },
    }, ["table", "data"]),
    description: "Create a record in an allowlisted Admin CRUD table through its validated domain adapter (enforces all invariants and audit).",
    run: (ctx, a) => mutateTable(ctx.db, ctx.actor, String(a.table), "create", null, a.data),
  },
  {
    name: "update_table_record",
    scope: ADMIN_SCOPE,
    readOnly: false,
    inputSchema: obj({
      table: { type: "string", enum: ADMIN_TABLES },
      id: { type: "string", minLength: 1, maxLength: 1000, description: "Record UUID (or track key for table='tracks')." },
      data: { type: "object", additionalProperties: true, description: "Partial fields to update." },
    }, ["table", "id", "data"]),
    description: "Update a record in an allowlisted Admin CRUD table through its validated domain adapter.",
    run: (ctx, a) => {
      const table = String(a.table);
      const id = table === "tracks" ? keyOf(a, "id") : uuidPattern.test(String(a.id)) ? String(a.id) : (() => { throw new AdminInputError(404, "not_found", "Resource not found"); })();
      return mutateTable(ctx.db, ctx.actor, table, "update", id, a.data);
    },
  },
  {
    name: "delete_table_record",
    scope: ADMIN_SCOPE,
    readOnly: false,
    destructive: true,
    inputSchema: obj({
      table: { type: "string", enum: ADMIN_TABLES },
      id: { type: "string", minLength: 1, maxLength: 1000, description: "Record UUID (or track key for table='tracks')." },
    }, ["table", "id"]),
    description: "Delete a record from an allowlisted Admin CRUD table through its validated domain adapter.",
    run: async (ctx, a) => {
      const table = String(a.table);
      const id = table === "tracks" ? keyOf(a, "id") : uuidPattern.test(String(a.id)) ? String(a.id) : (() => { throw new AdminInputError(404, "not_found", "Resource not found"); })();
      await mutateTable(ctx.db, ctx.actor, table, "delete", id);
      return { deleted: true };
    },
  },
  {
    name: "list_audit_log",
    scope: ADMIN_SCOPE,
    readOnly: true,
    inputSchema: obj({
      via_agent: { type: "boolean", description: "true = only agent actions (via_agent != null); false = only non-agent actions." },
      actor_user_id: uuid("Filter by human actor user id."),
      table_name: { type: "string", minLength: 1, maxLength: 100, description: "Exact table_name filter, e.g. users, courses, badges." },
      action: { type: "string", minLength: 1, maxLength: 100, description: "Exact action filter, e.g. create, update, delete, approve, revoke, lock." },
      since: { type: "string", maxLength: 64, description: "ISO 8601 timestamp lower bound (inclusive)." },
      until: { type: "string", maxLength: 64, description: "ISO 8601 timestamp upper bound (inclusive)." },
      cursor: { type: "string", maxLength: 8192 },
      limit: { type: "integer", minimum: 1, maximum: 100 },
    }, []),
    description: "Read the immutable Admin audit log (newest first) with optional server-side filters and `via_agent` attribution.",
    run: (ctx, a) => listAudit(ctx.db, buildParams([
      ["via_agent", a.via_agent as boolean | undefined],
      ["actor_user_id", a.actor_user_id as string | undefined],
      ["table_name", a.table_name as string | undefined],
      ["action", a.action as string | undefined],
      ["since", a.since as string | undefined],
      ["until", a.until as string | undefined],
      ["cursor", a.cursor as string | undefined],
      ["limit", a.limit as number | undefined],
    ])),
  },
  {
    name: "list_agent_connections",
    scope: ADMIN_SCOPE,
    readOnly: true,
    inputSchema: obj({}, []),
    description: "List active (unrevoked) OAuth MCP agent connections with grantor, scope, created_at, and last_used_at.",
    run: async (ctx) => ({
      items: await withAdminTransaction(ctx.db, ctx.actor, (c) => listConnections(c, ctx.config)),
    }),
  },
  {
    name: "revoke_agent_connection",
    scope: ADMIN_SCOPE,
    readOnly: false,
    destructive: true,
    inputSchema: obj({ connection_id: uuid("OAuth grant/connection id (from list_agent_connections).") }, ["connection_id"]),
    description: "Revoke an active MCP agent connection and invalidate all of its tokens and codes.",
    run: async (ctx, a) => {
      await revokeConnectionByAdmin(ctx.db, ctx.config, ctx.actor, idOf(a, "connection_id"));
      return { revoked: true };
    },
  },

  // ---------- Resend Email Broadcasts ----------
  {
    name: "email_health_check",
    scope: ADMIN_SCOPE,
    readOnly: true,
    inputSchema: obj({}, []),
    description: "Check Resend email configuration readiness, webhook configuration status, queued outbox count, and suppression count without exposing secrets.",
    run: (ctx) => getEmailHealth(ctx.db),
  },
  {
    name: "list_email_broadcasts",
    scope: ADMIN_SCOPE,
    readOnly: true,
    inputSchema: obj({
      cursor: { type: "string", maxLength: 8192 },
      limit: { type: "integer", minimum: 1, maximum: 50 },
    }, []),
    description: "List DSUC email broadcast history (both manual and course_published) along with Resend configuration status (configured, from_email) and cursor pagination.",
    run: (ctx, a) =>
      listEmailBroadcasts(
        ctx.db,
        buildParams([
          ["cursor", a.cursor as string | undefined],
          ["limit", a.limit as number | undefined],
        ]),
      ),
  },
  {
    name: "get_email_broadcast",
    scope: ADMIN_SCOPE,
    readOnly: true,
    inputSchema: obj({
      broadcast_id: uuid("Broadcast id (from list_email_broadcasts or send_email_broadcast)."),
    }, ["broadcast_id"]),
    description: "Retrieve a broadcast's current status, aggregate delivery stats, and per-status delivery breakdown (queued, processing, accepted, delivered, delayed, bounced, complained, failed, cancelled).",
    run: (ctx, a) => getEmailBroadcastDetail(ctx.db, idOf(a, "broadcast_id")),
  },
  {
    name: "preview_email_audience",
    scope: ADMIN_SCOPE,
    readOnly: true,
    inputSchema: obj({
      audience: {
        type: "string",
        enum: ["all", "members_and_mentors", "community", "department"],
        description: "Target audience group of active users with valid email addresses (excluding suppressed addresses).",
      },
      department_key: {
        type: ["string", "null"],
        maxLength: 60,
        description: "Required when audience='department' (see list_departments).",
      },
    }, ["audience"]),
    description: "Preview how many active unsuppressed users match an audience and return an `audience_digest` token to pass as `expected_audience_digest` when confirming send_email_broadcast.",
    run: (ctx, a) => previewEmailAudience(ctx.db, ctx.actor, a),
  },
  {
    name: "render_email_preview",
    scope: ADMIN_SCOPE,
    readOnly: true,
    inputSchema: obj({
      subject: { type: "string", minLength: 1, maxLength: 200 },
      body_markdown: { type: "string", minLength: 1, maxLength: 20000 },
      cta_label: { type: ["string", "null"], minLength: 1, maxLength: 80 },
      cta_url: { type: ["string", "null"], minLength: 1, maxLength: 2048 },
      badge_label: { type: ["string", "null"], minLength: 1, maxLength: 40 },
    }, ["subject", "body_markdown"]),
    description: "Render safe HTML and plain-text DSUC email preview without sending any email.",
    run: async (_ctx, a) => renderEmailPreview(a),
  },
  {
    name: "send_email_broadcast",
    scope: ADMIN_SCOPE,
    readOnly: false,
    destructive: true,
    expensive: true,
    inputSchema: obj({
      subject: { type: "string", minLength: 1, maxLength: 200, description: "Email subject line." },
      body_markdown: { type: "string", minLength: 1, maxLength: 20000, description: "Email body in safe Markdown (paragraphs, bold/italic, lists, blockquotes, https links)." },
      cta_label: { type: ["string", "null"], minLength: 1, maxLength: 80, description: "Optional button label (must be paired with cta_url)." },
      cta_url: { type: ["string", "null"], minLength: 1, maxLength: 2048, description: "Optional https CTA button URL (must be paired with cta_label)." },
      audience: {
        type: "string",
        enum: ["all", "members_and_mentors", "community", "department"],
        description: "Target audience group of active users with valid email addresses.",
      },
      department_key: {
        type: ["string", "null"],
        maxLength: 60,
        description: "Required when audience='department'.",
      },
      test_only: {
        type: "boolean",
        description: "When true, sends a single [TEST] email only to the granting admin's email address without logging a broadcast. Defaults to false.",
      },
      confirm: {
        type: "boolean",
        description: "Required to be true for bulk sends (test_only=false) to prevent accidental broadcasts.",
      },
      idempotency_key: {
        type: ["string", "null"],
        minLength: 1,
        maxLength: 120,
        description: "Optional stable key to prevent duplicate broadcasts on retry.",
      },
      expected_audience_digest: {
        type: ["string", "null"],
        minLength: 1,
        maxLength: 64,
        description: "Optional audience_digest from preview_email_audience; fails with 409 audience_changed if recipients changed.",
      },
      scheduled_at: {
        type: ["string", "null"],
        maxLength: 64,
        description: "Optional ISO 8601 UTC timestamp (> now + 60s, <= 90 days) to schedule delivery via the outbox worker. Cannot be combined with test_only=true.",
      },
      scheduled_for: {
        type: ["string", "null"],
        maxLength: 64,
        description: "Legacy alias for scheduled_at.",
      },
      enqueue_only: {
        type: "boolean",
        description: "When true, persists the broadcast & outbox jobs as queued and returns immediately for background worker delivery.",
      },
    }, ["subject", "body_markdown", "audience"]),
    description: "Enqueue and send a DSUC email broadcast via the durable outbox (or test_only=true to send only to the granting admin). Bulk sends require confirm=true; run preview_email_audience first and pass expected_audience_digest + idempotency_key.",
    run: (ctx, a) => {
      if (a.test_only !== true && a.confirm !== true) {
        throw new AdminInputError(
          422,
          "confirmation_required",
          "Bulk email broadcasts via MCP require explicit confirm=true (or set test_only=true for a self-test).",
          "confirm",
        );
      }
      return sendManualEmailBroadcast(ctx.db, ctx.account, without(a, "confirm"));
    },
  },
  {
    name: "cancel_email_broadcast",
    scope: ADMIN_SCOPE,
    readOnly: false,
    destructive: true,
    inputSchema: obj({
      broadcast_id: uuid("Queued or scheduled broadcast id to cancel."),
    }, ["broadcast_id"]),
    description: "Cancel an unsent queued or scheduled email broadcast and mark remaining queued deliveries cancelled.",
    run: (ctx, a) => cancelEmailBroadcast(ctx.db, ctx.actor, idOf(a, "broadcast_id")),
  },
  {
    name: "retry_email_broadcast",
    scope: ADMIN_SCOPE,
    readOnly: false,
    destructive: true,
    expensive: true,
    inputSchema: obj({
      broadcast_id: uuid("Broadcast id with failed deliveries to retry."),
    }, ["broadcast_id"]),
    description: "Re-queue and retry only eligible failed deliveries for a broadcast without resending already accepted or delivered emails.",
    run: (ctx, a) => retryEmailBroadcast(ctx.db, ctx.actor, idOf(a, "broadcast_id")),
  },
];
