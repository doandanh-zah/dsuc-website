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

// Homepage content managed by the board in Admin · "Nội dung trang chủ".
// Tentative contract for GET /public/stats and GET /public/partners (docs/DECISIONS.md, 2026-11-16).

export type SiteStat = {
  id: string;
  /** Shown as typed in Admin, e.g. "120+". */
  value: string;
  label_vi: string;
  label_en: string;
  sort_order: number;
  visible: boolean;
};

export type Partner = {
  id: string;
  name: string;
  logo_url: string;
  url: string;
  sort_order: number;
  visible: boolean;
};
