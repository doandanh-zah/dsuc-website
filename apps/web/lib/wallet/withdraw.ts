import { isAddress } from "@solana/kit";
import {
  BASE_FEE_LAMPORTS,
  RENT_EXEMPT_ACCOUNT_LAMPORTS,
  TOKEN_ACCOUNT_RENT_LAMPORTS,
  type TokenSymbol,
} from "./constants";
import { formatToken } from "./format";

// Pure rules for the withdraw flow: recipient address, fees and the largest amount allowed.

export type RecipientCheck = { ok: true; address: string } | { ok: false; error: string };

const ETH_ADDRESS = /^0x[0-9a-fA-F]{40}$/;

export function validateRecipient(input: string, ownAddress: string | null): RecipientCheck {
  const value = input.trim();
  if (!value) return { ok: false, error: "Nhập địa chỉ ví nhận." };
  if (ETH_ADDRESS.test(value)) {
    return { ok: false, error: "Không phải địa chỉ Solana hợp lệ (có vẻ là địa chỉ Ethereum)." };
  }
  if (!isAddress(value)) return { ok: false, error: "Không phải địa chỉ Solana hợp lệ." };
  if (ownAddress && value === ownAddress) {
    return { ok: false, error: "Đây là địa chỉ ví nhúng của chính bạn. Hãy nhập một ví khác." };
  }
  return { ok: true, address: value };
}

export type Balances = {
  /** Lamports. */
  sol: bigint;
  /** USDC base units (6 decimals). 0 when the wallet has no USDC token account yet. */
  usdc: bigint;
};

/** What we know about the recipient before building the transaction. */
export type RecipientInfo = {
  /** The address already holds lamports (a SOL transfer below rent-exempt minimum would fail otherwise). */
  exists: boolean;
  /** The recipient already has a USDC associated token account. */
  hasUsdcAccount: boolean;
  /** Program that owns the recipient account (null when it does not exist yet). */
  owner?: string | null;
  /** The address is a deployed program. */
  executable?: boolean;
  /** Not a point on ed25519: a program-derived address, no private key can sign for it. */
  offCurve?: boolean;
};

export const TOKEN_PROGRAMS = [
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
  "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",
];

export type RecipientProblem = { error: string } | { warning: string } | null;

/**
 * Blocks recipients that are not wallets: a token account or mint (owned by a token
 * program; USDC sent there would land in an account nobody controls) or a program.
 * An off-curve address that does not exist yet is allowed for USDC only after the user
 * confirms the warning.
 */
export function recipientProblem(token: TokenSymbol, info: RecipientInfo): RecipientProblem {
  if (info.executable) {
    return { error: "Đây là địa chỉ chương trình (program), không phải ví. Hãy nhập địa chỉ ví Solana của người nhận." };
  }
  if (info.exists && info.owner && TOKEN_PROGRAMS.includes(info.owner)) {
    return {
      error: "Đây là địa chỉ tài khoản token, không phải địa chỉ ví. Hãy nhập địa chỉ ví Solana của người nhận.",
    };
  }
  if (token === "USDC" && info.offCurve && !info.exists) {
    return {
      warning:
        "Địa chỉ này không phải ví thông thường (không có khoá riêng, thường là địa chỉ do chương trình tạo). Chỉ tiếp tục nếu bạn chắc người nhận dùng được địa chỉ này.",
    };
  }
  return null;
}

export type FeePlan = {
  /** Network fee in lamports (one signature). */
  networkFee: bigint;
  /** Rent for the recipient's USDC account when we create it (0 otherwise), paid by the sender. */
  accountRent: bigint;
  /** Total lamports the sender spends on top of a SOL amount. */
  totalSolCost: bigint;
};

export function feePlan(token: TokenSymbol, recipient: RecipientInfo): FeePlan {
  const accountRent = token === "USDC" && !recipient.hasUsdcAccount ? TOKEN_ACCOUNT_RENT_LAMPORTS : 0n;
  return { networkFee: BASE_FEE_LAMPORTS, accountRent, totalSolCost: BASE_FEE_LAMPORTS + accountRent };
}

/**
 * Largest amount that can be sent. SOL keeps back the fee plus the wallet's own rent-exempt
 * minimum, so the embedded wallet never ends up in a state the network rejects.
 */
export function maxWithdrawable(token: TokenSymbol, balances: Balances, recipient: RecipientInfo): bigint {
  if (token === "USDC") return balances.usdc;
  const keep = feePlan("SOL", recipient).totalSolCost + RENT_EXEMPT_ACCOUNT_LAMPORTS;
  return balances.sol > keep ? balances.sol - keep : 0n;
}

/** Error message for `amount`, or null when the withdrawal can go ahead. */
export function amountError(
  token: TokenSymbol,
  amount: bigint,
  balances: Balances,
  recipient: RecipientInfo,
): string | null {
  if (amount <= 0n) return "Số lượng phải lớn hơn 0.";
  const fees = feePlan(token, recipient);
  if (token === "USDC") {
    if (amount > balances.usdc) return `Không đủ số dư. Tối đa ${formatToken(balances.usdc, "USDC")} USDC.`;
    if (balances.sol < fees.totalSolCost) {
      return `Không đủ SOL để trả phí. Cần khoảng ${formatToken(fees.totalSolCost, "SOL")} SOL trong ví.`;
    }
    return null;
  }
  const max = maxWithdrawable("SOL", balances, recipient);
  if (amount > max) {
    return max > 0n
      ? `Không đủ số dư. Tối đa ${formatToken(max, "SOL")} SOL (giữ lại phí mạng và tiền thuê tài khoản).`
      : "Không đủ SOL để rút sau khi trừ phí mạng và tiền thuê tài khoản.";
  }
  if (!recipient.exists && amount < RENT_EXEMPT_ACCOUNT_LAMPORTS) {
    return `Ví nhận chưa có SOL nên cần nhận ít nhất ${formatToken(RENT_EXEMPT_ACCOUNT_LAMPORTS, "SOL")} SOL.`;
  }
  return null;
}

/** True when there is nothing to withdraw at all (the Rút button is disabled). */
export function cannotWithdraw(balances: Balances): boolean {
  return balances.usdc === 0n && balances.sol <= BASE_FEE_LAMPORTS + RENT_EXEMPT_ACCOUNT_LAMPORTS;
}

/** No SOL and no USDC: the drawer shows the deposit block instead of the token list. */
export function isEmptyWallet(balances: Balances): boolean {
  return balances.sol === 0n && balances.usdc === 0n;
}
