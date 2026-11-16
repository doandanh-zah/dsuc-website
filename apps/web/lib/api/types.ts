// TEMPORARY types, written by hand while `contracts/openapi.yaml` is not ready.
// Replace them with types generated from the contract once Backend publishes it.

export type Role = "community" | "member" | "mentor";

export type Me = {
  id: string;
  privy_did: string;
  email?: string | null;
  handle?: string | null;
  display_name?: string | null;
  avatar_url?: string | null;
  socials?: Record<string, string> | null;
  solana_address?: string | null;
  role: Role;
  /** Only meaningful when role === "member": president, vice_president, corelead, ... */
  position?: string | null;
  department?: string | null;
  created_at: string;
};
