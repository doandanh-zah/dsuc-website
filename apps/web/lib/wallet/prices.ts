import type { TokenSymbol } from "./constants";

export type Prices = Record<TokenSymbol, number>;

// Public price endpoint, no key. If it fails or is rate limited the UI hides the ≈ $ lines.
const PRICE_URL = "https://api.coingecko.com/api/v3/simple/price?ids=solana,usd-coin&vs_currencies=usd";

export function parsePrices(body: unknown): Prices | null {
  const b = body as { solana?: { usd?: unknown }; "usd-coin"?: { usd?: unknown } } | null;
  const sol = b?.solana?.usd;
  const usdc = b?.["usd-coin"]?.usd;
  if (typeof sol !== "number" || typeof usdc !== "number" || !(sol > 0) || !(usdc > 0)) return null;
  return { SOL: sol, USDC: usdc };
}

let cache: { at: number; prices: Prices } | null = null;
const TTL_MS = 60_000;

export async function fetchPrices(): Promise<Prices | null> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.prices;
  try {
    const res = await fetch(PRICE_URL, { headers: { accept: "application/json" } });
    if (!res.ok) return null;
    const prices = parsePrices(await res.json());
    if (prices) cache = { at: Date.now(), prices };
    return prices;
  } catch {
    return null;
  }
}
