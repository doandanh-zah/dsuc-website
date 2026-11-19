import type {
  AdminField,
  AdminTableAdapter,
} from "../admin-users/table-adapters.ts";
import { AdminInputError, object, uuid } from "../admin-users/common.ts";
import { badgeFields } from "./validation.ts";
import { awardBadge, deleteBadge, revokeAward, saveBadge } from "./service.ts";
const field = (
  name: string,
  type: string,
  required: boolean,
  editable = true,
  options?: string[],
): AdminField => ({
  name,
  type,
  required,
  editable,
  ...(options ? { options } : {}),
});
const badgeInputFields = badgeFields.map((name) =>
  field(
    name,
    ["award_existing", "public", "notify", "hidden"].includes(name)
      ? "bool"
      : name === "conditions"
        ? "json"
        : ["icon", "tone", "mode"].includes(name)
          ? "enum"
          : "text",
    !["description", "icon_url", "default_note"].includes(name),
    true,
    name === "mode"
      ? ["auto", "manual"]
      : name === "icon"
        ? ["award", "sparkle", "users", "code", "star"]
        : name === "tone"
          ? ["blue", "purple", "gold", "teal", "graphite"]
          : undefined,
  ),
);
export const badgesTableAdapter: AdminTableAdapter = {
  fields: [
    field("id", "uuid", false, false),
    ...badgeInputFields,
    field("created_at", "datetime", false, false),
    field("updated_at", "datetime", false, false),
  ],
  async mutate({ db, actorId, operation, id, input }) {
    if (operation === "delete") {
      if (!id) throw new AdminInputError(404, "not_found", "Badge not found");
      await deleteBadge(db, actorId, id);
      return null;
    }
    return saveBadge(db, actorId, operation === "create" ? null : id, input);
  },
};
export const userBadgesTableAdapter: AdminTableAdapter = {
  fields: [
    field("id", "uuid", false, false),
    field("badge_id", "uuid", true),
    field("user_id", "uuid", true),
    field("note", "text", true),
    field("reason", "text", false),
    ...["awarded_at", "revoked_at"].map((n) =>
      field(n, "datetime", false, false),
    ),
    ...["awarded_by", "revoked_by"].map((n) => field(n, "uuid", false, false)),
    field("revoke_reason", "text", false, false),
  ],
  async mutate({ db, actorId, operation, id, input }) {
    if (operation === "create") {
      const v = object(
        input,
        ["badge_id", "user_id", "note"],
        ["badge_id", "user_id", "note"],
      );
      return awardBadge(
        db,
        actorId,
        uuid(v.badge_id, "badge_id"),
        {
          user_ids: [uuid(v.user_id, "user_id")],
          note: v.note,
        },
        { record: true },
      );
    }
    if (operation === "delete")
      throw new AdminInputError(
        409,
        "award_history_immutable",
        "Use the audited revoke workflow with a reason",
      );
    if (!id) throw new AdminInputError(404, "not_found", "Award not found");
    return revokeAward(db, actorId, id, input, { record: true });
  },
};
