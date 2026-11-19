import { InvalidAuthTokenError, PrivyClient, type LinkedAccount } from "@privy-io/node";

export type VerifiedIdentity = {
  did: string;
  email: string | null;
  embeddedSolanaAddress: string | null;
  frozen: boolean;
};

export interface IdentityVerifier {
  verify(accessToken: string): Promise<VerifiedIdentity>;
}

export class InvalidSessionError extends Error {}
export class IdentityServiceError extends Error {}

function getEmail(accounts: LinkedAccount[]): string | null {
  for (const account of accounts) {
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
          frozen: "frozen_at" in user && typeof user.frozen_at === "number" && user.frozen_at > 0
        };
      } catch {
        throw new IdentityServiceError("Identity lookup unavailable");
      }
    }
  };
}
