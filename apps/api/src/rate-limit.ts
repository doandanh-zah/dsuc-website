import { createHmac, randomBytes } from "node:crypto";

export type RateGroup = "public" | "auth" | "protected" | "account" | "expensive";
export interface RateLimitOptions {
  now?: () => number;
  windowMs?: number;
  maxEntries?: number;
  limits?: Partial<Record<RateGroup, number>>;
}

/**
 * Per-instance, fixed-window staging limits. No distributed guarantee: restarting
 * clears state. Transport keys use the socket peer only; proxy/NAT clients share
 * that coarse budget. Forwarded headers are deliberately untrusted. Verified
 * account budgets remain independent behind a proxy. Before production, verify
 * the ingress chain and a shared limiter; never enable arbitrary XFF trust.
 * Keys are instance-salted HMACs, never raw addresses, DIDs or bearer tokens.
 */
export function createRateLimiter(options: RateLimitOptions = {}) {
  const limits = { public: 600, auth: 300, protected: 600, account: 120, expensive: 30, ...options.limits };
  const windowMs = options.windowMs ?? 60_000;
  const maxEntries = options.maxEntries ?? 10_000;
  for (const value of [windowMs, maxEntries, ...Object.values(limits)]) {
    if (!Number.isSafeInteger(value) || value < 1) throw new Error("Invalid rate-limit configuration");
  }
  const now = options.now ?? Date.now;
  const salt = randomBytes(32);
  const buckets = new Map<string, { count: number; expires: number }>();
  let lastNow = 0;
  return {
    take(group: RateGroup, subject: string): number | null {
      const time = now();
      if (!Number.isFinite(time)) throw new Error("Invalid rate-limit clock");
      const current = lastNow = Math.max(lastNow, time);
      const key = createHmac("sha256", salt).update(group).update("\0").update(subject).digest("hex");
      let bucket = buckets.get(key);
      if (bucket && bucket.expires <= current) { buckets.delete(key); bucket = undefined; }
      if (!bucket) {
        if (buckets.size >= maxEntries) {
          for (const [oldKey, old] of buckets) if (old.expires <= current) buckets.delete(oldKey);
          // Do not evict active keys: eviction would let rotating identities bypass limits.
          if (buckets.size >= maxEntries) return Math.max(1, Math.ceil(windowMs / 1000));
        }
        bucket = { count: 0, expires: current + windowMs };
        buckets.set(key, bucket);
      }
      if (bucket.count >= limits[group]) return Math.max(1, Math.ceil((bucket.expires - current) / 1000));
      bucket.count++;
      return null;
    }
  };
}
