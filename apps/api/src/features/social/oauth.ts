import { createHash, randomBytes } from "node:crypto";
import type { Account } from "../../accounts.ts";
import type { RouteDatabase } from "../../routes/types.ts";
import { object, text } from "../admin-users/common.ts";
import { isSocialApprover, toPersonRef } from "./permissions.ts";
import {
  encryptChannelCredentials,
  signOAuthState,
  verifyOAuthState,
  type StoredChannelCredentials,
} from "./crypto.ts";
import { CHANNEL_LABELS, SocialInputError, type SocialChannelKey } from "./validation.ts";
import { loadSocialWorkspace } from "./workspace.ts";

interface OAuthProviderSpec {
  authorizeUrl: string;
  tokenUrl: string;
  scopes: string[];
  envPrefix: string;
  usesBasicAuth?: boolean;
}

const PROVIDERS: Record<SocialChannelKey, OAuthProviderSpec> = {
  x: {
    authorizeUrl: "https://x.com/i/oauth2/authorize",
    tokenUrl: "https://api.x.com/2/oauth2/token",
    scopes: ["tweet.read", "tweet.write", "users.read", "offline.access"],
    envPrefix: "SOCIAL_OAUTH_X",
    usesBasicAuth: true,
  },
  facebook: {
    authorizeUrl: "https://www.facebook.com/v21.0/dialog/oauth",
    tokenUrl: "https://graph.facebook.com/v21.0/oauth/access_token",
    scopes: ["pages_manage_posts", "pages_read_engagement", "pages_show_list"],
    envPrefix: "SOCIAL_OAUTH_FACEBOOK",
  },
  instagram: {
    authorizeUrl: "https://www.facebook.com/v21.0/dialog/oauth",
    tokenUrl: "https://graph.facebook.com/v21.0/oauth/access_token",
    scopes: ["instagram_basic", "instagram_content_publish", "pages_show_list"],
    envPrefix: "SOCIAL_OAUTH_FACEBOOK",
  },
  linkedin: {
    authorizeUrl: "https://www.linkedin.com/oauth/v2/authorization",
    tokenUrl: "https://www.linkedin.com/oauth/v2/accessToken",
    scopes: ["openid", "profile", "w_member_social"],
    envPrefix: "SOCIAL_OAUTH_LINKEDIN",
  },
  tiktok: {
    authorizeUrl: "https://www.tiktok.com/v2/auth/authorize/",
    tokenUrl: "https://open.tiktokapis.com/v2/oauth/token/",
    scopes: ["user.info.basic", "video.publish"],
    envPrefix: "SOCIAL_OAUTH_TIKTOK",
  },
  threads: {
    authorizeUrl: "https://threads.net/oauth/authorize",
    tokenUrl: "https://graph.threads.net/oauth/access_token",
    scopes: ["threads_basic", "threads_content_publish"],
    envPrefix: "SOCIAL_OAUTH_THREADS",
  },
};

export interface OAuthTokenExchangeResult {
  access_token: string;
  refresh_token?: string | null;
  token_type?: string | null;
  scope?: string | null;
  expires_in?: number | null;
  account_id?: string | null;
  account_name?: string | null;
}

export type OAuthExchanger = (params: {
  channel: SocialChannelKey;
  code: string;
  codeVerifier: string;
  redirectUri: string;
  clientId: string;
  clientSecret: string;
  spec: OAuthProviderSpec;
}) => Promise<OAuthTokenExchangeResult>;

const defaultExchanger: OAuthExchanger = async ({ code, codeVerifier, redirectUri, clientId, clientSecret, spec }) => {
  const form = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri,
    code_verifier: codeVerifier,
  });
  const headers: Record<string, string> = {
    "content-type": "application/x-www-form-urlencoded",
    accept: "application/json",
  };
  if (spec.usesBasicAuth) {
    headers.authorization = `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`;
  } else {
    form.set("client_id", clientId);
    form.set("client_secret", clientSecret);
  }
  let res: Response;
  try {
    res = await fetch(spec.tokenUrl, {
      method: "POST",
      headers,
      body: form.toString(),
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new SocialInputError(502, "oauth_exchange_failed", "Không kết nối được máy chủ OAuth của nền tảng.");
  }
  if (!res.ok) {
    throw new SocialInputError(502, "oauth_exchange_failed", `Nền tảng OAuth từ chối mã xác thực (HTTP ${res.status}).`);
  }
  const data = (await res.json()) as Record<string, unknown>;
  if (typeof data.access_token !== "string" || !data.access_token) {
    throw new SocialInputError(502, "oauth_exchange_failed", "Phản hồi OAuth thiếu access_token.");
  }
  return {
    access_token: data.access_token,
    refresh_token: typeof data.refresh_token === "string" ? data.refresh_token : null,
    token_type: typeof data.token_type === "string" ? data.token_type : "Bearer",
    scope: typeof data.scope === "string" ? data.scope : null,
    expires_in: typeof data.expires_in === "number" ? data.expires_in : null,
  };
};

let activeExchanger: OAuthExchanger = defaultExchanger;
export function setSocialOAuthExchanger(exchanger: OAuthExchanger | null) {
  activeExchanger = exchanger ?? defaultExchanger;
}

function readProviderCredentials(channel: SocialChannelKey) {
  const spec = PROVIDERS[channel];
  const clientId = process.env[`${spec.envPrefix}_CLIENT_ID`]?.trim() ?? "";
  const clientSecret = process.env[`${spec.envPrefix}_CLIENT_SECRET`]?.trim() ?? "";
  if (!clientId || !clientSecret) {
    throw new SocialInputError(
      503,
      "oauth_not_configured",
      `Chưa cấu hình ${spec.envPrefix}_CLIENT_ID / ${spec.envPrefix}_CLIENT_SECRET trên máy chủ.`,
    );
  }
  return { spec, clientId, clientSecret };
}

function defaultRedirectUri(channel: SocialChannelKey): string {
  const base = (process.env.SOCIAL_APP_URL?.trim() || "https://social.dsuc.website").replace(/\/+$/, "");
  return `${base}/channels/${channel}/callback`;
}

export async function startChannelOAuth(
  account: Account,
  channel: SocialChannelKey,
  raw: unknown,
) {
  if (!isSocialApprover(account)) {
    throw new SocialInputError(403, "approver_only", "Chỉ Ban chủ nhiệm hoặc Trưởng ban Media mới được kết nối kênh.");
  }
  const { spec, clientId } = readProviderCredentials(channel);
  const body = raw === undefined || raw === null ? {} : object(raw, ["redirect_uri"]);
  const redirectUri = typeof body.redirect_uri === "string" && body.redirect_uri.trim()
    ? text(body.redirect_uri, "redirect_uri", 512, false, true)!
    : defaultRedirectUri(channel);
  if (!/^https:\/\/[a-z0-9.-]+/i.test(redirectUri) && !/^http:\/\/localhost(?::\d+)?\//i.test(redirectUri)) {
    throw new SocialInputError(422, "invalid_field", "redirect_uri must be https (or localhost)", "redirect_uri");
  }

  const codeVerifier = randomBytes(32).toString("base64url");
  const codeChallenge = createHash("sha256").update(codeVerifier).digest("base64url");
  const exp = Date.now() + 10 * 60 * 1000;
  const state = signOAuthState({
    channel,
    actor_id: account.id,
    code_verifier: codeVerifier,
    redirect_uri: redirectUri,
    exp,
  });

  const url = new URL(spec.authorizeUrl);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("scope", spec.scopes.join(" "));
  url.searchParams.set("state", state);
  url.searchParams.set("code_challenge", codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");

  return {
    channel,
    authorize_url: url.toString(),
    state,
    expires_at: new Date(exp).toISOString(),
  };
}

export async function completeChannelOAuth(
  db: RouteDatabase,
  account: Account,
  channel: SocialChannelKey,
  raw: unknown,
) {
  if (!isSocialApprover(account)) {
    throw new SocialInputError(403, "approver_only", "Chỉ Ban chủ nhiệm hoặc Trưởng ban Media mới được kết nối kênh.");
  }
  const body = object(raw, ["code", "state", "account_name"], ["code", "state"]);
  const code = text(body.code, "code", 2048, false, true)!;
  const stateRaw = text(body.state, "state", 4096, false, true)!;
  const explicitAccountName = body.account_name !== undefined && body.account_name !== null
    ? text(body.account_name, "account_name", 160, false, false)
    : null;

  const parsedState = verifyOAuthState(stateRaw);
  if (parsedState.channel !== channel || parsedState.actor_id !== account.id) {
    throw new SocialInputError(422, "invalid_oauth_state", "OAuth state does not match channel or actor", "state");
  }

  const { spec, clientId, clientSecret } = readProviderCredentials(channel);
  const tokenRes = await activeExchanger({
    channel,
    code,
    codeVerifier: parsedState.code_verifier,
    redirectUri: parsedState.redirect_uri,
    clientId,
    clientSecret,
    spec,
  });

  const now = new Date();
  const expiresAt = tokenRes.expires_in && tokenRes.expires_in > 0
    ? new Date(now.getTime() + tokenRes.expires_in * 1000)
    : null;
  const creds: StoredChannelCredentials = {
    access_token: tokenRes.access_token,
    refresh_token: tokenRes.refresh_token ?? null,
    token_type: tokenRes.token_type ?? "Bearer",
    scope: tokenRes.scope ?? null,
    account_id: tokenRes.account_id ?? null,
    account_name: explicitAccountName || tokenRes.account_name || `@dsuc_${channel}`,
    obtained_at: now.toISOString(),
    expires_at: expiresAt ? expiresAt.toISOString() : null,
  };
  const encrypted = encryptChannelCredentials(channel, creds);
  const actor = toPersonRef(account);
  const daysLeft = expiresAt ? Math.max(1, Math.round((expiresAt.getTime() - now.getTime()) / (86400 * 1000))) : null;
  const tokenLabel = daysLeft ? `Còn ${daysLeft} ngày · OAuth mã hóa` : "OAuth mã hóa · Không hết hạn";

  const client = await db.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL lock_timeout='5s'");
    await client.query("SET LOCAL statement_timeout='10s'");

    await client.query(
      `UPDATE social_channels
       SET account_name = $2, account_subtitle = $3, status = 'connected',
           token_label = $4, token_tone = 'normal', token_expires_at = $5,
           encrypted_credentials = $6, revoked_at = NULL, updated_by = $7, updated_at = now()
       WHERE key = $1`,
      [channel, creds.account_name, `OAuth bởi ${actor.name}`, tokenLabel, expiresAt, encrypted, account.id],
    );

    await client.query(
      `UPDATE social_agents
       SET channels = CASE WHEN $1 = ANY(channels) THEN channels ELSE array_append(channels, $1) END,
           updated_at = now()
       WHERE id = 'publisher'`,
      [channel],
    );

    const recovered = (await client.query<{ id: string }>(
      `UPDATE social_posts
       SET status = 'scheduled', error_message = NULL, updated_at = now()
       WHERE status = 'failed' AND $1 = ANY(channels)
       RETURNING id::text`,
      [channel],
    )).rows;
    for (const row of recovered) {
      await client.query(
        "INSERT INTO social_post_history (post_id, kind, text) VALUES ($1, 'agent', $2)",
        [row.id, `${CHANNEL_LABELS[channel]} đã xác thực OAuth · xếp hàng đăng lại`],
      );
    }

    await client.query(
      `INSERT INTO audit_log(actor_source, actor_user_id, action, table_name, record_id, before, after, created_at)
       VALUES ('user', $1, 'social_channel_oauth_connect', 'social_channels', $2, NULL, $3::jsonb, clock_timestamp())`,
      [
        account.id,
        channel,
        JSON.stringify({
          account_name: creds.account_name,
          has_refresh_token: Boolean(creds.refresh_token),
          expires_at: creds.expires_at,
          encrypted: true,
        }),
      ],
    );

    const ws = await loadSocialWorkspace(client);
    await client.query("COMMIT");
    return ws;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
