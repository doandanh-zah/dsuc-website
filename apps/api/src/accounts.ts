import type { Database } from "./db.ts";
import type { VerifiedIdentity } from "./identity.ts";

export type Account = {
  id: string; privy_did: string | null; email: string | null; handle: string | null;
  display_name: string | null; avatar_url: string | null;
  socials: Record<string, string | null> | null; solana_address: string | null;
  role: string; position: string | null; department: string | null;
  title: string | null; bio: string | null; skills: string[];
  show_wallet: boolean; member_number: number | null;
  status: string; lock_reason: string | null; created_at: Date | string;
};

export interface AccountStore {
  upsert(identity: VerifiedIdentity): Promise<Account>;
  find(did: string): Promise<Account | null>;
}

const fields = `id::text, privy_did, email, handle, display_name, avatar_url, socials,
  solana_address, role, position, department, title, bio, skills, show_wallet,
  member_number, status, lock_reason, created_at`;

export function createAccountStore(db: Database): AccountStore {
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
          const updated = (await client.query<Account>(
            `UPDATE users
             SET email = $2,
                 solana_address = $3,
                 updated_at = now()
             WHERE id = $1
             RETURNING ${fields}`,
            [existing.id, normalizedEmail, identity.embeddedSolanaAddress],
          )).rows[0];
          if (!updated) throw new Error("User provisioning failed");
          await client.query("COMMIT");
          return updated;
        }

        if (normalizedEmail) {
          const preprovisioned = (await client.query<Account>(
            `SELECT ${fields} FROM users WHERE privy_did IS NULL AND lower(email) = $1 FOR UPDATE`,
            [normalizedEmail],
          )).rows[0];
          if (preprovisioned) {
            const linked = (await client.query<Account>(
              `UPDATE users
               SET privy_did = $2,
                   email = $3,
                   solana_address = $4,
                   updated_at = now()
               WHERE id = $1 AND privy_did IS NULL
               RETURNING ${fields}`,
              [preprovisioned.id, identity.did, normalizedEmail, identity.embeddedSolanaAddress],
            )).rows[0];
            if (!linked) throw new Error("User provisioning failed");
            await client.query(
              `INSERT INTO audit_log(actor_source,actor_user_id,action,table_name,record_id,before,after,created_at)
               VALUES('system',NULL,'link_privy','users',$1,$2::jsonb,$3::jsonb,clock_timestamp())`,
              [
                linked.id,
                JSON.stringify({ privy_did: null, email: preprovisioned.email }),
                JSON.stringify({ privy_did: identity.did, email: normalizedEmail, source: "privy_first_login_link" }),
              ],
            );
            await client.query("COMMIT");
            return linked;
          }
        }

        const result = await client.query<Account>(
          `INSERT INTO users (privy_did,email,solana_address)
           VALUES ($1,$2,$3)
           ON CONFLICT (privy_did) DO UPDATE
             SET email = EXCLUDED.email,
                 solana_address = EXCLUDED.solana_address,
                 updated_at = now()
           RETURNING ${fields}`,
          [identity.did, normalizedEmail, identity.embeddedSolanaAddress],
        );
        const row = result.rows[0];
        if (!row) throw new Error("User provisioning failed");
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
      const result = await db.query<Account>(`SELECT ${fields} FROM users WHERE privy_did=$1`, [did]);
      return result.rows[0] ?? null;
    }
  };
}

const ADMIN_POSITIONS = new Set(["president", "vice_president", "corelead"]);
export function isAdmin(account: Pick<Account, "role" | "position">): boolean {
  return account.role === "member" && ADMIN_POSITIONS.has(account.position ?? "");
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
