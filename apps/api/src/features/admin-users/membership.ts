import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { isAdmin, isCoreAdminPosition, type Account } from "../../accounts.ts";
import type { RouteDatabase } from "../../routes/types.ts";
import {
  accountColumns,
  accountSelectColumns,
  toAdminUser,
  withAdminTransaction,
  writeAudit,
} from "./audit.ts";
import { reconcileForUser } from "../admin-badges/service.ts";
import {
  AdminInputError,
  bool,
  integer,
  invalid,
  missing,
  object,
  opaque,
  text,
  uuid,
} from "./common.ts";
import { validateAvatarImageUrl, validateNftMint } from "./nft.ts";

export const MEDIA_KEY = "Media";
const roles = ["community", "member", "mentor"],
  positions = ["president", "vice_president", "corelead", "media_lead"],
  emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
  handlePattern = /^[a-z0-9_]{3,20}$/;
export const membershipSnapshot = (u: Account) => ({
  role: u.role,
  position: u.position,
  department: u.department,
  member_number: u.member_number,
  status: u.status,
  lock_reason: u.lock_reason,
});
function person(u: Account | null | undefined) {
  return u
    ? {
        id: u.id,
        display_name: u.display_name,
        handle: u.handle,
        email: u.email,
        avatar_url: u.avatar_url,
      }
    : null;
}
async function user(
  client: PoolClient,
  id: string,
  lock = true,
): Promise<Account> {
  const row = (
    await client.query<Account>(
      `SELECT ${accountSelectColumns} FROM users WHERE id=$1${lock ? " FOR UPDATE" : ""}`,
      [id],
    )
  ).rows[0];
  if (!row) missing();
  return row;
}
export function validateUserPatch(input: unknown) {
  const b = object(input, [
      "role",
      "position",
      "department",
      "member_number",
      "featured",
      "handle",
      "avatar_url",
      "nft_avatar_url",
      "nft_mint",
      "note",
    ]),
    out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(b)) {
    if (key === "role") {
      if (typeof value !== "string" || !roles.includes(value)) invalid(key);
      out[key] = value;
    } else if (key === "position") {
      if (
        value !== null &&
        (typeof value !== "string" || !positions.includes(value))
      )
        invalid(key);
      out[key] = value;
    } else if (key === "department") out[key] = opaque(value, key);
    else if (key === "member_number")
      out[key] = value === null ? null : integer(value, key);
    else if (key === "featured") out[key] = bool(value, key);
    else if (key === "handle") {
      if (typeof value !== "string" || !handlePattern.test(value)) invalid(key, "invalid_handle");
      out[key] = value;
    } else if (key === "avatar_url" || key === "nft_avatar_url") {
      out[key] = validateAvatarImageUrl(value, key);
    } else if (key === "nft_mint") {
      out[key] = validateNftMint(value, key);
    }
    else out[key] = text(value, key, 300, true);
  }
  if (Object.hasOwn(out, "nft_avatar_url") && out.nft_avatar_url === null && !Object.hasOwn(b, "nft_mint")) {
    out.nft_mint = null;
  }
  return out;
}
async function protectLastAdmin(
  client: PoolClient,
  before: Account,
  after: Account,
) {
  if (
    before.status === "active" &&
    before.privy_did !== null &&
    isAdmin(before) &&
    (after.status !== "active" || !isAdmin(after))
  ) {
    const n = (
      await client.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM users
         WHERE status='active' AND privy_did IS NOT NULL AND role='member'
           AND (position IN ('president','vice_president','corelead','media_lead')
                OR EXISTS (SELECT 1 FROM departments d WHERE d.lead_user_id = users.id))`,
      )
    ).rows[0]!.n;
    if (n <= 1)
      throw new AdminInputError(
        409,
        "last_admin",
        "The last administrator must remain active",
      );
  }
}
async function clearLedDepartments(
  client: PoolClient,
  actorId: string,
  id: string,
) {
  const rows = (
    await client.query<{ key: string }>(
      "UPDATE departments SET lead_user_id=NULL,updated_at=now() WHERE lead_user_id=$1 RETURNING key",
      [id],
    )
  ).rows;
  for (const d of rows)
    await writeAudit(client, {
      actorId,
      action: "update",
      table: "departments",
      recordId: d.key,
      before: { lead_user_id: id },
      after: { lead_user_id: null },
    });
}
async function setLead(
  client: PoolClient,
  actorId: string,
  key: string,
  id: string | null,
  auditDepartment = true,
) {
  const department = (
    await client.query<{ key: string; lead_user_id: string | null }>(
      "SELECT key,lead_user_id FROM departments WHERE key=$1 FOR UPDATE",
      [key],
    )
  ).rows[0];
  if (!department) missing();
  let leader: Account | null = null;
  if (id !== null) {
    leader = await user(client, id);
    if (
      leader.role !== "member" ||
      leader.department !== key ||
      leader.status !== "active"
    )
      throw new AdminInputError(
        400,
        "lead_not_in_department",
        "Lead must be an active member of this department",
        "lead_user_id",
      );
    if (key === MEDIA_KEY && isCoreAdminPosition(leader.position))
      throw new AdminInputError(
        409,
        "lead_has_admin_position",
        "A site administrator cannot be Media lead",
        "lead_user_id",
      );
  }
  const previous = department.lead_user_id;
  if (key === MEDIA_KEY && previous && previous !== id) {
    const old = await user(client, previous);
    if (old.position === "media_lead") {
      await client.query(
        "UPDATE users SET position=NULL,updated_at=now() WHERE id=$1",
        [previous],
      );
      await writeAudit(client, {
        actorId,
        action: "update",
        table: "users",
        recordId: previous,
        before: { position: "media_lead" },
        after: { position: null },
      });
    }
  }
  if (key === MEDIA_KEY && leader && leader.position !== "media_lead") {
    await client.query(
      "UPDATE users SET position='media_lead',updated_at=now() WHERE id=$1",
      [leader.id],
    );
    await writeAudit(client, {
      actorId,
      action: "update",
      table: "users",
      recordId: leader.id,
      before: { position: leader.position },
      after: { position: "media_lead" },
    });
  }
  if (previous !== id) {
    await client.query(
      "UPDATE departments SET lead_user_id=$2,updated_at=now() WHERE key=$1",
      [key, id],
    );
    if (auditDepartment)
      await writeAudit(client, {
        actorId,
        action: "update",
        table: "departments",
        recordId: key,
        before: { lead_user_id: previous },
        after: { lead_user_id: id },
      });
  }
}
async function updateUserInTransaction(
  client: PoolClient,
  actorId: string,
  id: string,
  patch: Record<string, unknown>,
  action = "update",
) {
  const before = await user(client, id);
  const hasMembershipFields = ["role", "position", "department", "member_number"].some((key) =>
    Object.hasOwn(patch, key),
  );
  const profileOnlyKeys = ["handle", "avatar_url", "nft_avatar_url", "nft_mint"].filter((key) =>
    Object.hasOwn(patch, key),
  );
  if (profileOnlyKeys.length > 0 && !hasMembershipFields) {
    const nextHandle = Object.hasOwn(patch, "handle") ? patch.handle : before.handle;
    const nextAvatar = Object.hasOwn(patch, "avatar_url") ? patch.avatar_url : before.avatar_url;
    const nextNftAvatar = Object.hasOwn(patch, "nft_avatar_url")
      ? patch.nft_avatar_url
      : (before.nft_avatar_url ?? null);
    const nextNftMint = Object.hasOwn(patch, "nft_mint")
      ? patch.nft_mint
      : (before.nft_mint ?? null);
    let updated: Account;
    try {
      updated = (
        await client.query<Account>(
          `UPDATE users
           SET handle=$2, avatar_url=$3, nft_avatar_url=$4, nft_mint=$5, updated_at=now()
           WHERE id=$1
           RETURNING ${accountColumns}`,
          [id, nextHandle, nextAvatar, nextNftAvatar, nextNftMint],
        )
      ).rows[0]!;
    } catch (error) {
      if ((error as { constraint?: string }).constraint === "users_handle_key")
        throw new AdminInputError(409, "handle_taken", "Handle already taken", "handle");
      throw error;
    }
    const auditBefore: Record<string, unknown> = {};
    const auditAfter: Record<string, unknown> = {};
    for (const key of profileOnlyKeys) {
      const prevVal = (before as Record<string, unknown>)[key] ?? null;
      const nextVal = (updated as Record<string, unknown>)[key] ?? null;
      if (prevVal !== nextVal) {
        auditBefore[key] = prevVal;
        auditAfter[key] = nextVal;
      }
    }
    if (Object.keys(auditAfter).length > 0) {
      await writeAudit(client, {
        actorId,
        action,
        table: "users",
        recordId: id,
        before: auditBefore,
        after: { ...auditAfter, ...(patch.note ? { note: patch.note } : {}) },
      });
    }
    return updated;
  }
  const after = { ...before, ...patch } as Account;
  if (
    id === actorId &&
    ((Object.hasOwn(patch, "role") && after.role !== before.role) ||
      (Object.hasOwn(patch, "position") && after.position !== before.position))
  )
    throw new AdminInputError(
      403,
      "self_change",
      "Cannot change your own role or position",
    );
  if (after.role !== "member") {
    if (Object.hasOwn(patch, "position") && patch.position !== null)
      throw new AdminInputError(
        400,
        "position_requires_member",
        "A position requires member role",
        "position",
      );
    after.position = null;
  }
  if (after.department !== null) {
    const exists = await client.query(
      "SELECT key FROM departments WHERE key=$1 FOR UPDATE",
      [after.department],
    );
    if (!exists.rowCount) invalid("department", "invalid_department");
  }
  if (after.position === "media_lead" && after.department !== MEDIA_KEY)
    throw new AdminInputError(
      400,
      "media_lead_requires_media",
      "Media lead must belong to Media",
      "position",
    );
  if (
    ["member", "mentor"].includes(after.role) &&
    after.member_number === null
  ) {
    const number = (
      await client.query<{ n: number }>(
        "SELECT coalesce(max(member_number),0)::bigint + 1 AS n FROM users",
      )
    ).rows[0]!.n;
    const n = Number(number);
    if (n > 2147483647)
      throw new AdminInputError(
        409,
        "member_number_exhausted",
        "No membership number available",
      );
    after.member_number = n;
  }
  const clearsLead =
    before.department !== after.department ||
    after.role !== "member" ||
    (before.position === "media_lead" && after.position !== "media_lead");
  await protectLastAdmin(client, before, {
    ...after,
    is_department_lead: clearsLead ? false : Boolean(before.is_department_lead),
  });
  if (clearsLead)
    await clearLedDepartments(client, actorId, id);
  let updated: Account;
  try {
    updated = (
      await client.query<Account>(
        `UPDATE users
         SET role=$2,position=$3,department=$4,member_number=$5,handle=$6,
             avatar_url=$7,nft_avatar_url=$8,nft_mint=$9,updated_at=now()
         WHERE id=$1 RETURNING ${accountColumns}`,
        [
          id,
          after.role,
          after.position,
          after.department,
          after.member_number,
          after.handle,
          after.avatar_url,
          after.nft_avatar_url ?? null,
          after.nft_mint ?? null,
        ],
      )
    ).rows[0]!;
  } catch (error) {
    if ((error as { constraint?: string }).constraint === "users_handle_key")
      throw new AdminInputError(409, "handle_taken", "Handle already taken", "handle");
    if (
      (error as { constraint?: string }).constraint ===
      "users_member_number_key"
    )
      throw new AdminInputError(
        409,
        "member_number_taken",
        "Membership number already taken",
        "member_number",
      );
    throw error;
  }
  if (updated.position === "media_lead")
    await setLead(client, actorId, MEDIA_KEY, id);
  const note = patch.note ?? null;
  const avatarAuditBefore: Record<string, unknown> = {};
  const avatarAuditAfter: Record<string, unknown> = {};
  for (const key of ["avatar_url", "nft_avatar_url", "nft_mint"] as const) {
    if (Object.hasOwn(patch, key)) {
      avatarAuditBefore[key] = before[key] ?? null;
      avatarAuditAfter[key] = updated[key] ?? null;
    }
  }
  await writeAudit(client, {
    actorId,
    action,
    table: "users",
    recordId: id,
    before: { ...membershipSnapshot(before), handle: before.handle, ...avatarAuditBefore },
    after: {
      ...membershipSnapshot(updated),
      handle: updated.handle,
      ...avatarAuditAfter,
      ...(note !== null ? { note } : {}),
    },
  });
  // User row is already locked; reconciliation then locks courses and badges.
  await reconcileForUser(client, id, new Date());
  return updated;
}
async function featuredState(client: PoolClient, id: string) {
  return Boolean(
    (
      await client.query(
        "SELECT 1 FROM featured_members WHERE user_id=$1",
        [id],
      )
    ).rowCount,
  );
}
async function setFeaturedInTransaction(
  client: PoolClient,
  actorId: string,
  account: Account,
  featured: boolean,
  note: string | null,
) {
  const existing = (
    await client.query<{ sort_order: number }>(
      "SELECT sort_order FROM featured_members WHERE user_id=$1 FOR UPDATE",
      [account.id],
    )
  ).rows[0];
  if (featured) {
    if (
      account.status !== "active" ||
      !["member", "mentor"].includes(account.role) ||
      account.handle === null ||
      !handlePattern.test(account.handle) ||
      account.member_number === null
    )
      throw new AdminInputError(
        422,
        "featured_ineligible",
        "Featured members must be active members or mentors with a valid handle and membership number",
        "featured",
      );
    if (existing) return true;
    const inserted = (
      await client.query<{ sort_order: number }>(
        `INSERT INTO featured_members(user_id,sort_order)
         SELECT $1,coalesce(max(sort_order),0)+1 FROM featured_members
         RETURNING sort_order`,
        [account.id],
      )
    ).rows[0]!;
    await writeAudit(client, {
      actorId,
      action: "create",
      table: "featured_members",
      recordId: account.id,
      before: null,
      after: {
        user_id: account.id,
        sort_order: inserted.sort_order,
        ...(note !== null ? { note } : {}),
      },
    });
    return true;
  }
  if (!existing) return false;
  await client.query("DELETE FROM featured_members WHERE user_id=$1", [
    account.id,
  ]);
  await writeAudit(client, {
    actorId,
    action: "delete",
    table: "featured_members",
    recordId: account.id,
    before: { user_id: account.id, sort_order: existing.sort_order },
    after: note !== null ? { note } : null,
  });
  return false;
}
export async function createUser(
  db: RouteDatabase,
  actorId: string,
  input: unknown,
) {
  const b = object(
    input,
    [
      "email",
      "display_name",
      "handle",
      "role",
      "position",
      "department",
      "member_number",
      "title",
      "bio",
      "note",
    ],
    ["email"],
  );
  const rawEmail = text(b.email, "email", 254, false, true)!.toLowerCase();
  if (!emailPattern.test(rawEmail)) invalid("email");
  const displayName = Object.hasOwn(b, "display_name")
    ? text(b.display_name, "display_name", 60, true)
    : null;
  let handle: string | null = null;
  if (Object.hasOwn(b, "handle") && b.handle !== null) {
    const h = text(b.handle, "handle", 20, false, true)!;
    if (!handlePattern.test(h)) invalid("handle", "invalid_handle");
    handle = h;
  }
  const role = Object.hasOwn(b, "role") ? b.role : "member";
  if (typeof role !== "string" || !roles.includes(role)) invalid("role");
  const position = Object.hasOwn(b, "position") ? b.position : null;
  if (
    position !== null &&
    (typeof position !== "string" || !positions.includes(position))
  )
    invalid("position");
  if (role !== "member" && position !== null)
    throw new AdminInputError(
      400,
      "position_requires_member",
      "A position requires member role",
      "position",
    );
  const department = Object.hasOwn(b, "department")
    ? opaque(b.department, "department")
    : null;
  if (position === "media_lead" && department !== MEDIA_KEY)
    throw new AdminInputError(
      400,
      "media_lead_requires_media",
      "Media lead must belong to Media",
      "position",
    );
  let memberNumber: number | null = Object.hasOwn(b, "member_number")
    ? b.member_number === null
      ? null
      : integer(b.member_number, "member_number")
    : null;
  const title = Object.hasOwn(b, "title")
    ? text(b.title, "title", 80, true)
    : null;
  const bio = Object.hasOwn(b, "bio") ? text(b.bio, "bio", 160, true) : null;
  const note = Object.hasOwn(b, "note")
    ? text(b.note, "note", 300, true)
    : null;

  return toAdminUser(
    await withAdminTransaction(db, actorId, async (client) => {
      if (department !== null) {
        const exists = await client.query(
          "SELECT key FROM departments WHERE key=$1 FOR UPDATE",
          [department],
        );
        if (!exists.rowCount) invalid("department", "invalid_department");
      }
      if (["member", "mentor"].includes(role) && memberNumber === null) {
        const next = Number(
          (
            await client.query<{ n: string }>(
              "SELECT coalesce(max(member_number),0)::bigint + 1 AS n FROM users",
            )
          ).rows[0]!.n,
        );
        if (next > 2147483647)
          throw new AdminInputError(
            409,
            "member_number_exhausted",
            "No membership number available",
          );
        memberNumber = next;
      }
      let created: Account;
      try {
        created = (
          await client.query<Account>(
            `INSERT INTO users(privy_did,email,handle,display_name,role,position,department,title,bio,member_number)
             VALUES(NULL,$1,$2,$3,$4,$5,$6,$7,$8,$9)
             RETURNING ${accountColumns}`,
            [
              rawEmail,
              handle,
              displayName,
              role,
              position,
              department,
              title,
              bio,
              memberNumber,
            ],
          )
        ).rows[0]!;
      } catch (error) {
        const constraint = (error as { constraint?: string }).constraint;
        if (constraint === "users_email_nonempty")
          throw new AdminInputError(
            409,
            "email_taken",
            "Email already belongs to an existing account",
            "email",
          );
        if (constraint === "users_handle_key")
          throw new AdminInputError(
            409,
            "handle_taken",
            "Handle already taken",
            "handle",
          );
        if (constraint === "users_member_number_key")
          throw new AdminInputError(
            409,
            "member_number_taken",
            "Membership number already taken",
            "member_number",
          );
        throw error;
      }
      if (created.position === "media_lead")
        await setLead(client, actorId, MEDIA_KEY, created.id);
      await writeAudit(client, {
        actorId,
        action: "create",
        table: "users",
        recordId: created.id,
        before: null,
        after: {
          email: created.email,
          display_name: created.display_name,
          handle: created.handle,
          ...membershipSnapshot(created),
          preprovisioned: true,
          ...(note !== null ? { note } : {}),
        },
      });
      await reconcileForUser(client, created.id, new Date());
      return created;
    }),
    false,
  );
}
export async function patchUser(
  db: RouteDatabase,
  actorId: string,
  id: string,
  input: unknown,
) {
  const patch = validateUserPatch(input);
  return withAdminTransaction(db, actorId, async (client) => {
    const hasFeatured = Object.hasOwn(patch, "featured");
    const membershipPatch = Object.fromEntries(
      Object.entries(patch).filter(([key]) => key !== "featured"),
    );
    const changesMembership = [
      "role",
      "handle",
      "position",
      "department",
      "member_number",
      "avatar_url",
      "nft_avatar_url",
      "nft_mint",
    ].some((key) => Object.hasOwn(membershipPatch, key));
    const account =
      changesMembership || (!hasFeatured && Object.hasOwn(patch, "note"))
        ? await updateUserInTransaction(
            client,
            actorId,
            id,
            membershipPatch,
          )
        : await user(client, id);
    const featured = hasFeatured
      ? await setFeaturedInTransaction(
          client,
          actorId,
          account,
          patch.featured as boolean,
          typeof patch.note === "string" ? patch.note : null,
        )
      : await featuredState(client, id);
    return toAdminUser(account, featured);
  });
}
export async function setLocked(
  db: RouteDatabase,
  actorId: string,
  id: string,
  locked: boolean,
  input: unknown,
) {
  const b = object(
    input,
    [locked ? "reason" : "note"],
    [locked ? "reason" : "note"],
  );
  const note = text(
    b[locked ? "reason" : "note"],
    locked ? "reason" : "note",
    locked ? 500 : 300,
    !locked,
    locked,
  );
  return withAdminTransaction(db, actorId, async (client) => {
    if (id === actorId && locked)
      throw new AdminInputError(
        403,
        "self_lock",
        "Cannot lock your own account",
      );
    const before = await user(client, id),
      after = {
        ...before,
        status: locked ? "locked" : "active",
        lock_reason: locked ? note : null,
      };
    await protectLastAdmin(client, before, after);
    const result = (
      await client.query<Account>(
        `UPDATE users SET status=$2,lock_reason=$3,updated_at=now() WHERE id=$1 RETURNING ${accountColumns}`,
        [id, after.status, after.lock_reason],
      )
    ).rows[0]!;
    await writeAudit(client, {
      actorId,
      action: locked ? "lock" : "unlock",
      table: "users",
      recordId: id,
      before: membershipSnapshot(before),
      after: {
        ...membershipSnapshot(result),
        ...(!locked && note !== null ? { note } : {}),
      },
    });
    if (!locked) await reconcileForUser(client, id, new Date());
    return toAdminUser(result, await featuredState(client, id));
  });
}
export async function listDepartments(db: RouteDatabase) {
  const rows = (
    await db.query(`SELECT d.key,d.name,d.lead_user_id,to_jsonb(u) AS lead,
    (SELECT count(*)::int FROM users m WHERE m.department=d.key AND m.status='active' AND m.role IN ('member','mentor')) AS member_count
    FROM departments d LEFT JOIN users u ON u.id=d.lead_user_id ORDER BY d.sort_order,d.key`)
  ).rows;
  return rows.map((r) => ({
    key: r.key,
    name: r.name,
    lead_user_id: r.lead_user_id,
    lead: person(r.lead),
    member_count: r.member_count,
  }));
}
async function department(client: PoolClient, key: string) {
  const r = (
    await client.query(
      `SELECT d.key,d.name,d.lead_user_id,to_jsonb(u) AS lead,
    (SELECT count(*)::int FROM users m WHERE m.department=d.key AND m.status='active' AND m.role IN ('member','mentor')) AS member_count
    FROM departments d LEFT JOIN users u ON u.id=d.lead_user_id WHERE d.key=$1`,
      [key],
    )
  ).rows[0];
  if (!r) missing();
  return {
    key: r.key,
    name: r.name,
    lead_user_id: r.lead_user_id,
    lead: person(r.lead),
    member_count: r.member_count,
  };
}
export async function createDepartment(
  db: RouteDatabase,
  actorId: string,
  input: unknown,
) {
  const b = object(input, ["name"], ["name"]),
    name = text(b.name, "name", 40, false, true)!.normalize("NFC");
  const key = name.toLowerCase() === "media" ? MEDIA_KEY : randomUUID();
  return withAdminTransaction(db, actorId, async (client) => {
    if (
      (
        await client.query(
          "SELECT 1 FROM departments WHERE lower(name)=lower($1)",
          [name],
        )
      ).rowCount
    )
      throw new AdminInputError(
        409,
        "department_exists",
        "Department already exists",
        "name",
      );
    await client.query(
      "INSERT INTO departments(key,name,sort_order) VALUES($1,$2,(SELECT coalesce(max(sort_order),0)+1 FROM departments))",
      [key, name],
    );
    const after = await department(client, key);
    await writeAudit(client, {
      actorId,
      action: "create",
      table: "departments",
      recordId: key,
      before: null,
      after,
    });
    return after;
  });
}
export async function patchDepartment(
  db: RouteDatabase,
  actorId: string,
  key: string,
  input: unknown,
) {
  const b = object(input, ["name", "lead_user_id"]),
    name = Object.hasOwn(b, "name")
      ? text(b.name, "name", 40, false, true)!.normalize("NFC")
      : undefined;
  const lead = Object.hasOwn(b, "lead_user_id")
    ? b.lead_user_id === null
      ? null
      : uuid(b.lead_user_id, "lead_user_id")
    : undefined;
  if (key !== MEDIA_KEY && name?.toLowerCase() === "media")
    invalid("name", "reserved_department");
  return withAdminTransaction(db, actorId, async (client) => {
    const before = await department(client, key);
    if (name !== undefined) {
      if (
        (
          await client.query(
            "SELECT 1 FROM departments WHERE lower(name)=lower($1) AND key<>$2",
            [name, key],
          )
        ).rowCount
      )
        throw new AdminInputError(
          409,
          "department_exists",
          "Department already exists",
          "name",
        );
      await client.query(
        "UPDATE departments SET name=$2,updated_at=now() WHERE key=$1",
        [key, name],
      );
    }
    if (lead !== undefined) await setLead(client, actorId, key, lead, false);
    const after = await department(client, key);
    if (name !== undefined || lead !== undefined)
      await writeAudit(client, {
        actorId,
        action: "update",
        table: "departments",
        recordId: key,
        before,
        after,
      });
    return after;
  });
}
export async function deleteDepartment(
  db: RouteDatabase,
  actorId: string,
  key: string,
) {
  return withAdminTransaction(db, actorId, async (client) => {
    const before = await department(client, key);
    if (
      (
        await client.query("SELECT 1 FROM users WHERE department=$1 LIMIT 1", [
          key,
        ])
      ).rowCount
    )
      throw new AdminInputError(
        409,
        "department_not_empty",
        "Department still has users",
      );
    await client.query("DELETE FROM departments WHERE key=$1", [key]);
    await writeAudit(client, {
      actorId,
      action: "delete",
      table: "departments",
      recordId: key,
      before,
      after: null,
    });
  });
}

function roleRequest(row: Record<string, any>) {
  const u = row.subject as Account,
    a = row.decider as Account | null;
  return {
    id: row.id,
    user: { ...person(u)!, role: u.role },
    from_role: row.from_role,
    requested_role: row.requested_role,
    department: row.department,
    message: row.message,
    status: row.status,
    created_at: new Date(row.created_at).toISOString(),
    decision: row.decided_at
      ? {
          by: person(a),
          at: new Date(row.decided_at).toISOString(),
          role: row.decided_role,
          department: row.decided_department,
          position: row.decided_position,
          note: row.decision_note,
        }
      : null,
  };
}
export const roleRequestSelect =
  "SELECT r.*,to_jsonb(u) AS subject,to_jsonb(a) AS decider FROM role_requests r JOIN users u ON u.id=r.user_id LEFT JOIN users a ON a.id=r.decided_by";
export async function decideRoleRequest(
  db: RouteDatabase,
  actorId: string,
  id: string,
  approve: boolean,
  input: unknown,
) {
  const b = object(
    input,
    approve ? ["role", "department", "position", "note"] : ["note"],
    approve ? ["role", "department", "position", "note"] : ["note"],
  );
  const note = text(b.note, "note", 300, true);
  const patch = approve ? validateUserPatch(b) : null;
  if (approve && patch?.role === "community") invalid("role");
  return withAdminTransaction(db, actorId, async (client) => {
    const r = (
      await client.query(
        "SELECT id,user_id,status FROM role_requests WHERE id=$1 FOR UPDATE",
        [id],
      )
    ).rows[0];
    if (!r) missing();
    if (r.user_id === actorId)
      throw new AdminInputError(
        403,
        "self_review",
        "Cannot review your own request",
      );
    if (r.status !== "pending")
      throw new AdminInputError(
        409,
        "already_decided",
        "Request already decided",
      );
    const before = roleRequest(
      (await client.query(roleRequestSelect + " WHERE r.id=$1", [id])).rows[0]!,
    );
    let approved: Account | null = null;
    if (approve)
      approved = await updateUserInTransaction(
        client,
        actorId,
        r.user_id,
        patch!,
        "update",
      );
    await client.query(
      `UPDATE role_requests SET status=$2,decided_by=$3,decided_at=now(),decision_note=$4,
      decided_role=$5,decided_department=$6,decided_position=$7 WHERE id=$1`,
      [
        id,
        approve ? "approved" : "rejected",
        actorId,
        note,
        approved?.role ?? null,
        approved?.department ?? null,
        approved?.position ?? null,
      ],
    );
    const after = roleRequest(
      (await client.query(roleRequestSelect + " WHERE r.id=$1", [id])).rows[0]!,
    );
    await writeAudit(client, {
      actorId,
      action: approve ? "approve" : "reject",
      table: "role_requests",
      recordId: id,
      before,
      after,
    });
    return after;
  });
}
export { roleRequest };
