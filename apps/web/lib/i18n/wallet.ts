import type { Locale } from "@/lib/i18n/types";

export type WalletCopy = {
  drawerLabel: string;
  menuLabel: string;
  backAria: string;
  closeWalletAria: string;
  copied: string;
  copy: string;
  copiedStatus: (label: string) => string;
  walletAddressLabel: string;
  overview: {
    totalBalance: string;
    balanceLoadError: string;
    retry: string;
    loadingBalanceSr: string;
    deposit: string;
    withdraw: string;
    tokens: string;
    embeddedAddressAria: string;
    embeddedAddressLabel: string;
    custodyNote: string;
    linkedWallets: string;
    linkExternal: string;
    receiveAria: string;
    emptyPrefix: string;
    receivePrompt: string;
    qrAria: (address: string) => string;
    solanaOnlyWarning: string;
    bountyTip: string;
    recentActivity: string;
    explorer: string;
    activityLoadError: (err: string) => string;
    noActivity: string;
    txFailed: string;
    received: (token: string) => string;
    withdrew: (token: string) => string;
    otherTx: string;
    from: string;
    to: string;
  };
  withdraw: {
    title: string;
    titleToken: (token: string) => string;
    step1Subtitle: string;
    step1Legend: string;
    continueBtn: string;
    step2Subtitle: string;
    recipientLabel: string;
    quickSelect: string;
    linkedExternalSuffix: string;
    warningAck: string;
    irreversibleInfo: string;
    backBtn: string;
    checking: string;
    checkRecipientError: string;
    step3Subtitle: string;
    amountAria: (token: string) => string;
    withdrawable: (amount: string, token: string) => string;
    toLabel: string;
    estFee: string;
    createUsdcAta: string;
    youHave: string;
    solForFees: (amount: string) => string;
    rentNotice: (amount: string) => string;
    reviewBtn: string;
    step4Title: string;
    step4Subtitle: string;
    tokenLabel: string;
    amountLabel: string;
    networkLabel: string;
    networkFeeLabel: string;
    recipientGetsLabel: string;
    confirmWarning: string;
    confirmBtn: string;
    sendingTitle: string;
    sendingHeading: (amount: string, token: string) => string;
    sendingText: string;
    sendingProgressAria: string;
    statusLabel: string;
    statusSigned: string;
    statusWaitingSign: string;
    signatureLabel: string;
    statusSignedSr: string;
    statusWaitingSr: string;
    doneTitle: string;
    doneHeading: (amount: string, token: string) => string;
    doneText: (dest: string, balance: string, token: string) => string;
    txSignatureLabel: string;
    timeLabel: string;
    feeLabel: string;
    viewOnSolscan: string;
    sentSuccessSr: string;
    doneBtn: string;
    failedTitle: string;
    uncertainHeading: string;
    failedHeading: string;
    errorCodeLabel: string;
    balanceLabel: string;
    unchangedSuffix: string;
    closeBtn: string;
    retryBtn: string;
  };
};

const VI: WalletCopy = {
  drawerLabel: "Ví của bạn",
  menuLabel: "Ví",
  backAria: "Quay lại",
  closeWalletAria: "Đóng ví",
  copied: "Đã chép",
  copy: "Copy",
  copiedStatus: (label) => `Đã chép ${label}`,
  walletAddressLabel: "địa chỉ ví",
  overview: {
    totalBalance: "Tổng số dư",
    balanceLoadError: "Không tải được số dư. Dịch vụ dữ liệu Solana có thể chưa sẵn sàng; thử lại sau ít phút.",
    retry: "Thử lại",
    loadingBalanceSr: "Đang tải số dư…",
    deposit: "Nạp",
    withdraw: "Rút",
    tokens: "Token",
    embeddedAddressAria: "Địa chỉ ví nhúng",
    embeddedAddressLabel: "Địa chỉ ví nhúng · Solana",
    custodyNote: "Chỉ bạn kiểm soát ví này. DSUC không giữ khoá và không giữ tiền.",
    linkedWallets: "Ví ngoài đã liên kết",
    linkExternal: "Liên kết ví ngoài",
    receiveAria: "Nạp vào ví",
    emptyPrefix: "Ví đang trống. ",
    receivePrompt: "Gửi SOL hoặc USDC (mạng Solana) tới địa chỉ dưới đây.",
    qrAria: (address) => `Mã QR của địa chỉ ví ${address}`,
    solanaOnlyWarning: "Chỉ gửi token trên mạng Solana. Gửi từ mạng khác sẽ mất tiền.",
    bountyTip: "Nhận thưởng bounty ở Superteam Earn bằng địa chỉ này.",
    recentActivity: "Giao dịch gần đây",
    explorer: "Explorer",
    activityLoadError: (err) => `Không tải được lịch sử giao dịch. ${err}`,
    noActivity: "Chưa có giao dịch nào.",
    txFailed: "Giao dịch thất bại",
    received: (token) => `Nhận ${token}`,
    withdrew: (token) => `Rút ${token}`,
    otherTx: "Giao dịch khác",
    from: "Từ",
    to: "Đến",
  },
  withdraw: {
    title: "Rút",
    titleToken: (token) => `Rút ${token}`,
    step1Subtitle: "Bước 1/4 · Chọn token",
    step1Legend: "Chọn token muốn rút",
    continueBtn: "Tiếp tục",
    step2Subtitle: "Bước 2/4 · Địa chỉ nhận",
    recipientLabel: "Địa chỉ ví nhận (Solana)",
    quickSelect: "Chọn nhanh",
    linkedExternalSuffix: " · ví ngoài đã liên kết",
    warningAck: "Tôi đã kiểm tra, người nhận dùng được địa chỉ này.",
    irreversibleInfo: "Kiểm tra kỹ địa chỉ. Giao dịch trên blockchain không hoàn tác được.",
    backBtn: "Quay lại",
    checking: "Đang kiểm tra…",
    checkRecipientError: "Không kiểm tra được ví nhận. Kiểm tra kết nối rồi thử lại.",
    step3Subtitle: "Bước 3/4 · Số lượng",
    amountAria: (token) => `Số lượng ${token} muốn rút`,
    withdrawable: (amount, token) => `Có thể rút ${amount} ${token}`,
    toLabel: "Đến",
    estFee: "Phí mạng ước tính",
    createUsdcAta: "Tạo tài khoản USDC cho ví nhận",
    youHave: "Bạn đang có",
    solForFees: (amount) => `${amount} SOL để trả phí`,
    rentNotice: (amount) =>
      `Ví nhận chưa có tài khoản USDC. Bạn trả thêm ${amount} SOL tiền thuê để tạo tài khoản này cho họ.`,
    reviewBtn: "Xem lại",
    step4Title: "Xác nhận rút",
    step4Subtitle: "Bước 4/4 · Kiểm tra lại",
    tokenLabel: "Token",
    amountLabel: "Số lượng",
    networkLabel: "Mạng",
    networkFeeLabel: "Phí mạng",
    recipientGetsLabel: "Người nhận được",
    confirmWarning: "Giao dịch trên blockchain không hoàn tác được. Bạn sẽ ký bằng ví nhúng (không cần mật khẩu riêng).",
    confirmBtn: "Xác nhận rút",
    sendingTitle: "Đang gửi",
    sendingHeading: (amount, token) => `Đang gửi ${amount} ${token}…`,
    sendingText: "Thường mất vài giây. Đừng đóng cửa sổ này.",
    sendingProgressAria: "Tiến trình gửi",
    statusLabel: "Trạng thái",
    statusSigned: "Đã ký · chờ xác nhận",
    statusWaitingSign: "Chờ ký trong ví…",
    signatureLabel: "Chữ ký",
    statusSignedSr: "Đã ký, đang chờ mạng Solana xác nhận.",
    statusWaitingSr: "Đang chờ ký giao dịch.",
    doneTitle: "Đã gửi",
    doneHeading: (amount, token) => `Đã gửi ${amount} ${token}`,
    doneText: (dest, balance, token) => `Tới ${dest}. Số dư mới: ${balance} ${token}.`,
    txSignatureLabel: "Chữ ký giao dịch",
    timeLabel: "Thời gian",
    feeLabel: "Phí",
    viewOnSolscan: "Xem giao dịch trên Solscan",
    sentSuccessSr: "Đã gửi thành công.",
    doneBtn: "Xong",
    failedTitle: "Không gửi được",
    uncertainHeading: "Chưa rõ kết quả",
    failedHeading: "Giao dịch thất bại",
    errorCodeLabel: "Mã lỗi",
    balanceLabel: "Số dư",
    unchangedSuffix: " (không đổi)",
    closeBtn: "Đóng",
    retryBtn: "Thử lại",
  },
};

const EN: WalletCopy = {
  drawerLabel: "Your wallet",
  menuLabel: "Wallet",
  backAria: "Back",
  closeWalletAria: "Close wallet",
  copied: "Copied",
  copy: "Copy",
  copiedStatus: (label) => `Copied ${label}`,
  walletAddressLabel: "wallet address",
  overview: {
    totalBalance: "Total balance",
    balanceLoadError: "Could not load balance. Solana data service may be temporarily unavailable; try again shortly.",
    retry: "Retry",
    loadingBalanceSr: "Loading balance…",
    deposit: "Deposit",
    withdraw: "Withdraw",
    tokens: "Tokens",
    embeddedAddressAria: "Embedded wallet address",
    embeddedAddressLabel: "Embedded wallet · Solana",
    custodyNote: "Only you control this wallet. DSUC never holds your keys or funds.",
    linkedWallets: "Linked external wallets",
    linkExternal: "Link external wallet",
    receiveAria: "Deposit to wallet",
    emptyPrefix: "Wallet is empty. ",
    receivePrompt: "Send SOL or USDC (Solana network) to the address below.",
    qrAria: (address) => `QR code for wallet address ${address}`,
    solanaOnlyWarning: "Only send tokens on the Solana network. Sending from another network will lose funds.",
    bountyTip: "Use this address to receive Superteam Earn bounties.",
    recentActivity: "Recent activity",
    explorer: "Explorer",
    activityLoadError: (err) => `Could not load transaction history. ${err}`,
    noActivity: "No transactions yet.",
    txFailed: "Transaction failed",
    received: (token) => `Received ${token}`,
    withdrew: (token) => `Withdrew ${token}`,
    otherTx: "Other transaction",
    from: "From",
    to: "To",
  },
  withdraw: {
    title: "Withdraw",
    titleToken: (token) => `Withdraw ${token}`,
    step1Subtitle: "Step 1/4 · Select token",
    step1Legend: "Choose a token to withdraw",
    continueBtn: "Continue",
    step2Subtitle: "Step 2/4 · Recipient address",
    recipientLabel: "Recipient address (Solana)",
    quickSelect: "Quick select",
    linkedExternalSuffix: " · linked external wallet",
    warningAck: "I verified that the recipient can use this address.",
    irreversibleInfo: "Double-check the address. Blockchain transactions cannot be reversed.",
    backBtn: "Back",
    checking: "Checking…",
    checkRecipientError: "Could not verify recipient wallet. Check your connection and try again.",
    step3Subtitle: "Step 3/4 · Amount",
    amountAria: (token) => `Amount of ${token} to withdraw`,
    withdrawable: (amount, token) => `Available: ${amount} ${token}`,
    toLabel: "To",
    estFee: "Estimated network fee",
    createUsdcAta: "Create recipient USDC account",
    youHave: "Available for fees",
    solForFees: (amount) => `${amount} SOL`,
    rentNotice: (amount) =>
      `The recipient doesn't have a USDC account yet. You'll pay an extra ${amount} SOL rent to create it for them.`,
    reviewBtn: "Review",
    step4Title: "Confirm withdrawal",
    step4Subtitle: "Step 4/4 · Review",
    tokenLabel: "Token",
    amountLabel: "Amount",
    networkLabel: "Network",
    networkFeeLabel: "Network fee",
    recipientGetsLabel: "Recipient receives",
    confirmWarning: "Blockchain transactions cannot be reversed. You'll sign with your embedded wallet (no separate password needed).",
    confirmBtn: "Confirm withdrawal",
    sendingTitle: "Sending",
    sendingHeading: (amount, token) => `Sending ${amount} ${token}…`,
    sendingText: "This usually takes a few seconds. Do not close this window.",
    sendingProgressAria: "Sending progress",
    statusLabel: "Status",
    statusSigned: "Signed · awaiting confirmation",
    statusWaitingSign: "Waiting for wallet signature…",
    signatureLabel: "Signature",
    statusSignedSr: "Signed, awaiting confirmation on Solana.",
    statusWaitingSr: "Waiting for transaction signature.",
    doneTitle: "Sent",
    doneHeading: (amount, token) => `Sent ${amount} ${token}`,
    doneText: (dest, balance, token) => `To ${dest}. New balance: ${balance} ${token}.`,
    txSignatureLabel: "Transaction signature",
    timeLabel: "Time",
    feeLabel: "Fee",
    viewOnSolscan: "View transaction on Solscan",
    sentSuccessSr: "Sent successfully.",
    doneBtn: "Done",
    failedTitle: "Could not send",
    uncertainHeading: "Outcome uncertain",
    failedHeading: "Transaction failed",
    errorCodeLabel: "Error code",
    balanceLabel: "Balance",
    unchangedSuffix: " (unchanged)",
    closeBtn: "Close",
    retryBtn: "Retry",
  },
};

export function getWalletCopy(locale: Locale): WalletCopy {
  return locale === "en" ? EN : VI;
}
