// Profile editing: the form model, its validation and the PATCH /me body.
// Contract: contracts/openapi.yaml, MePatch. PATCH /me takes any subset of
// { display_name, handle, department, bio, skills, socials, show_wallet, avatar_url, nft_avatar_url, nft_mint }
// and returns Me; 409 with code "handle_taken" when the handle belongs to someone else.

import { parseResolvedNft, validateHttpsImageUrl, type ResolvedNft } from "@/lib/admin/users";
import { apiFetch, type ApiFetch } from "@/lib/api/client";
import { ApiError } from "@/lib/api/errors";
import type { Me, MePatch, SocialLinks } from "@/lib/api/types";
import type { PublicDepartment } from "./public-departments";
import { socialUrl, type SocialKey } from "./links";

export const MY_NFT_RESOLVE_PATH = "/me/nft/resolve";
export const HANDLE_PATTERN = /^[a-z0-9_]{3,20}$/;
export const NFT_MINT_PATTERN = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export const BIO_MAX = 160;
export const SKILLS_MAX = 10;
export const SKILL_MAX_LENGTH = 30;
export const NAME_MAX = 60;

export const SOCIAL_FIELDS: { key: SocialKey; label: string; placeholder: string }[] = [
  { key: "x", label: "X", placeholder: "x.com/handle" },
  { key: "github", label: "GitHub", placeholder: "github.com/handle" },
  { key: "telegram", label: "Telegram", placeholder: "t.me/handle" },
  { key: "website", label: "Website", placeholder: "ten-ban.dev" },
];

export type ProfileForm = {
  avatar_url: string;
  nft_avatar_url: string;
  nft_mint: string;
  display_name: string;
  handle: string;
  department: string;
  bio: string;
  skills: string[];
  socials: Record<SocialKey, string>;
  show_wallet: boolean;
};

export type ProfileErrors = Partial<
  Record<
    | "avatar_url"
    | "nft_avatar_url"
    | "nft_mint"
    | "show_wallet"
    | "socials"
    | "display_name"
    | "handle"
    | "department"
    | "bio"
    | "skills"
    | SocialKey,
    string
  >
>;

export function formFromMe(me: Me | null): ProfileForm {
  return {
    avatar_url: me?.avatar_url ?? "",
    nft_avatar_url: me?.nft_avatar_url ?? "",
    nft_mint: me?.nft_mint ?? "",
    display_name: me?.display_name ?? "",
    handle: me?.handle ?? "",
    department: me?.department ?? "",
    bio: me?.bio ?? "",
    skills: me?.skills ?? [],
    socials: {
      x: me?.socials?.x ?? "",
      github: me?.socials?.github ?? "",
      telegram: me?.socials?.telegram ?? "",
      website: me?.socials?.website ?? "",
    },
    show_wallet: me?.show_wallet ?? false,
  };
}

export async function resolveMyNft(input: string, fetcher: ApiFetch = apiFetch): Promise<ResolvedNft> {
  const raw = await fetcher(MY_NFT_RESOLVE_PATH, {
    method: "POST",
    body: JSON.stringify({ input: input.trim() }),
  });
  const parsed = parseResolvedNft(raw);
  if (!parsed) throw new ApiError(502, "invalid_response", "Phản hồi NFT từ máy chủ không hợp lệ.");
  return parsed;
}

/** Lowercases and trims; does not otherwise change what the user typed. */
export function normalizeHandle(v: string): string {
  return v.trim().toLowerCase();
}

export function validateProfile(form: ProfileForm, departments: readonly PublicDepartment[] | null = null, initialDepartment: string = form.department): ProfileErrors {
  const errors: ProfileErrors = {};
  const name = form.display_name.trim();
  if (!name) errors.display_name = "Nhập họ và tên.";
  else if (name.length > NAME_MAX) errors.display_name = `Tối đa ${NAME_MAX} ký tự.`;

  const handle = normalizeHandle(form.handle);
  if (!handle) errors.handle = "Nhập handle.";
  else if (!HANDLE_PATTERN.test(handle)) errors.handle = "3–20 ký tự: chữ thường không dấu, số hoặc dấu gạch dưới.";

  if (departments !== null && form.department && form.department !== initialDepartment && !departments.some((d) => d.key === form.department)) errors.department = "Chọn một ban trong danh sách.";

  if ([...form.bio].length > BIO_MAX) errors.bio = `Tối đa ${BIO_MAX} ký tự.`;

  if (form.skills.length > SKILLS_MAX) errors.skills = `Tối đa ${SKILLS_MAX} kỹ năng.`;

  const nftUrlError = validateHttpsImageUrl(form.nft_avatar_url);
  if (nftUrlError) errors.nft_avatar_url = nftUrlError;

  const nftMint = form.nft_mint.trim();
  if (form.nft_avatar_url.trim() && nftMint && !NFT_MINT_PATTERN.test(nftMint)) {
    errors.nft_mint = "Địa chỉ mint Solana không hợp lệ.";
  }

  for (const { key, label } of SOCIAL_FIELDS) {
    const v = form.socials[key].trim();
    if (v && !socialUrl(key, v)) {
      errors[key] = key === "website" ? "Nhập một địa chỉ web, ví dụ ten-ban.dev." : `Nhập link ${label} hoặc handle.`;
    }
  }
  return errors;
}

/** Adds a skill typed by the user; returns the list unchanged when it is empty, a duplicate or over the limit. */
export function addSkill(skills: string[], raw: string): string[] {
  const skill = raw.trim().replace(/\s+/g, " ").slice(0, SKILL_MAX_LENGTH);
  if (!skill || skills.length >= SKILLS_MAX) return skills;
  if (skills.some((s) => s.toLocaleLowerCase("vi") === skill.toLocaleLowerCase("vi"))) return skills;
  return [...skills, skill];
}

const clean = (v: string) => v.trim() || null;

function socialsBody(form: ProfileForm): SocialLinks {
  return {
    x: clean(form.socials.x),
    github: clean(form.socials.github),
    telegram: clean(form.socials.telegram),
    website: clean(form.socials.website),
  };
}

/** The PATCH /me body: every editable field, trimmed, empty strings as null. */
export function patchBody(form: ProfileForm): MePatch {
  const nftAvatarUrl = clean(form.nft_avatar_url);
  return {
    avatar_url: clean(form.avatar_url),
    nft_avatar_url: nftAvatarUrl,
    nft_mint: nftAvatarUrl ? clean(form.nft_mint) : null,
    display_name: form.display_name.trim(),
    handle: normalizeHandle(form.handle),
    department: form.department || null,
    bio: clean(form.bio),
    skills: form.skills,
    socials: socialsBody(form),
    show_wallet: form.show_wallet,
  };
}

/** True when the form differs from what was loaded. */
export function isDirty(form: ProfileForm, initial: ProfileForm): boolean {
  return JSON.stringify(patchBody(form)) !== JSON.stringify(patchBody(initial));
}


/** Only known editable fields may receive server validation errors. */
export function profileErrorField(code: string, field?: unknown): keyof ProfileErrors | null {
  const allowed: readonly string[] = [
    "avatar_url",
    "nft_avatar_url",
    "nft_mint",
    "display_name",
    "handle",
    "department",
    "bio",
    "skills",
    "show_wallet",
    "socials",
    "x",
    "github",
    "telegram",
    "website",
  ];
  if (typeof field === "string") {
    if (allowed.includes(field)) return field as keyof ProfileErrors;
    const social = SOCIAL_FIELDS.find(({ key }) => field === `socials.${key}`);
    if (social) return social.key;
  }
  const fields: Record<string, keyof ProfileErrors> = {
    handle_taken: "handle",
    invalid_handle: "handle",
    invalid_display_name: "display_name",
    bio_too_long: "bio",
    skills_too_many: "skills",
    invalid_nft_avatar_url: "nft_avatar_url",
    invalid_nft_mint: "nft_mint",
  };
  return Object.hasOwn(fields, code) ? fields[code] : null;
}
