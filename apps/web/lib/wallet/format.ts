import { DECIMALS, type TokenSymbol } from "./constants";

// Amounts are kept as bigint base units (lamports, USDC micro-units) and formatted the
// vi-VN way: "," for decimals, "." for thousands ("1.234,50").

/** Minimum / maximum fraction digits per token: "0,052 SOL", "0,10 SOL", "25,00 USDC". */
const FRACTION: Record<TokenSymbol, { min: number; max: number }> = {
  SOL: { min: 2, max: 9 },
  USDC: { min: 2, max: 6 },
};

function groupThousands(int: string): string {
  return int.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

/**
 * Formats base units with `decimals` places. Extra digits beyond `maxFraction` are cut
 * (rounded down), so a balance is never shown larger than it is.
 */
export function formatUnits(amount: bigint, decimals: number, minFraction = 0, maxFraction = decimals): string {
  const negative = amount < 0n;
  const abs = negative ? -amount : amount;
  const base = 10n ** BigInt(decimals);
  const int = (abs / base).toString();
  let frac = (abs % base).toString().padStart(decimals, "0").slice(0, Math.min(maxFraction, decimals));
  frac = frac.replace(/0+$/, "");
  if (frac.length < minFraction) frac = frac.padEnd(minFraction, "0");
  const body = frac ? `${groupThousands(int)},${frac}` : groupThousands(int);
  return negative ? `-${body}` : body;
}

/** "0,052" for SOL, "25,00" for USDC. `maxFraction` shortens long balances in lists. */
export function formatToken(amount: bigint, token: TokenSymbol, maxFraction?: number): string {
  const { min, max } = FRACTION[token];
  const cap = maxFraction ?? max;
  return formatUnits(amount, DECIMALS[token], Math.min(min, cap), cap);
}

/** "$35,12". */
export function formatUsd(value: number): string {
  const fixed = Math.max(0, value).toFixed(2);
  const [int, frac] = fixed.split(".");
  return `$${groupThousands(int)},${frac}`;
}

/** USD value of base units at `price` dollars per whole token. */
export function usdValue(amount: bigint, token: TokenSymbol, price: number): number {
  return (Number(amount) / 10 ** DECIMALS[token]) * price;
}

export type ParsedAmount = { ok: true; value: bigint } | { ok: false; error: string };

/**
 * Parses what the user typed ("12", "12,5", "0.25") into base units. Either "," or "." is
 * accepted as the decimal mark; thousand separators are not (they would be ambiguous).
 */
export function parseAmount(input: string, token: TokenSymbol): ParsedAmount {
  const text = input.replace(/\s+/g, "").replace(",", ".");
  if (!text) return { ok: false, error: "Nhập số lượng muốn rút." };
  if (!/^(\d+(\.\d*)?|\.\d+)$/.test(text)) return { ok: false, error: "Số lượng không hợp lệ." };
  const decimals = DECIMALS[token];
  const [int, frac = ""] = text.split(".");
  if (frac.length > decimals) {
    return { ok: false, error: `${token} chỉ có tối đa ${decimals} chữ số sau dấu phẩy.` };
  }
  const value = BigInt(int || "0") * 10n ** BigInt(decimals) + BigInt(frac.padEnd(decimals, "0") || "0");
  if (value <= 0n) return { ok: false, error: "Số lượng phải lớn hơn 0." };
  return { ok: true, value };
}

/** Plain input text for an amount ("25", "0,051"), used by the Max button. */
export function amountInputText(amount: bigint, token: TokenSymbol): string {
  return formatUnits(amount, DECIMALS[token]).replace(/\./g, "");
}

/** "17.11.2026 · 12:41" in Vietnam time. */
export function formatDateTime(date: Date): string {
  const parts = new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("day")}.${get("month")}.${get("year")} · ${get("hour")}:${get("minute")}`;
}

/** "12.11" (day.month, Vietnam time), as in the activity list. */
export function formatShortDate(date: Date): string {
  const parts = new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("day")}.${get("month")}`;
}
