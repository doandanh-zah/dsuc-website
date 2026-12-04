import type { Role } from "@/lib/api/types";
import { getLandingCopy } from "@/lib/i18n/landing";
import type { Locale } from "@/lib/i18n/types";
import { ROLE_LABELS } from "@/lib/members/labels";

export type CommonCopy = {
  skipToContent: string;
  logoAria: string;
  navAria: string;
  footerNavAria: string;
  menuLabel: string;
  close: string;
  newTabSr: string;
  apply: string;
  applyFull: string;
  login: string;
  loginUnavailable: string;
  loadingEllipsis: string;
  logout: string;
  accountFallback: string;
  accountAria: (name: string) => string;
  yourProfileTitle: string;
  profile: string;
  admin: string;
  nav: {
    home: string;
    academy: string;
    members: string;
    meet: string;
    myProfile: string;
    event: string;
    hackathon: string;
    eventFooter: string;
    hackathonFooter: string;
  };
  footer: {
    slogan: string;
    navHeading: string;
    communityHeading: string;
    xLabel: string;
    fanpageLabel: string;
    school: string;
    languageLabel: string;
  };
  apiWaking: string;
  guards: {
    checkingLogin: string;
    loadingPermissions: string;
    profileLoadFailed: (message: string) => string;
    retry: string;
  };
  system404: {
    title: string;
    description: string;
    backHome: string;
    openAcademy: string;
    codePrefix: string;
  };
  system403: {
    title: string;
    descriptionWithRole: (role: Role) => string;
    descriptionGeneric: string;
    backHome: string;
    viewProfile: string;
    codeLine: string;
  };
};

const VI: CommonCopy = {
  skipToContent: "Bỏ qua tới nội dung",
  logoAria: "DSUC, về trang chủ",
  navAria: "Điều hướng",
  footerNavAria: "Điều hướng cuối trang",
  menuLabel: "Menu",
  close: "Đóng",
  newTabSr: "(mở tab mới)",
  apply: "Ứng tuyển",
  applyFull: "Ứng tuyển vào DSUC",
  login: "Đăng nhập",
  loginUnavailable: "Đăng nhập tạm thời không khả dụng",
  loadingEllipsis: "Đang tải…",
  logout: "Đăng xuất",
  accountFallback: "Tài khoản",
  accountAria: (name) => `Tài khoản: ${name}`,
  yourProfileTitle: "Hồ sơ của bạn",
  profile: "Hồ sơ",
  admin: "Admin",
  nav: {
    home: "Trang chủ",
    academy: "Academy",
    members: "Members",
    meet: "Hẹn lịch họp",
    myProfile: "Hồ sơ của tôi",
    event: "Event",
    hackathon: "Hackathon",
    eventFooter: "Event · Luma",
    hackathonFooter: "Hackathon · Earn",
  },
  footer: {
    slogan: "Mỗi người là một đốm sáng. Cùng nhau, thành con sóng.",
    navHeading: "Điều hướng",
    communityHeading: "Cộng đồng",
    xLabel: "DSUC trên X",
    fanpageLabel: "Fanpage DSUC",
    school: "Đại học Bách khoa, Đại học Đà Nẵng",
    languageLabel: "Ngôn ngữ",
  },
  apiWaking: "Máy chủ đang khởi động, có thể mất tới một phút…",
  guards: {
    checkingLogin: "Đang kiểm tra đăng nhập…",
    loadingPermissions: "Đang tải quyền…",
    profileLoadFailed: (message) => `Không tải được hồ sơ: ${message}`,
    retry: "Thử lại",
  },
  system404: {
    title: "Không tìm thấy trang này",
    description:
      "Đường dẫn có thể đã đổi hoặc trang chưa từng tồn tại. Đốm sáng này lạc khỏi con sóng rồi.",
    backHome: "Về trang chủ",
    openAcademy: "Vào Academy",
    codePrefix: "Mã lỗi 404",
  },
  system403: {
    title: "Khu vực dành cho Ban điều hành",
    descriptionWithRole: (role) =>
      `Bạn đang đăng nhập với role ${ROLE_LABELS[role]}. Trang Admin chỉ mở cho Chủ nhiệm, Phó chủ nhiệm và Core lead. Nếu cần quyền, hãy nhắn Ban điều hành.`,
    descriptionGeneric:
      "Trang Admin chỉ mở cho Chủ nhiệm, Phó chủ nhiệm và Core lead. Nếu cần quyền, hãy nhắn Ban điều hành.",
    backHome: "Về trang chủ",
    viewProfile: "Xem hồ sơ của tôi",
    codeLine: "Mã lỗi 403 · Không có quyền truy cập",
  },
};

const EN: CommonCopy = {
  skipToContent: "Skip to content",
  logoAria: "DSUC, back to home",
  navAria: "Navigation",
  footerNavAria: "Footer navigation",
  menuLabel: "Menu",
  close: "Close",
  newTabSr: "(opens in new tab)",
  apply: "Apply",
  applyFull: "Apply to DSUC",
  login: "Sign in",
  loginUnavailable: "Sign-in is temporarily unavailable",
  loadingEllipsis: "Loading…",
  logout: "Sign out",
  accountFallback: "Account",
  accountAria: (name) => `Account: ${name}`,
  yourProfileTitle: "Your profile",
  profile: "Profile",
  admin: "Admin",
  nav: {
    home: "Home",
    academy: "Academy",
    members: "Members",
    meet: "Meet",
    myProfile: "My profile",
    event: "Events",
    hackathon: "Hackathon",
    eventFooter: "Events · Luma",
    hackathonFooter: "Hackathon · Earn",
  },
  footer: {
    slogan: "Each builder is a spark. Together, we become the wave.",
    navHeading: "Navigation",
    communityHeading: "Community",
    xLabel: "DSUC on X",
    fanpageLabel: "DSUC Fanpage",
    school: "Da Nang University of Science and Technology",
    languageLabel: "Language",
  },
  apiWaking: "The server is waking up; this may take up to a minute…",
  guards: {
    checkingLogin: "Checking sign-in…",
    loadingPermissions: "Checking permissions…",
    profileLoadFailed: (message) => `Could not load profile: ${message}`,
    retry: "Retry",
  },
  system404: {
    title: "Page not found",
    description:
      "This link may have changed or never existed. This spark drifted off the wave.",
    backHome: "Back to home",
    openAcademy: "Open Academy",
    codePrefix: "Error 404",
  },
  system403: {
    title: "Executive Board Only",
    descriptionWithRole: (role) =>
      `You are signed in as ${ROLE_LABELS[role]}. Admin is restricted to the President, Vice President, and Core leads. Contact the Executive Board if you need access.`,
    descriptionGeneric:
      "Admin is restricted to the President, Vice President, and Core leads. Contact the Executive Board if you need access.",
    backHome: "Back to home",
    viewProfile: "View my profile",
    codeLine: "Error 403 · Access denied",
  },
};

export function getCommonCopy(locale: Locale): CommonCopy {
  return locale === "en" ? EN : VI;
}

export function getMemberNav(
  locale: Locale,
  sections?: { stats?: boolean; partners?: boolean; meet?: boolean },
) {
  const c = getCommonCopy(locale).nav;
  const optional = getLandingCopy(locale).sections;
  return [
    { href: "/", label: c.home },
    { href: "/academy", label: c.academy },
    { href: "/members", label: c.members },
    ...(sections?.meet ? [{ href: "/meet", label: c.meet }] : []),
    { href: "/profile", label: c.myProfile },
    ...(sections?.stats ? [{ href: "#tac-dong", label: optional.impact }] : []),
    ...(sections?.partners ? [{ href: "#doi-tac", label: optional.partners }] : []),
    { href: "/events", label: c.event, external: true },
    { href: "/hackathon", label: c.hackathon, external: true },
  ];
}
