import { RpcError, TxError } from "./rpc";

export type WithdrawFailure = {
  /** Short machine code shown as "Mã lỗi". */
  code: string;
  /** Plain Vietnamese explanation. */
  message: string;
  /** True when we know nothing left the wallet (the balance line says "không đổi"). */
  fundsUnchanged: boolean;
  /** The transaction may still land: point to Solscan instead of offering "Thử lại". */
  uncertain: boolean;
  /** Present when a signature exists (the user can look it up). */
  signature?: string;
};

const REJECTED = /reject|denied|cancel|exited|closed by user|user closed/i;
const INSUFFICIENT = /insufficient|InsufficientFunds|0x1\b/i;

/** Maps anything thrown by the withdraw flow to a message a member can act on. */
export function describeWithdrawError(e: unknown, signature?: string): WithdrawFailure {
  const text = e instanceof Error ? `${e.name} ${e.message}` : String(e);
  const code = e instanceof TxError || e instanceof RpcError ? e.code : "";

  if (code === "BlockhashNotFound" || /blockhash/i.test(text)) {
    return {
      code: "BlockhashNotFound",
      message: "Mạng Solana đang bận nên giao dịch đã hết hạn (blockhash expired). Tiền chưa bị trừ khỏi ví.",
      fundsUnchanged: true,
      uncertain: false,
      signature,
    };
  }
  if (code === "ConfirmTimeout") {
    return {
      code,
      message:
        "Chưa nhận được xác nhận từ mạng Solana. Giao dịch có thể vẫn thành công: xem trên Solscan trước khi rút lại.",
      fundsUnchanged: false,
      uncertain: true,
      signature,
    };
  }
  if (!signature && REJECTED.test(text)) {
    return {
      code: "UserRejected",
      message: "Bạn đã huỷ ký giao dịch. Tiền chưa bị trừ khỏi ví.",
      fundsUnchanged: true,
      uncertain: false,
    };
  }
  if (INSUFFICIENT.test(text)) {
    return {
      code: "InsufficientFunds",
      message: "Ví không đủ SOL để trả phí mạng. Nạp thêm một ít SOL rồi thử lại.",
      fundsUnchanged: !signature,
      uncertain: false,
      signature,
    };
  }
  if (code === "NetworkError" || code === "RateLimited" || /fetch|network/i.test(text)) {
    return {
      code: code || "NetworkError",
      message: "Không kết nối được mạng Solana. Kiểm tra kết nối mạng rồi thử lại.",
      fundsUnchanged: !signature,
      uncertain: Boolean(signature),
      signature,
    };
  }
  if (e instanceof TxError) {
    return {
      code: code || "TransactionError",
      message: "Mạng Solana từ chối giao dịch. Số tiền rút chưa bị trừ, chỉ phí mạng có thể đã bị trừ.",
      fundsUnchanged: false,
      uncertain: false,
      signature,
    };
  }
  return {
    code: code || "SendFailed",
    message: signature
      ? "Không rõ giao dịch đã thành công hay chưa. Xem trên Solscan trước khi rút lại."
      : "Không gửi được giao dịch. Tiền chưa bị trừ khỏi ví, hãy thử lại sau ít phút.",
    fundsUnchanged: !signature,
    uncertain: Boolean(signature),
    signature,
  };
}

/** Only known read failures are safe to show; never render a provider's raw response. */
export function describeWalletReadError(error: unknown): string {
  if (error instanceof RpcError) {
    switch (error.code) {
      case "Unauthorized":
        return "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại để xem dữ liệu ví.";
      case "AccessDenied":
        return "Dịch vụ dữ liệu Solana đang từ chối truy cập. Vui lòng thử lại sau hoặc xem trên Explorer.";
      case "RateLimited":
        return "Dịch vụ dữ liệu Solana đang giới hạn truy cập. Chờ ít phút rồi thử lại.";
      case "Timeout":
        return "Mạng Solana phản hồi quá lâu. Thử lại sau ít phút.";
      case "NetworkError":
        return "Không kết nối được mạng Solana. Kiểm tra kết nối rồi thử lại.";
    }
  }
  return "Dịch vụ dữ liệu Solana chưa sẵn sàng. Thử lại sau ít phút hoặc xem trên Explorer.";
}
