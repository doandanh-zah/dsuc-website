// TEMPORARY types, written by hand while `contracts/openapi.yaml` is not ready.
// Replace them with types generated from the contract once Backend publishes it.

export type Role = "community" | "member" | "mentor";

/** Profile links: a URL or a bare handle, as the user typed them (validated in lib/profile). */
export type SocialLinks = {
  x?: string | null;
  github?: string | null;
  telegram?: string | null;
  website?: string | null;
};

export type Me = {
  id: string;
  privy_did: string;
  email?: string | null;
  handle?: string | null;
  display_name?: string | null;
  avatar_url?: string | null;
  /** Short bio, at most 160 characters. */
  bio?: string | null;
  /** Up to 10 skill tags. */
  skills?: string[] | null;
  socials?: SocialLinks | null;
  /** Show the Solana address on the public profile. */
  show_wallet?: boolean | null;
  solana_address?: string | null;
  role: Role;
  /** Only meaningful when role === "member": president, vice_president, corelead, ... */
  position?: string | null;
  department?: string | null;
  /** Club number shown as #001 on the member card (members and mentors). */
  member_number?: number | null;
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
