import type { Locale } from "@/lib/i18n/types";

export type ProfileCopy = {
  eyebrow: string;
  loadingAria: string;
  errorTitle: string;
  errorFallback: string;
  retry: string;
  memberFallbackName: string;
  noHandleHint: string;
  noBio: string;
  skillsAria: string;
  editProfile: string;
  publicPage: string;
  savedToast: string;
  edit: {
    leaveMessage: string;
    backToProfile: string;
    title: string;
    publicInfoTitle: string;
    publicInfoNote: string;
    displayName: string;
    handle: string;
    handleHelper: string;
    department: string;
    deptLoading: string;
    deptError: string;
    deptUnselected: string;
    deptRetry: string;
    deptEmpty: string;
    bio: string;
    bioHelper: (max: number, remaining: number) => string;
    bioCountError: (error: string, current: number) => string;
    linksTitle: string;
    linksNote: string;
    walletTitle: string;
    walletNote: string;
    showWalletLabel: string;
    saving: string;
    unsavedChanges: (errorCount: number) => string;
    noChanges: string;
    saveFailedFallback: string;
    cancel: string;
    saveChanges: string;
  };
  avatar: {
    changePhoto: string;
    uploading: string;
    removePhoto: string;
    hint: string;
    uploadFailed: string;
  };
  nftAvatar: {
    title: string;
    helper: string;
    removeNft: string;
    emptyBadge: string;
    emptyNote: string;
    manualNote: string;
    mintLabel: string;
    sourceAria: string;
    tabOnchain: string;
    tabUpload: string;
    inputLabel: string;
    inputPlaceholder: string;
    inputRequired: string;
    resolveBtn: string;
    resolving: string;
    uploadBtn: string;
    uploading: string;
    uploadFailed: string;
    urlLabel: string;
    urlPlaceholder: string;
  };
  skills: {
    label: string;
    addedAria: string;
    removeAria: (skill: string) => string;
    fullPlaceholder: (max: number) => string;
    addPlaceholder: string;
    helper: (count: number, max: number) => string;
  };
  badges: {
    title: string;
    earnedSrCount: string;
    loadingAria: string;
    error: string;
    empty: string;
    notEarned: string;
    earnedSr: string;
    viewAll: (count: number) => string;
    collapse: string;
  };
  learning: {
    title: string;
    openAcademy: string;
    loadingAria: string;
    error: string;
    emptyTitle: string;
    emptyBody: string;
    certified: string;
    viewCertificate: string;
    notStarted: string;
    inProgress: string;
    lessonOf: (num: string | number, total: number) => string;
    progressAria: (title: string) => string;
  };
  projects: {
    title: string;
    manage: string;
    loadError: string;
    loadingAria: string;
    emptyTitle: string;
    emptyBody: string;
    addFirst: string;
    editorNote: string;
    addProject: string;
    editProject: string;
    deleteProject: string;
    closeNoticeAria: string;
    emptyEditorTitle: string;
    emptyEditorBody: string;
    reorderAria: (title: string) => string;
    reorderAnnounce: (title: string, pos: number, total: number) => string;
    reorderError: (msg: string) => string;
    deleteError: (msg: string) => string;
    invalidServerResponse: string;
    unknownError: string;
    editAria: (title: string) => string;
    deleteAria: (title: string) => string;
    deleteConfirmTitle: string;
    deleteConfirmBody: (title: string) => string;
    drawerSubtitle: string;
    uploadPhoto: string;
    changePhoto: string;
    uploading: string;
    removePhoto: string;
    photoHint: string;
    photoUploadFailed: string;
    saveFailed: (msg?: string) => string;
    nameLabel: string;
    resultLabel: string;
    resultPlaceholder: string;
    descLabel: string;
    descHelper: (max: number, remaining: number) => string;
    tagsLabel: string;
    tagsPlaceholder: string;
    tagsHelper: (max: number) => string;
    repoLabel: string;
    demoLabel: string;
    deleteBtn: string;
    cancelBtn: string;
    saveBtn: string;
  };
  walletLine: {
    label: string;
    balanceError: string;
    loadingBalanceSr: string;
    openWallet: string;
    creating: string;
    copied: string;
    copy: string;
    addressSr: string;
    copiedStatus: string;
  };
};

const VI: ProfileCopy = {
  eyebrow: "Hồ sơ của tôi",
  loadingAria: "Đang tải hồ sơ",
  errorTitle: "Chưa tải được hồ sơ",
  errorFallback: "Kiểm tra kết nối rồi thử lại.",
  retry: "Thử lại",
  memberFallbackName: "Thành viên DSUC",
  noHandleHint: "Chưa có handle. Thêm trong Sửa hồ sơ.",
  noBio: "Chưa có giới thiệu.",
  skillsAria: "Kỹ năng",
  editProfile: "Sửa hồ sơ",
  publicPage: "Trang công khai",
  savedToast: "Đã lưu hồ sơ.",
  edit: {
    leaveMessage: "Bạn có thay đổi chưa lưu. Rời trang và bỏ các thay đổi?",
    backToProfile: "Về hồ sơ",
    title: "Sửa hồ sơ",
    publicInfoTitle: "Thông tin công khai",
    publicInfoNote: "Hiện trên thẻ member và trang hồ sơ.",
    displayName: "Họ và tên",
    handle: "Handle",
    handleHelper: "3–20 ký tự: a–z, 0–9, dấu gạch dưới.",
    department: "Ban",
    deptLoading: "Đang tải danh sách ban…",
    deptError: "Chưa tải được danh sách ban",
    deptUnselected: "Chưa chọn",
    deptRetry: "Thử lại danh sách ban",
    deptEmpty: "Chưa có ban để chọn.",
    bio: "Giới thiệu ngắn",
    bioHelper: (max, remaining) => `Tối đa ${max} ký tự · còn ${remaining}.`,
    bioCountError: (error, current) => `${error} Đang có ${current}.`,
    linksTitle: "Liên kết",
    linksNote: "Dán link hoặc chỉ gõ handle.",
    walletTitle: "Ví Solana",
    walletNote: "Ví nhúng do dịch vụ đăng nhập tạo. DSUC không giữ khoá.",
    showWalletLabel: "Hiện địa chỉ ví trên hồ sơ công khai",
    saving: "Đang lưu…",
    unsavedChanges: (errorCount) =>
      `Có thay đổi chưa lưu${errorCount > 0 ? ` · ${errorCount} lỗi cần sửa` : ""}`,
    noChanges: "Chưa có thay đổi",
    saveFailedFallback: "Chưa lưu được. Thử lại sau.",
    cancel: "Huỷ",
    saveChanges: "Lưu thay đổi",
  },
  avatar: {
    changePhoto: "Đổi ảnh",
    uploading: "Đang tải lên…",
    removePhoto: "Gỡ ảnh",
    hint: "JPG, PNG hoặc WebP, tối đa 2 MB, ảnh vuông.",
    uploadFailed: "Tải ảnh lên không thành công.",
  },
  nftAvatar: {
    title: "Avatar NFT",
    helper: "Ảnh NFT sẽ tự động lật 3D cùng avatar thường mỗi 10 giây hoặc khi di chuột vào thẻ thành viên.",
    removeNft: "Xoá NFT",
    emptyBadge: "Chưa có NFT",
    emptyNote: "Chưa gắn ảnh NFT. Thẻ thành viên sẽ hiển thị avatar thường cố định.",
    manualNote: "Ảnh NFT tải lên thủ công",
    mintLabel: "Mint",
    sourceAria: "Nguồn avatar NFT",
    tabOnchain: "Onchain (Solana)",
    tabUpload: "Tải ảnh lên",
    inputLabel: "Địa chỉ Mint hoặc link NFT",
    inputPlaceholder: "Mint base58 hoặc link Solscan / Tensor / Magic Eden…",
    inputRequired: "Nhập địa chỉ mint Solana hoặc link Solscan / Tensor / Magic Eden.",
    resolveBtn: "Lấy ảnh onchain",
    resolving: "Đang lấy…",
    uploadBtn: "Tải ảnh NFT lên",
    uploading: "Đang tải lên…",
    uploadFailed: "Tải ảnh NFT lên không thành công.",
    urlLabel: "Hoặc dán URL HTTPS",
    urlPlaceholder: "https://…",
  },
  skills: {
    label: "Kỹ năng",
    addedAria: "Kỹ năng đã thêm",
    removeAria: (skill) => `Xoá kỹ năng ${skill}`,
    fullPlaceholder: (max) => `Đã đủ ${max} kỹ năng`,
    addPlaceholder: "Thêm kỹ năng…",
    helper: (count, max) => `Nhấn Enter để thêm. Tối đa ${max} kỹ năng (${count}/${max}).`,
  },
  badges: {
    title: "Huy hiệu",
    earnedSrCount: " huy hiệu đã đạt",
    loadingAria: "Đang tải huy hiệu",
    error: "Chưa tải được huy hiệu. Tải lại trang để thử lại.",
    empty: "CLB chưa có huy hiệu nào. Huy hiệu sẽ hiện ở đây khi Ban điều hành tạo.",
    notEarned: "Chưa đạt",
    earnedSr: " · đã đạt",
    viewAll: (count) => `Xem tất cả ${count} huy hiệu`,
    collapse: "Thu gọn",
  },
  learning: {
    title: "Tiến độ học",
    openAcademy: "Vào Academy",
    loadingAria: "Đang tải tiến độ học",
    error: "Chưa tải được tiến độ học. Tải lại trang để thử lại.",
    emptyTitle: "Bạn chưa bắt đầu khoá học nào",
    emptyBody: "Chọn một lộ trình trong Academy để bắt đầu.",
    certified: "Đã có chứng chỉ",
    viewCertificate: "Xem chứng chỉ",
    notStarted: "Chưa bắt đầu",
    inProgress: "Đang học",
    lessonOf: (num, total) => `Bài ${num} / ${total}`,
    progressAria: (title) => `Tiến độ ${title}`,
  },
  projects: {
    title: "Dự án",
    manage: "Quản lí dự án",
    loadError: "Chưa tải được dự án.",
    loadingAria: "Đang tải dự án",
    emptyTitle: "Bạn chưa thêm dự án nào",
    emptyBody: "Thêm dự án đã làm (bài tập lớn, hackathon…) để người khác biết bạn build gì.",
    addFirst: "Thêm dự án đầu tiên",
    editorNote: "Hiện trên hồ sơ công khai. Kéo để đổi thứ tự.",
    addProject: "Thêm dự án",
    editProject: "Sửa dự án",
    deleteProject: "Xoá dự án",
    closeNoticeAria: "Đóng thông báo",
    emptyEditorTitle: "Chưa có dự án nào",
    emptyEditorBody: "Thêm dự án bạn đã làm (kể cả bài tập lớn, hackathon) để người khác biết bạn build gì.",
    reorderAria: (title) => `Đổi thứ tự ${title}: kéo, hoặc dùng phím mũi tên lên và xuống`,
    reorderAnnounce: (title, pos, total) => `Đã chuyển ${title} tới vị trí ${pos} trên ${total}.`,
    reorderError: (msg) => `Chưa lưu được thứ tự: ${msg}`,
    deleteError: (msg) => `Chưa xoá được: ${msg}`,
    invalidServerResponse: "Phản hồi từ máy chủ không hợp lệ.",
    unknownError: "Lỗi không xác định.",
    editAria: (title) => `Sửa ${title}`,
    deleteAria: (title) => `Xoá ${title}`,
    deleteConfirmTitle: "Xoá dự án?",
    deleteConfirmBody: (title) => `“${title}” sẽ bị xoá khỏi hồ sơ của bạn. Không hoàn tác được.`,
    drawerSubtitle: "Hiện trên hồ sơ công khai",
    uploadPhoto: "Tải ảnh lên",
    changePhoto: "Đổi ảnh",
    uploading: "Đang tải lên…",
    removePhoto: "Gỡ ảnh",
    photoHint: "JPG/PNG/WebP, tỉ lệ 2:1, tối đa 2 MB.",
    photoUploadFailed: "Tải ảnh lên không thành công.",
    saveFailed: (msg) => (msg ? `Chưa lưu được: ${msg}` : "Chưa lưu được. Thử lại sau."),
    nameLabel: "Tên dự án",
    resultLabel: "Kết quả / nhãn (không bắt buộc)",
    resultPlaceholder: "Giải 2 · Hackathon",
    descLabel: "Mô tả ngắn",
    descHelper: (max, remaining) => `Tối đa ${max} ký tự · còn ${remaining}.`,
    tagsLabel: "Tag",
    tagsPlaceholder: "Anchor, Next.js",
    tagsHelper: (max) => `Phân cách bằng dấu phẩy, tối đa ${max}.`,
    repoLabel: "Link mã nguồn (không bắt buộc)",
    demoLabel: "Link demo (không bắt buộc)",
    deleteBtn: "Xoá",
    cancelBtn: "Huỷ",
    saveBtn: "Lưu dự án",
  },
  walletLine: {
    label: "Ví Solana",
    balanceError: "Chưa tải được số dư",
    loadingBalanceSr: "Đang tải số dư…",
    openWallet: "Mở ví",
    creating: "Ví Solana: đang tạo ví…",
    copied: "Đã chép",
    copy: "Copy",
    addressSr: " địa chỉ ví",
    copiedStatus: "Đã chép địa chỉ ví",
  },
};

const EN: ProfileCopy = {
  eyebrow: "My profile",
  loadingAria: "Loading profile",
  errorTitle: "Could not load profile",
  errorFallback: "Check your connection and try again.",
  retry: "Retry",
  memberFallbackName: "DSUC Member",
  noHandleHint: "No handle yet. Add one in Edit profile.",
  noBio: "No bio yet.",
  skillsAria: "Skills",
  editProfile: "Edit profile",
  publicPage: "Public profile",
  savedToast: "Profile saved.",
  edit: {
    leaveMessage: "You have unsaved changes. Leave this page and discard them?",
    backToProfile: "Back to profile",
    title: "Edit profile",
    publicInfoTitle: "Public info",
    publicInfoNote: "Shown on your member card and profile page.",
    displayName: "Full name",
    handle: "Handle",
    handleHelper: "3–20 characters: a–z, 0–9, underscore.",
    department: "Department",
    deptLoading: "Loading departments…",
    deptError: "Could not load departments",
    deptUnselected: "Not selected",
    deptRetry: "Retry departments",
    deptEmpty: "No departments available.",
    bio: "Short bio",
    bioHelper: (max, remaining) => `Max ${max} characters · ${remaining} left.`,
    bioCountError: (error, current) => `${error} Currently ${current}.`,
    linksTitle: "Links",
    linksNote: "Paste a URL or just type your handle.",
    walletTitle: "Solana wallet",
    walletNote: "Embedded wallet created by the login provider. DSUC never holds your keys.",
    showWalletLabel: "Show wallet address on public profile",
    saving: "Saving…",
    unsavedChanges: (errorCount) =>
      `Unsaved changes${errorCount > 0 ? ` · ${errorCount} error${errorCount === 1 ? "" : "s"} to fix` : ""}`,
    noChanges: "No changes",
    saveFailedFallback: "Could not save. Please try again later.",
    cancel: "Cancel",
    saveChanges: "Save changes",
  },
  avatar: {
    changePhoto: "Change photo",
    uploading: "Uploading…",
    removePhoto: "Remove photo",
    hint: "JPG, PNG, or WebP, max 2 MB, square image.",
    uploadFailed: "Image upload failed.",
  },
  nftAvatar: {
    title: "NFT Avatar",
    helper: "Your NFT image automatically flips in 3D with your regular avatar every 10 seconds or on hover on your member card.",
    removeNft: "Remove NFT",
    emptyBadge: "No NFT",
    emptyNote: "No NFT image set. Your member card will show your regular avatar.",
    manualNote: "Manually uploaded NFT image",
    mintLabel: "Mint",
    sourceAria: "NFT avatar source",
    tabOnchain: "Onchain (Solana)",
    tabUpload: "Upload image",
    inputLabel: "Mint address or NFT link",
    inputPlaceholder: "Base58 mint or Solscan / Tensor / Magic Eden link…",
    inputRequired: "Enter a Solana mint address or a Solscan / Tensor / Magic Eden link.",
    resolveBtn: "Fetch onchain",
    resolving: "Fetching…",
    uploadBtn: "Upload NFT image",
    uploading: "Uploading…",
    uploadFailed: "NFT image upload failed.",
    urlLabel: "Or paste an HTTPS URL",
    urlPlaceholder: "https://…",
  },
  skills: {
    label: "Skills",
    addedAria: "Added skills",
    removeAria: (skill) => `Remove skill ${skill}`,
    fullPlaceholder: (max) => `Maximum ${max} skills reached`,
    addPlaceholder: "Add a skill…",
    helper: (count, max) => `Press Enter to add. Up to ${max} skills (${count}/${max}).`,
  },
  badges: {
    title: "Badges",
    earnedSrCount: " badges earned",
    loadingAria: "Loading badges",
    error: "Could not load badges. Reload the page to try again.",
    empty: "The club hasn't created any badges yet. They will appear here once added.",
    notEarned: "Not earned",
    earnedSr: " · earned",
    viewAll: (count) => `View all ${count} badges`,
    collapse: "Collapse",
  },
  learning: {
    title: "Learning progress",
    openAcademy: "Open Academy",
    loadingAria: "Loading learning progress",
    error: "Could not load learning progress. Reload the page to try again.",
    emptyTitle: "You haven't started any courses yet",
    emptyBody: "Pick a track in Academy to get started.",
    certified: "Certificate earned",
    viewCertificate: "View certificate",
    notStarted: "Not started",
    inProgress: "In progress",
    lessonOf: (num, total) => `Lesson ${num} / ${total}`,
    progressAria: (title) => `Progress for ${title}`,
  },
  projects: {
    title: "Projects",
    manage: "Manage projects",
    loadError: "Could not load projects.",
    loadingAria: "Loading projects",
    emptyTitle: "You haven't added any projects yet",
    emptyBody: "Add projects you've built (capstone, hackathon…) so others can see your work.",
    addFirst: "Add your first project",
    editorNote: "Shown on your public profile. Drag to reorder.",
    addProject: "Add project",
    editProject: "Edit project",
    deleteProject: "Delete project",
    closeNoticeAria: "Dismiss alert",
    emptyEditorTitle: "No projects yet",
    emptyEditorBody: "Add projects you've built (including capstones and hackathons) so others can see your work.",
    reorderAria: (title) => `Reorder ${title}: drag or use Up and Down arrow keys`,
    reorderAnnounce: (title, pos, total) => `Moved ${title} to position ${pos} of ${total}.`,
    reorderError: (msg) => `Could not save order: ${msg}`,
    deleteError: (msg) => `Could not delete: ${msg}`,
    invalidServerResponse: "Invalid server response.",
    unknownError: "Unknown error.",
    editAria: (title) => `Edit ${title}`,
    deleteAria: (title) => `Delete ${title}`,
    deleteConfirmTitle: "Delete project?",
    deleteConfirmBody: (title) => `“${title}” will be removed from your profile. This cannot be undone.`,
    drawerSubtitle: "Shown on your public profile",
    uploadPhoto: "Upload image",
    changePhoto: "Change image",
    uploading: "Uploading…",
    removePhoto: "Remove image",
    photoHint: "JPG/PNG/WebP, 2:1 ratio, max 2 MB.",
    photoUploadFailed: "Image upload failed.",
    saveFailed: (msg) => (msg ? `Could not save: ${msg}` : "Could not save. Please try again later."),
    nameLabel: "Project name",
    resultLabel: "Result / badge (optional)",
    resultPlaceholder: "2nd Place · Hackathon",
    descLabel: "Short description",
    descHelper: (max, remaining) => `Max ${max} characters · ${remaining} left.`,
    tagsLabel: "Tags",
    tagsPlaceholder: "Anchor, Next.js",
    tagsHelper: (max) => `Comma-separated, max ${max}.`,
    repoLabel: "Source URL (optional)",
    demoLabel: "Demo URL (optional)",
    deleteBtn: "Delete",
    cancelBtn: "Cancel",
    saveBtn: "Save project",
  },
  walletLine: {
    label: "Solana wallet",
    balanceError: "Could not load balance",
    loadingBalanceSr: "Loading balance…",
    openWallet: "Open wallet",
    creating: "Solana wallet: creating wallet…",
    copied: "Copied",
    copy: "Copy",
    addressSr: " wallet address",
    copiedStatus: "Wallet address copied",
  },
};

export function getProfileCopy(locale: Locale): ProfileCopy {
  return locale === "en" ? EN : VI;
}
