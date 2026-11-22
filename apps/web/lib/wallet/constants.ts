// Mainnet constants for the user's embedded wallet (see docs/DECISIONS.md, 2026-11-17).

export type TokenSymbol = "SOL" | "USDC";

// Circle's native Solana mainnet mint: https://developers.circle.com/stablecoins/usdc-contract-addresses
export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

export const DECIMALS: Record<TokenSymbol, number> = { SOL: 9, USDC: 6 };

export const TOKEN_NAMES: Record<TokenSymbol, string> = { SOL: "Solana", USDC: "USD Coin" };

/** Base fee for one signature. The withdraw transaction has exactly one signer. */
export const BASE_FEE_LAMPORTS = 5_000n;

/** Rent-exempt minimum of a plain system account (0 bytes of data). */
export const RENT_EXEMPT_ACCOUNT_LAMPORTS = 890_880n;

/** Rent-exempt minimum of an SPL token account (165 bytes); paid when we create the recipient's ATA. */
export const TOKEN_ACCOUNT_RENT_LAMPORTS = 2_039_280n;

export const SOLANA_CHAIN = "solana:mainnet" as const;

const DEFAULT_RPC_URL = "https://api.mainnet-beta.solana.com";

/** Keyless public endpoint for the signing SDK. Drawer reads use the server-only proxy. */
export const SOLANA_RPC_URL = (process.env.NEXT_PUBLIC_SOLANA_RPC_URL ?? "").trim() || DEFAULT_RPC_URL;

/** WebSocket URL for the same RPC (https → wss), used by the login SDK's subscription client. */
export function rpcSubscriptionsUrl(httpUrl: string = SOLANA_RPC_URL): string {
  return httpUrl.replace(/^http(s?):\/\//i, (_, s: string) => `ws${s}://`);
}

export const SOLSCAN_TX_URL = (signature: string) => `https://solscan.io/tx/${encodeURIComponent(signature)}`;
export const SOLSCAN_ACCOUNT_URL = (address: string) => `https://solscan.io/account/${encodeURIComponent(address)}`;

/** Sample wallet used in mock + dev-login mode (Figma sample address). */
export const MOCK_WALLET_ADDRESS = "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU";
