// Sample data for the signed-in home page in mock mode (NEXT_PUBLIC_API_MOCK=1).
// Each list can be replaced from the browser console, e.g. to see the empty states:
//   localStorage.setItem("dsuc.mockFeatured", "[]")
//   localStorage.setItem("dsuc.mockLearning", "[]")
//   localStorage.setItem("dsuc.mockCourses", "[]")
// Remove the key to get the sample data back.

import type { Course, FeaturedMember, LearningItem } from "./home";

export const MOCK_FEATURED_STORAGE_KEY = "dsuc.mockFeatured";
export const MOCK_LEARNING_STORAGE_KEY = "dsuc.mockLearning";
export const MOCK_COURSES_STORAGE_KEY = "dsuc.mockCourses";

const socials = (handle: string) => ({
  x: `https://x.com/${handle}`,
  github: `https://github.com/${handle}`,
  telegram: `https://t.me/${handle}`,
  website: null,
});

function member(
  n: number,
  handle: string,
  display_name: string,
  role: FeaturedMember["role"],
  department: string | null,
  position: string | null = null,
): FeaturedMember {
  return {
    id: `m-${n}`,
    handle,
    display_name,
    avatar_url: null,
    role,
    position,
    department,
    member_number: n,
    socials: socials(handle),
  };
}

export const MOCK_FEATURED: FeaturedMember[] = [
  member(1, "anhduong", "Nguyễn Ánh Dương", "member", "Technical", "president"),
  member(2, "minhkhoa", "Trần Minh Khoa", "member", "Technical", "corelead"),
  member(7, "thuha", "Phạm Thu Hà", "mentor", null),
  member(12, "hoangphuc", "Lê Hoàng Phúc", "member", "Technical"),
  member(15, "giabao", "Võ Gia Bảo", "member", "Business"),
  member(18, "quynhanh", "Đặng Quỳnh Anh", "member", "Media"),
  member(21, "tanloc", "Huỳnh Tấn Lộc", "mentor", "Product"),
  member(24, "ngocmai", "Bùi Ngọc Mai", "member", "Media"),
  member(3, "thanhtam", "Ngô Thanh Tâm", "member", "Business", "vice_president"),
  member(30, "ducanh", "Phan Đức Anh", "member", "Technical"),
  member(33, "khanhlinh", "Đỗ Khánh Linh", "member", "Media"),
  member(9, "quanghuy", "Trương Quang Huy", "mentor", "Technical"),
];

const course = (
  n: number,
  slug: string,
  title: string,
  track: string,
  lesson_count: number,
  duration_minutes: number,
  level: Course["level"] = "beginner",
): Course => ({
  id: `c-${n}`,
  slug,
  title,
  track,
  cover_url: `/images/mock/course-${n}.jpg`,
  lesson_count,
  duration_minutes,
  level,
});

const RUST = course(1, "rust-anchor-co-ban", "Rust & Anchor cho người mới", "Solana Developer", 12, 480);
const PRODUCT = course(2, "thiet-ke-san-pham-web3", "Thiết kế sản phẩm Web3", "Product", 12, 480);
const MEDIA = course(3, "viet-noi-dung-cong-dong", "Viết nội dung cho cộng đồng", "Media", 12, 480);

export const MOCK_COURSES: Course[] = [RUST, PRODUCT, MEDIA];

export const MOCK_LEARNING: LearningItem[] = [
  {
    course: RUST,
    progress: 30,
    next_lesson: { id: "l-2-3", number: "2.3", title: "Tạo token SPL đầu tiên", kind: "video", duration_minutes: 12 },
    last_activity_at: "2026-11-16T14:20:00.000Z",
    certificate_code: null,
  },
  {
    course: MEDIA,
    progress: 100,
    next_lesson: null,
    last_activity_at: "2026-11-02T09:00:00.000Z",
    certificate_code: null,
  },
];

export const MOCK_BADGES_STORAGE_KEY = "dsuc.mockBadges";

/** GET /me/badges sample: 3 of 12 earned. */
export const MOCK_BADGES = [
  { id: "b1", name: "Hoàn thành Rust cơ bản", description: null, icon: "award", icon_url: null, earned_at: "2026-10-12T09:00:00.000Z" },
  { id: "b2", name: "Hackathon đầu tiên", description: "Road to Colosseum", icon: "sparkle", icon_url: null, earned_at: "2026-09-20T09:00:00.000Z" },
  { id: "b3", name: "Mentor 1 buổi workshop", description: null, icon: "users", icon_url: null, earned_at: "2026-11-08T09:00:00.000Z" },
  { id: "b4", name: "Ship dự án đầu tiên", description: null, icon: "code", icon_url: null, earned_at: null },
  { id: "b5", name: "Viết bài đầu tiên", description: null, icon: "star", icon_url: null, earned_at: null },
  { id: "b6", name: "Tham gia 5 event", description: null, icon: "users", icon_url: null, earned_at: null },
  { id: "b7", name: "Top 3 hackathon", description: null, icon: "award", icon_url: null, earned_at: null },
  { id: "b8", name: "Hoàn thành lộ trình", description: null, icon: "award", icon_url: null, earned_at: null },
  { id: "b9", name: "Nhận bounty đầu tiên", description: null, icon: "sparkle", icon_url: null, earned_at: null },
  { id: "b10", name: "Mentor 5 buổi", description: null, icon: "users", icon_url: null, earned_at: null },
  { id: "b11", name: "Đóng góp mã nguồn CLB", description: null, icon: "code", icon_url: null, earned_at: null },
  { id: "b12", name: "Thành viên 1 năm", description: null, icon: "star", icon_url: null, earned_at: null },
];
