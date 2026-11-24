import type { Locale } from "@/lib/i18n/types";

export type MembersCopy = {
  eyebrow: string;
  title: string;
  description: string;
  searchSr: string;
  searchPlaceholder: string;
  filterGroupAria: string;
  all: string;
  loadingDepartments: string;
  retryDepartments: string;
  noDepartments: string;
  countLabel: (count: number) => string;
  deptPrefix: (name: string) => string;
  loadingDirectoryAria: string;
  errorTitle: string;
  errorFallback: string;
  emptyFilteredTitle: string;
  emptyTitle: string;
  emptyFilteredBody: string;
  emptyBody: string;
  clearFilters: string;
  listSr: string;
  loadMore: string;
  loadMoreError: string;
  memberFallbackName: string;
  socialAria: (label: string, name: string) => string;
  backToDirectory: string;
  loadingProfileAria: string;
  profileErrorTitle: string;
  projectsTitle: string;
  noProjects: (name: string) => string;
  skillsTitle: string;
  badgesTitle: string;
  contactTitle: string;
  contactNote: (roleLabel: string) => string;
  messageOnX: string;
  noContact: (name: string) => string;
  viewSource: string;
  viewDemo: string;
  techAria: string;
};

const VI: MembersCopy = {
  eyebrow: "Danh bạ",
  title: "Member & Mentor",
  description: "Những người đang build cùng DSUC. Bấm vào thẻ để xem dự án, kỹ năng và liên hệ.",
  searchSr: "Tìm member",
  searchPlaceholder: "Tìm theo tên, kỹ năng…",
  filterGroupAria: "Lọc",
  all: "Tất cả",
  loadingDepartments: "Đang tải ban…",
  retryDepartments: "Thử lại danh sách ban",
  noDepartments: "Chưa có ban để lọc.",
  countLabel: (count) => `${count} người`,
  deptPrefix: (name) => `Ban ${name}`,
  loadingDirectoryAria: "Đang tải danh bạ",
  errorTitle: "Chưa tải được danh bạ",
  errorFallback: "Kiểm tra kết nối rồi thử lại.",
  emptyFilteredTitle: "Không có ai khớp bộ lọc",
  emptyTitle: "Danh bạ đang trống",
  emptyFilteredBody: "Thử bỏ bớt bộ lọc hoặc tìm từ khác.",
  emptyBody: "Member và mentor sẽ hiện ở đây khi được Ban điều hành duyệt.",
  clearFilters: "Xoá bộ lọc",
  listSr: "Danh sách",
  loadMore: "Tải thêm",
  loadMoreError: "Chưa tải thêm được. Bấm để thử lại.",
  memberFallbackName: "Thành viên DSUC",
  socialAria: (label, name) => `${label} của ${name} (mở tab mới)`,
  backToDirectory: "Danh bạ",
  loadingProfileAria: "Đang tải hồ sơ",
  profileErrorTitle: "Chưa tải được hồ sơ",
  projectsTitle: "Dự án",
  noProjects: (name) => `${name} chưa thêm dự án nào.`,
  skillsTitle: "Kỹ năng",
  badgesTitle: "Huy hiệu",
  contactTitle: "Liên hệ",
  contactNote: (roleLabel) =>
    `DSUC không có chat nội bộ. Hãy nhắn qua mạng xã hội mà ${roleLabel} đã công khai.`,
  messageOnX: "Nhắn qua X",
  noContact: (name) => `${name} chưa công khai kênh liên hệ nào.`,
  viewSource: "Xem mã nguồn",
  viewDemo: "Xem demo",
  techAria: "Công nghệ",
};

const EN: MembersCopy = {
  eyebrow: "Directory",
  title: "Members & Mentors",
  description: "Builders shaping DSUC. Click a card to view projects, skills, and contact links.",
  searchSr: "Search members",
  searchPlaceholder: "Search by name or skill…",
  filterGroupAria: "Filter",
  all: "All",
  loadingDepartments: "Loading departments…",
  retryDepartments: "Retry departments",
  noDepartments: "No departments to filter.",
  countLabel: (count) => (count === 1 ? "1 member" : `${count} members`),
  deptPrefix: (name) => `${name} Team`,
  loadingDirectoryAria: "Loading directory",
  errorTitle: "Could not load directory",
  errorFallback: "Check your connection and try again.",
  emptyFilteredTitle: "No matching members",
  emptyTitle: "Directory is empty",
  emptyFilteredBody: "Try clearing some filters or searching another keyword.",
  emptyBody: "Members and mentors will appear here once approved by the Executive Board.",
  clearFilters: "Clear filters",
  listSr: "Member list",
  loadMore: "Load more",
  loadMoreError: "Could not load more. Click to try again.",
  memberFallbackName: "DSUC Member",
  socialAria: (label, name) => `${name}'s ${label} (opens in new tab)`,
  backToDirectory: "Directory",
  loadingProfileAria: "Loading profile",
  profileErrorTitle: "Could not load profile",
  projectsTitle: "Projects",
  noProjects: (name) => `${name} hasn't added any projects yet.`,
  skillsTitle: "Skills",
  badgesTitle: "Badges",
  contactTitle: "Contact",
  contactNote: (roleLabel) =>
    `DSUC doesn't have built-in chat. Reach out via the social links shared by this ${roleLabel}.`,
  messageOnX: "Message on X",
  noContact: (name) => `${name} hasn't shared any contact links yet.`,
  viewSource: "View source",
  viewDemo: "View demo",
  techAria: "Technologies",
};

export function getMembersCopy(locale: Locale): MembersCopy {
  return locale === "en" ? EN : VI;
}
