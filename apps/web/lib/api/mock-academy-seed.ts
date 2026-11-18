// Starting catalog of the Academy mock: tracks and courses as first published. The admin course
// editor copies this into its store (./mock-academy-store.ts) on first use; learners and admins then
// read that store, so edits made in /admin/courses show up in /academy (mock mode).

import type { LessonKind, Track } from "@/lib/academy/catalog";
import type { CourseLevel } from "./home";

export type LessonSeed = {
  id: string;
  title: string;
  kind: LessonKind;
  minutes?: number;
  questions?: number;
};

export type ChapterSeed = { id?: string; title: string; lessons: LessonSeed[] };

export type CourseSeed = {
  id: string;
  slug: string;
  title: string;
  track_key: string;
  description: string;
  cover_url: string;
  level: CourseLevel;
  mentor: { handle: string | null; display_name: string } | null;
  tags: string[];
  prerequisites: string[];
  chapters: ChapterSeed[];
  /** Set by the admin editor (defaults: certificate on, sequential on, open to every account). */
  certificate?: boolean;
  sequential?: boolean;
  members_only?: boolean;
};

export const MOCK_TRACKS: Track[] = [
  { key: "developer", title: "Developer", description: "Rust, Anchor, dApp trên Solana." },
  { key: "product", title: "Product", description: "Từ ý tưởng tới sản phẩm người dùng cần." },
  { key: "media", title: "Media", description: "Kể chuyện, thiết kế, quay dựng." },
];

const L = (id: string, title: string, kind: LessonKind, n: number): LessonSeed =>
  kind === "test" || kind === "quiz" ? { id, title, kind, questions: n } : { id, title, kind, minutes: n };

/** A short course: each chapter has a few lessons and ends with a chapter test. */
function shortCourse(prefix: string, chapters: [string, [string, LessonKind, number][]][]): ChapterSeed[] {
  return chapters.map(([title, lessons], ci) => ({
    title,
    lessons: [
      ...lessons.map(([t, kind, n], li) => L(`${prefix}-${ci + 1}-${li + 1}`, t, kind, n)),
      L(`${prefix}-${ci + 1}-t`, `Bài test chương ${ci + 1}`, "test", 4),
    ],
  }));
}

export const MOCK_ACADEMY_COURSES: CourseSeed[] = [
  {
    id: "c-4",
    slug: "solana-tu-con-so-0",
    title: "Solana từ con số 0",
    track_key: "developer",
    description: "Ví, giao dịch, account và phí trên Solana, giải thích cho người chưa từng viết smart contract.",
    cover_url: "/images/act-01.jpg",
    level: "beginner",
    mentor: { handle: "quanghuy", display_name: "Trương Quang Huy" },
    tags: ["Solana", "Web3"],
    prerequisites: [],
    chapters: shortCourse("s0", [
      ["Blockchain là gì", [["Sổ cái chung", "video", 9], ["Ví và khoá", "reading", 8]]],
      ["Account và giao dịch", [["Mọi thứ là account", "video", 12], ["Đọc một giao dịch trên Explorer", "reading", 10]]],
    ]),
  },
  {
    id: "c-1",
    slug: "rust-anchor-co-ban",
    title: "Rust & Anchor cho người mới",
    track_key: "developer",
    description: "Viết chương trình Solana đầu tiên bằng Anchor: account, PDA, token SPL. Mỗi chương kết thúc bằng một bài test.",
    cover_url: "/images/mock/course-1.jpg",
    level: "beginner",
    mentor: { handle: "thuha", display_name: "Phạm Thu Hà" },
    tags: ["Rust", "Anchor", "SPL"],
    prerequisites: ["solana-tu-con-so-0"],
    chapters: [
      {
        title: "Nền tảng Solana",
        lessons: [
          L("l-1-1", "Account và chương trình", "video", 10),
          L("l-1-2", "Cài môi trường Anchor", "reading", 8),
          L("l-1-t", "Bài test chương 1", "test", 10),
        ],
      },
      {
        title: "Token SPL",
        lessons: [
          L("l-2-1", "Mint và token account", "video", 14),
          L("l-2-2", "Mint token bằng CPI", "reading", 15),
          L("l-2-3", "Tạo token SPL đầu tiên", "video", 12),
          L("l-2-4", "Tóm tắt token SPL", "slide", 6),
          L("l-2-t", "Bài test chương 2", "test", 8),
        ],
      },
      {
        title: "PDA và CPI",
        lessons: [
          L("l-3-1", "PDA là gì", "video", 11),
          L("l-3-2", "Gọi chương trình khác (CPI)", "reading", 25),
          L("l-3-3", "Ôn tập PDA", "quiz", 5),
          L("l-3-t", "Bài test chương 3", "test", 6),
        ],
      },
    ],
  },
  {
    id: "c-5",
    slug: "viet-dapp-voi-nextjs",
    title: "Viết dApp với Next.js",
    track_key: "developer",
    description: "Kết nối ví, đọc account và gửi giao dịch từ một ứng dụng Next.js.",
    cover_url: "/images/mock/course-3.jpg",
    level: "intermediate",
    mentor: { handle: "tanloc", display_name: "Huỳnh Tấn Lộc" },
    tags: ["Next.js", "TypeScript", "Wallet"],
    prerequisites: ["rust-anchor-co-ban"],
    chapters: shortCourse("nx", [
      ["Khung dự án", [["Tạo dự án và kết nối ví", "video", 15], ["Cấu trúc thư mục", "reading", 10]]],
      ["Đọc dữ liệu on-chain", [["Đọc account bằng @solana/kit", "reading", 18], ["Hiển thị số dư", "video", 12]]],
      ["Gửi giao dịch", [["Ký và gửi", "video", 16], ["Xử lý lỗi giao dịch", "slide", 8]]],
    ]),
  },
  {
    id: "c-2",
    slug: "thiet-ke-san-pham-web3",
    title: "Thiết kế sản phẩm Web3",
    track_key: "product",
    description: "Tìm vấn đề đáng giải, viết đặc tả và đo xem sản phẩm có ai dùng không.",
    cover_url: "/images/mock/course-2.jpg",
    level: "beginner",
    mentor: { handle: "tanloc", display_name: "Huỳnh Tấn Lộc" },
    tags: ["Product", "UX"],
    prerequisites: [],
    chapters: shortCourse("pd", [
      ["Vấn đề trước, giải pháp sau", [["Phỏng vấn 5 người dùng", "video", 12], ["Viết bản đặc tả một trang", "reading", 10]]],
      ["Ra mắt nhỏ", [["Chọn chỉ số", "slide", 8], ["Đọc số liệu tuần đầu", "reading", 9]]],
    ]),
  },
  {
    id: "c-6",
    slug: "nghien-cuu-nguoi-dung",
    title: "Nghiên cứu người dùng",
    track_key: "product",
    description: "Lên kế hoạch phỏng vấn, ghi chép và rút ra điều người dùng thật sự cần.",
    cover_url: "/images/act-02.jpg",
    level: "beginner",
    mentor: null,
    tags: ["Research"],
    prerequisites: [],
    chapters: shortCourse("ur", [
      ["Chuẩn bị phỏng vấn", [["Câu hỏi mở", "video", 10], ["Kịch bản phỏng vấn", "reading", 8]]],
    ]),
  },
  {
    id: "c-3",
    slug: "viet-noi-dung-cong-dong",
    title: "Viết nội dung cho cộng đồng",
    track_key: "media",
    description: "Viết bài, thread và recap sự kiện sao cho người ngoài ngành vẫn đọc hết.",
    cover_url: "/images/act-05.jpg",
    level: "beginner",
    mentor: { handle: "ngocmai", display_name: "Bùi Ngọc Mai" },
    tags: ["Content", "X"],
    prerequisites: [],
    chapters: shortCourse("ct", [
      ["Viết cho người đọc", [["Một ý một bài", "video", 8], ["Viết thread", "reading", 10]]],
      ["Recap sự kiện", [["Chọn ảnh và trích dẫn", "slide", 6], ["Đăng đúng lúc", "reading", 6]]],
    ]),
  },
];
