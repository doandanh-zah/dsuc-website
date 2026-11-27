import type { Me, MePatch } from "@/lib/api/types";
import { HANDLE_PATTERN, NAME_MAX, normalizeHandle } from "./profile";

export type CompletionField = "display_name" | "handle" | "avatar_url";
export type CompletionForm = Record<CompletionField, string>;
export type CompletionIssue = "required" | "invalid" | "too_long";
export type CompletionErrors = Partial<Record<CompletionField, CompletionIssue>>;
export type CompletionPatch = Required<Pick<MePatch, CompletionField>> & CompletionForm;

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validName(value: string): boolean {
  for (let index = 0; index < value.length; index++) {
    const unit = value.charCodeAt(index);
    if (unit === 0 || (unit >= 0xdc00 && unit <= 0xdfff)) return false;
    if (unit >= 0xd800 && unit <= 0xdbff) {
      const next = value.charCodeAt(++index);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return false;
    }
  }
  return true;
}

/** An uploaded or provider-supplied image must be an absolute HTTP(S) URL. */
export function completionAvatarUrl(value: string): string | null {
  try {
    const url = new URL(value.trim());
    if (!["http:", "https:"].includes(url.protocol) || !url.hostname || url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function completionForm(profile: unknown): CompletionForm {
  const source = record(profile) ? profile : {};
  return {
    display_name: typeof source.display_name === "string" ? source.display_name : "",
    handle: typeof source.handle === "string" ? source.handle : "",
    avatar_url: typeof source.avatar_url === "string" ? source.avatar_url : "",
  };
}

export function validateCompletion(form: CompletionForm): CompletionErrors {
  const errors: CompletionErrors = {};
  const name = form.display_name.trim();
  if (!name) errors.display_name = "required";
  else if (!validName(name)) errors.display_name = "invalid";
  else if ([...name].length > NAME_MAX) errors.display_name = "too_long";

  const handle = normalizeHandle(form.handle);
  if (!handle) errors.handle = "required";
  else if (!HANDLE_PATTERN.test(handle) || handle === "featured") errors.handle = "invalid";

  if (!form.avatar_url.trim()) errors.avatar_url = "required";
  else if (!completionAvatarUrl(form.avatar_url)) errors.avatar_url = "invalid";
  return errors;
}

/** Existing incomplete accounts use the same policy as newly created accounts. */
export function isProfileComplete(profile: unknown): boolean {
  if (!record(profile)) return false;
  const form = completionForm(profile);
  if (Object.keys(validateCompletion(form)).length > 0) return false;
  // Saved handles are canonical; do not accept normalization only available in a draft.
  return form.handle === normalizeHandle(form.handle);
}

/** Completion never writes optional profile, membership, or authentication fields. */
export function completionPatch(form: CompletionForm): CompletionPatch {
  return {
    display_name: form.display_name.trim(),
    handle: normalizeHandle(form.handle),
    avatar_url: completionAvatarUrl(form.avatar_url) ?? form.avatar_url.trim(),
  };
}

/** A successful HTTP status alone must not unlock an incomplete or different account. */
export function confirmsProfileCompletion(
  response: unknown,
  account: Pick<Me, "id" | "privy_did">,
  submitted: CompletionPatch,
): boolean {
  if (!record(response) || typeof account.id !== "string" || !account.id.trim() || typeof account.privy_did !== "string" || !account.privy_did) return false;
  if (response.id !== account.id || response.privy_did !== account.privy_did || !isProfileComplete(response)) return false;
  return response.display_name === submitted.display_name &&
    response.handle === submitted.handle && response.avatar_url === submitted.avatar_url;
}
