import type { RouteDatabase } from "./routes/types.ts";
import { createHash } from "node:crypto";
import type { PoolClient } from "pg";
import type { VerifiedIdentity } from "./identity.ts";

export type Account = {
  id: string; privy_did: string | null; email: string | null; handle: string | null;
  display_name: string | null; avatar_url: string | null;
  nft_avatar_url?: string | null; nft_mint?: string | null;
  socials: Record<string, string | null> | null; solana_address: string | null;
  role: string; position: string | null; department: string | null;
  title: string | null; bio: string | null; skills: string[];
  show_wallet: boolean; member_number: number | null;
  status: string; lock_reason: string | null; created_at: Date | string;
  last_seen_at?: Date | string | null;
  is_department_lead?: boolean;
};

export interface AccountStore {
  upsert(identity: VerifiedIdentity): Promise<Account>;
  find(did: string): Promise<Account | null>;
  touchLastSeen?(userId: string): Promise<void>;
}

const fields = `id::text, privy_did, email, handle, display_name, avatar_url, nft_avatar_url, nft_mint, socials,
  solana_address, role, position, department, title, bio, skills, show_wallet,
  member_number, status, lock_reason, created_at, last_seen_at`;
const selectFields = `${fields}, EXISTS (SELECT 1 FROM departments d WHERE d.lead_user_id = users.id) AS is_department_lead`;

async function attachDepartmentLead(client: PoolClient, account: Account): Promise<Account> {
  const row = (await client.query<{ is_department_lead: boolean }>(
    "SELECT EXISTS (SELECT 1 FROM departments WHERE lead_user_id = $1) AS is_department_lead",
    [account.id],
  )).rows[0];
  return { ...account, is_department_lead: Boolean(row?.is_department_lead) };
}

export function emailHandleBase(email: string): string {
  const local = email.slice(0, email.lastIndexOf("@"));
  return usernameHandleBase(local, "mail");
}

export function usernameHandleBase(username: string, fallback = "profile"): string {
  const normalized = username.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "");
  return (normalized.length < 3 ? `user_${normalized || fallback}` : normalized).slice(0, 20);
}

async function fillMissingProfile(client: PoolClient, account: Account, identity: VerifiedIdentity): Promise<Account> {
  if (account.status === "locked") return account;
  const displayName = account.display_name?.trim() ? account.display_name : identity.profile?.displayName ?? account.display_name;
  const avatarUrl = account.avatar_url?.trim() ? account.avatar_url : identity.profile?.avatarUrl ?? account.avatar_url;
  if (displayName !== account.display_name || avatarUrl !== account.avatar_url) {
    account = (await client.query<Account>(
      `UPDATE users SET display_name=$2,avatar_url=$3,updated_at=now() WHERE id=$1 RETURNING ${fields}`,
      [account.id, displayName, avatarUrl],
    )).rows[0]!;
  }
  const email = identity.email?.trim().toLowerCase() || null;
  if (account.handle?.trim() || (!email && !identity.profile?.username)) return account;
  const base = email ? emailHandleBase(email) : usernameHandleBase(identity.profile!.username!);
  const suffix = createHash("sha256").update(account.privy_did!).digest("hex").slice(0, 8);
  for (let attempt = 0; attempt < 100; attempt++) {
    const tail = attempt === 0 ? "" : `_${suffix}${attempt === 1 ? "" : `_${attempt}`}`;
    const handle = base.slice(0, 20 - tail.length) + tail;
    if (handle === "featured") continue;
    await client.query("SAVEPOINT first_handle");
    try {
      const updated = (await client.query<Account>(
        `UPDATE users SET handle=$2,updated_at=now() WHERE id=$1 RETURNING ${fields}`,
        [account.id, handle],
      )).rows[0]!;
      await client.query("RELEASE SAVEPOINT first_handle");
      return updated;
    } catch (error) {
      await client.query("ROLLBACK TO SAVEPOINT first_handle");
      await client.query("RELEASE SAVEPOINT first_handle");
      const pgError = error as { code?: string; constraint?: string };
      if (pgError.code !== "23505" || pgError.constraint !== "users_handle_key") throw error;
    }
  }
  // Preserve sign-in if the bounded namespace retry budget is exhausted.
  return account;
}

export function createAccountStore(db: RouteDatabase): AccountStore {
  return {
    async upsert(identity) {
      const normalizedEmail = identity.email ? identity.email.trim().toLowerCase() || null : null;
      const client = await db.connect();
      try {
        await client.query("BEGIN");
        await client.query("SET LOCAL lock_timeout='5s'");
        await client.query("SET LOCAL statement_timeout='10s'");
        // Lock in deterministic order (email then did) so concurrent first logins
        // for the same Privy identity or pre-provisioned email never race.
        if (normalizedEmail) {
          await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [`dsuc:user:email:${normalizedEmail}`]);
        }
        await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [`dsuc:user:did:${identity.did}`]);

        const existing = (await client.query<Account>(
          `SELECT ${fields} FROM users WHERE privy_did=$1 FOR UPDATE`,
          [identity.did],
        )).rows[0];
        if (existing) {
          let updated = (await client.query<Account>(
            `UPDATE users
             SET email = $2,
                 solana_address = $3,
                 last_seen_at = CASE WHEN status = 'locked' THEN last_seen_at ELSE now() END,
                 updated_at = now()
             WHERE id = $1
             RETURNING ${fields}`,
            [existing.id, normalizedEmail, identity.embeddedSolanaAddress],
          )).rows[0];
          if (!updated) throw new Error("User provisioning failed");
          updated = await fillMissingProfile(client, updated, identity);
          updated = await attachDepartmentLead(client, updated);
          await client.query("COMMIT");
          return updated;
        }

        if (normalizedEmail) {
          const preprovisioned = (await client.query<Account>(
            `SELECT ${fields} FROM users WHERE privy_did IS NULL AND lower(email) = $1 FOR UPDATE`,
            [normalizedEmail],
          )).rows[0];
          if (preprovisioned) {
            let linked = (await client.query<Account>(
              `UPDATE users
               SET privy_did = $2,
                   email = $3,
                   solana_address = $4,
                   last_seen_at = CASE WHEN status = 'locked' THEN last_seen_at ELSE now() END,
                   updated_at = now()
               WHERE id = $1 AND privy_did IS NULL
               RETURNING ${fields}`,
              [preprovisioned.id, identity.did, normalizedEmail, identity.embeddedSolanaAddress],
            )).rows[0];
            if (!linked) throw new Error("User provisioning failed");
            linked = await fillMissingProfile(client, linked, identity);
            linked = await attachDepartmentLead(client, linked);
            await client.query(
              `INSERT INTO audit_log(actor_source,actor_user_id,action,table_name,record_id,before,after,created_at)
               VALUES('system',NULL,'link_privy','users',$1,$2::jsonb,$3::jsonb,clock_timestamp())`,
              [
                linked.id,
                JSON.stringify({ privy_did: null, email: preprovisioned.email, handle: preprovisioned.handle }),
                JSON.stringify({ privy_did: identity.did, email: normalizedEmail, handle: linked.handle, source: "privy_first_login_link" }),
              ],
            );
            await client.query("COMMIT");
            return linked;
          }
        }

        const result = await client.query<Account>(
          `INSERT INTO users (privy_did,email,solana_address,last_seen_at)
           VALUES ($1,$2,$3,now())
           ON CONFLICT (privy_did) DO UPDATE
             SET email = EXCLUDED.email,
                 solana_address = EXCLUDED.solana_address,
                 last_seen_at = CASE WHEN users.status = 'locked' THEN users.last_seen_at ELSE now() END,
                 updated_at = now()
           RETURNING ${fields}`,
          [identity.did, normalizedEmail, identity.embeddedSolanaAddress],
        );
        let row = result.rows[0];
        if (!row) throw new Error("User provisioning failed");
        row = await fillMissingProfile(client, row, identity);
        row = await attachDepartmentLead(client, row);
        await client.query("COMMIT");
        return row;
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    },
    async find(did) {
      const result = await db.query<Account>(`SELECT ${selectFields} FROM users WHERE privy_did=$1`, [did]);
      return result.rows[0] ?? null;
    },
    async touchLastSeen(userId) {
      await db.query(
        `UPDATE users
         SET last_seen_at = now()
         WHERE id = $1
           AND status = 'active'
           AND (last_seen_at IS NULL OR last_seen_at < now() - interval '5 minutes')`,
        [userId],
      );
    }
  };
}

export const CORE_ADMIN_POSITIONS = new Set(["president", "vice_president", "corelead"]);
export const ADMIN_POSITIONS = new Set(["president", "vice_president", "corelead", "media_lead"]);

export function isCoreAdminPosition(position: string | null | undefined): boolean {
  return CORE_ADMIN_POSITIONS.has(position ?? "");
}

export function isAdmin(
  account: Pick<Account, "role" | "position" | "is_department_lead"> & { status?: string },
): boolean {
  if (account.status !== undefined && account.status !== "active") return false;
  return account.role === "member" && (
    ADMIN_POSITIONS.has(account.position ?? "") || Boolean(account.is_department_lead)
  );
}

export function toMe(account: Account) {
  const socials = account.socials;
  return {
    id: account.id,
    privy_did: account.privy_did,
    email: account.email,
    handle: account.handle,
    display_name: account.display_name,
    avatar_url: account.avatar_url,
    nft_avatar_url: account.nft_avatar_url ?? null,
    nft_mint: account.nft_mint ?? null,
    socials: socials ? {
      x: socials.x ?? null,
      github: socials.github ?? null,
      telegram: socials.telegram ?? null,
      website: socials.website ?? null
    } : null,
    solana_address: account.solana_address,
    role: account.role,
    position: account.position,
    department: account.department,
    title: account.title,
    bio: account.bio,
    skills: Array.isArray(account.skills) ? account.skills : [],
    show_wallet: account.show_wallet,
    member_number: account.member_number,
    created_at: new Date(account.created_at).toISOString(),
    status: account.status,
    lock_reason: account.lock_reason
  };
}
