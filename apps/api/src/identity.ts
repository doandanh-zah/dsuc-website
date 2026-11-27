import { InvalidAuthTokenError, PrivyClient, type LinkedAccount } from "@privy-io/node";
import { validateMePatch } from "./features/profile/validation.ts";

export type VerifiedProfile = {
  displayName: string | null;
  avatarUrl: string | null;
  username: string | null;
};

export type VerifiedIdentity = {
  did: string;
  email: string | null;
  embeddedSolanaAddress: string | null;
  frozen: boolean;
  profile?: VerifiedProfile;
};

export interface IdentityVerifier {
  verify(accessToken: string): Promise<VerifiedIdentity>;
}

export class InvalidSessionError extends Error {}
export class IdentityServiceError extends Error {}

function orderedAccounts(accounts: LinkedAccount[], priority: string[]) {
  return accounts.filter(a => priority.includes(a.type))
    .sort((a, b) => priority.indexOf(a.type) - priority.indexOf(b.type) ||
      String("subject" in a ? a.subject : "address" in a ? a.address : "").localeCompare(
        String("subject" in b ? b.subject : "address" in b ? b.address : ""), "en"));
}

export function getEmail(accounts: LinkedAccount[]): string | null {
  for (const account of orderedAccounts(accounts, ["email", "google_oauth", "github_oauth", "twitter_oauth"])) {
    if ((account.type === "email" || account.type === "google_oauth" ||
         account.type === "github_oauth" || account.type === "twitter_oauth") &&
        "email" in account && typeof account.email === "string" && account.email.length) {
      return account.email.toLowerCase();
    }
    if (account.type === "email" && typeof account.address === "string") {
      return account.address.toLowerCase();
    }
  }
  return null;
}

/** Input comes exclusively from the authenticated Privy user lookup. */
export function getVerifiedProfile(accounts: LinkedAccount[]): VerifiedProfile {
  const providers = orderedAccounts(accounts, ["google_oauth", "github_oauth", "twitter_oauth"]);
  const profile: VerifiedProfile = { displayName: null, avatarUrl: null, username: null };
  for (const account of providers) {
    const data = account as unknown as Record<string, unknown>;
    if (!profile.displayName && typeof data.name === "string") {
      try { profile.displayName = validateMePatch({ display_name: data.name }).display_name as string; } catch { /* Ignore unusable provider metadata. */ }
    }
    if (!profile.avatarUrl && typeof data.profile_picture_url === "string") {
      try { profile.avatarUrl = validateMePatch({ avatar_url: data.profile_picture_url }).avatar_url as string; } catch { /* Ignore unusable provider metadata. */ }
    }
    if (!profile.username && typeof data.username === "string" && data.username.trim())
      profile.username = data.username.trim();
  }
  return profile;
}

export function getEmbeddedSolanaAddress(accounts: LinkedAccount[]): string | null {
  const embedded = accounts.filter((account): account is Extract<LinkedAccount, {type: "wallet"; chain_type: "solana"; connector_type: "embedded"}> =>
    account.type === "wallet" &&
    account.chain_type === "solana" &&
    "wallet_client_type" in account && account.wallet_client_type === "privy" &&
    "connector_type" in account && account.connector_type === "embedded" &&
    typeof account.address === "string" && account.address.length > 0
  );
  if (!embedded.length) return null;
  embedded.sort((a, b) =>
    ("wallet_index" in a && typeof a.wallet_index === "number" ? a.wallet_index : 999) -
    ("wallet_index" in b && typeof b.wallet_index === "number" ? b.wallet_index : 999)
  );
  return embedded[0]?.address ?? null;
}

/**
 * The API gets ONLY the bearer token from the browser. Privy verifies the
 * JWT signature/issuer/audience/expiry and supplies linked accounts from
 * its authenticated server-side API, never from a browser identity payload.
 */
export function createPrivyIdentityVerifier(config: { appId: string; appSecret: string }): IdentityVerifier {
  if (!config.appId || !config.appSecret) throw new Error("Privy server configuration is missing");
  const client = new PrivyClient({ appId: config.appId, appSecret: config.appSecret, timeout: 8000 });
  return {
    async verify(accessToken) {
      let userId: string;
      try {
        const verified = await client.utils().auth().verifyAccessToken(accessToken);
        if (verified.app_id !== config.appId ||
            !verified.user_id.startsWith("did:privy:") ||
            verified.expiration <= Math.floor(Date.now() / 1000)) {
          throw new InvalidSessionError("Invalid access token");
        }
        userId = verified.user_id;
      } catch (error) {
        if (error instanceof InvalidSessionError || error instanceof InvalidAuthTokenError) {
          throw new InvalidSessionError("Invalid access token");
        }
        throw new IdentityServiceError("Identity verification unavailable");
      }
      try {
        // _get performs an authenticated server-side Privy users/{id} lookup.
        const user = await client.users()._get(userId);
        if (user.id !== userId || !Array.isArray(user.linked_accounts)) {
          throw new IdentityServiceError("User identity could not be verified");
        }
        return {
          did: userId,
          email: getEmail(user.linked_accounts),
          embeddedSolanaAddress: getEmbeddedSolanaAddress(user.linked_accounts),
          frozen: "frozen_at" in user && typeof user.frozen_at === "number" && user.frozen_at > 0,
          profile: getVerifiedProfile(user.linked_accounts)
        };
      } catch {
        throw new IdentityServiceError("Identity lookup unavailable");
      }
    }
  };
}
