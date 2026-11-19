// Sample data for the member directory in mock mode. Replace the whole list from the console:
//   localStorage.setItem("dsuc.mockMembers", "[]")   // empty directory
// The list also holds one community user, to check that the directory leaves them out.

import { MOCK_FEATURED } from "./mock-home";

export const MOCK_MEMBERS_STORAGE_KEY = "dsuc.mockMembers";

const SKILLS: Record<string, string[]> = {
  Technical: ["Rust", "Anchor", "TypeScript", "Next.js"],
  Business: ["Pitching", "Partnership", "Tokenomics"],
  Media: ["Content", "Thiết kế", "Video"],
  Product: ["Figma", "User research", "Web3 UX"],
};

const PROJECT = {
  id: "p1",
  title: "Ví nhóm cho CLB sinh viên",
  result: "Giải 2 · Hackathon",
  description: "Ví multisig trên Solana giúp CLB quản lý quỹ sự kiện minh bạch. Ship ở Road to Colosseum.",
  image_url: "/images/mock/project-1.jpg",
  tags: ["Anchor", "Next.js"],
  repo_url: "https://github.com/dsuc/group-wallet",
  demo_url: null,
  sort_order: 1,
};

const PROJECT_2 = {
  id: "p2",
  title: "Bảng điểm danh event on-chain",
  result: "Demo day",
  description: "Check-in bằng ví nhúng, cấp huy hiệu tham dự cho thành viên.",
  image_url: "/images/mock/course-2.jpg",
  tags: ["Solana", "React"],
  repo_url: null,
  demo_url: "https://example.com/demo",
  sort_order: 2,
};

export const MOCK_MEMBERS = [
  ...MOCK_FEATURED.map((m, i) => ({
    ...m,
    skills: SKILLS[m.department ?? "Technical"] ?? SKILLS.Technical,
    title: m.role === "mentor" ? "Solana dev · Hướng dẫn lộ trình Developer" : null,
    bio:
      m.role === "mentor"
        ? "Viết smart contract bằng Anchor từ 2022. Mentor các nhóm DSUC đi hackathon, thích review code và giải thích vì sao."
        : "Đang build trên Solana cùng DSUC.",
    show_wallet: i % 3 === 0,
    solana_address: "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU",
    projects: i % 2 === 0 ? [PROJECT, PROJECT_2] : [],
    badges: [
      { id: "b1", name: m.role === "mentor" ? "Mentor 10 buổi" : "Hackathon đầu tiên", description: null, icon_url: null, icon: m.role === "mentor" ? "users" : "sparkle", earned_at: "2026-10-12T09:00:00.000Z" },
      { id: "b2", name: "Giám khảo hackathon", description: null, icon_url: null, icon: "award", earned_at: i % 2 === 0 ? "2026-09-01T09:00:00.000Z" : null },
    ],
  })),
  {
    id: "m-99",
    handle: "khachmoi",
    display_name: "Khách Mới",
    avatar_url: null,
    role: "community",
    position: null,
    department: null,
    member_number: 0,
    socials: null,
    skills: [],
  },
];
