import { describe, expect, it } from "vitest";
import { parseAudit } from "@/lib/admin/audit";

const row = { id: "audit-1", actor_user_id: "user-1", action: "award", table_name: "user_badges", record_id: "badge-1", before: null, after: { source: "badge_automation" }, created_at: "2026-11-20T00:00:00Z" };

describe("audit actor contract", () => {
  it("keeps system actions with an explicit null actor and preserves user attribution", () => {
    expect(parseAudit({ ...row, actor_user_id: null })).toEqual({ ...row, actor_user_id: null });
    expect(parseAudit(row)).toEqual(row);
  });

  it.each([undefined, "", "  ", 123, false, {}])("rejects a missing or malformed actor: %j", (actor) => {
    expect(parseAudit({ ...row, actor_user_id: actor })).toBeNull();
  });
});
