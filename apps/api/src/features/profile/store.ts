import type { Account } from "../../accounts.ts";
import type { RouteDatabase } from "../../routes/types.ts";
import { ProfileInputError } from "./validation.ts";

const accountColumns = `id::text, privy_did, email, handle, display_name, avatar_url, nft_avatar_url, nft_mint,
  socials, solana_address, role, position, department, title, bio, skills,
  show_wallet, member_number, status, lock_reason, created_at`;
const projectColumns = "id::text, title, result, description, image_url, tags, repo_url, demo_url, sort_order";
const jsonFields = new Set(["skills", "socials", "tags"]);
const encoded = (key: string, value: unknown) => jsonFields.has(key) && value !== null ? JSON.stringify(value) : value;
export type ProjectRow = {
  id: string; title: string; result: string | null; description: string | null;
  image_url: string | null; tags: string[]; repo_url: string | null; demo_url: string | null; sort_order: number;
};

export async function patchProfile(db: RouteDatabase, userId: string, patch: Record<string, unknown>): Promise<Account> {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    if (Object.hasOwn(patch, "department")) {
      // All handlers changing membership/department leadership use this same lock.
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended('dsuc:membership',0))");
    }
    const current = (await client.query<Account>(`SELECT ${accountColumns} FROM users WHERE id=$1 FOR UPDATE`, [userId])).rows[0];
    if (!current) throw new ProfileInputError(404, "not_found", "Resource not found");
    if (current.status === "locked") throw new ProfileInputError(403, "account_locked", "Account locked");
    const changes = Object.entries(patch);
    const changingDepartment = Object.hasOwn(patch, "department") && patch.department !== current.department;
    if (changingDepartment && patch.department !== null) {
      const department = await client.query("SELECT key FROM departments WHERE key=$1 FOR KEY SHARE", [patch.department]);
      if (!department.rowCount) throw new ProfileInputError(422, "invalid_department", "Unknown department", "department");
    }
    if (changingDepartment) {
      const formerLeads = await client.query<{key: string}>(
        "UPDATE departments SET lead_user_id=NULL,updated_at=now() WHERE lead_user_id=$1 RETURNING key", [userId]
      );
      for (const department of formerLeads.rows) {
        await client.query(
          `INSERT INTO audit_log(actor_user_id,action,table_name,record_id,before,after)
           VALUES($1,'update','departments',$2,$3::jsonb,$4::jsonb)`,
          [userId, department.key, JSON.stringify({lead_user_id:userId}), JSON.stringify({lead_user_id:null})]
        );
      }
      if (current.position === "media_lead") {
        changes.push(["position", null]);
        await client.query(
          `INSERT INTO audit_log(actor_user_id,action,table_name,record_id,before,after)
           VALUES($1,'update','users',$2,$3::jsonb,$4::jsonb)`,
          [userId, userId, JSON.stringify({position:current.position,department:current.department}), JSON.stringify({position:null,department:patch.department})]
        );
      }
    }
    let account = current;
    if (changes.length) {
      const values = changes.map(([key, value]) => encoded(key, value));
      const assignments = changes.map(([key], index) => `${key}=$${index + 2}`);
      account = (await client.query<Account>(
        `UPDATE users SET ${assignments.join(",")},updated_at=now() WHERE id=$1 RETURNING ${accountColumns}`,
        [userId, ...values]
      )).rows[0]!;
    }
    await client.query("COMMIT");
    return account;
  } catch (cause) {
    await client.query("ROLLBACK");
    const pgError = cause as {code?: string; constraint?: string};
    if (pgError.code === "23505" && pgError.constraint === "users_handle_key") {
      throw new ProfileInputError(409, "handle_taken", "Handle already taken", "handle");
    }
    if (pgError.code === "40001" || pgError.code === "40P01") {
      throw new ProfileInputError(409, "profile_conflict", "Profile changed concurrently");
    }
    throw cause;
  } finally { client.release(); }
}

export async function listProjects(db: RouteDatabase, userId: string): Promise<ProjectRow[]> {
  return (await db.query<ProjectRow>(
    `SELECT ${projectColumns} FROM projects WHERE user_id=$1 ORDER BY sort_order,id`, [userId]
  )).rows;
}
export async function createProject(db: RouteDatabase, userId: string, patch: Record<string, unknown>): Promise<ProjectRow> {
  const result = await db.query<ProjectRow>(
    `INSERT INTO projects(user_id,title,result,description,image_url,tags,repo_url,demo_url,sort_order)
     VALUES($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9) RETURNING ${projectColumns}`,
    [userId, patch.title, patch.result ?? null, patch.description ?? null, patch.image_url ?? null,
      JSON.stringify(patch.tags), patch.repo_url ?? null, patch.demo_url ?? null, patch.sort_order ?? 1]
  );
  return result.rows[0]!;
}
export async function updateProject(db: RouteDatabase, userId: string, projectId: string, patch: Record<string, unknown>): Promise<ProjectRow | null> {
  const changes = Object.entries(patch);
  if (!changes.length) {
    return (await db.query<ProjectRow>(`SELECT ${projectColumns} FROM projects WHERE id=$1 AND user_id=$2`, [projectId,userId])).rows[0] ?? null;
  }
  const assignments = changes.map(([key], index) => `${key}=$${index + 3}`);
  return (await db.query<ProjectRow>(
    `UPDATE projects SET ${assignments.join(",")},updated_at=now() WHERE id=$1 AND user_id=$2 RETURNING ${projectColumns}`,
    [projectId, userId, ...changes.map(([key,value]) => encoded(key,value))]
  )).rows[0] ?? null;
}
export async function deleteProject(db: RouteDatabase, userId: string, projectId: string): Promise<boolean> {
  return (await db.query("DELETE FROM projects WHERE id=$1 AND user_id=$2", [projectId,userId])).rowCount === 1;
}
