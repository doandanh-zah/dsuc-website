// Academy in mock mode (NEXT_PUBLIC_API_MOCK=1): a fixed catalog plus the user's progress,
// which lives in localStorage under "dsuc.mockAcademy" so a reload keeps it.
//   localStorage.removeItem("dsuc.mockAcademy")                                   // back to the sample progress
//   localStorage.setItem("dsuc.mockAcademy", JSON.stringify({ v: 1, completed: {}, tests: {} }))  // nothing learned yet
//
// Contract: lib/academy/catalog.ts. Chapter n is locked until the test of chapter n-1 is passed.

import type { Chapter, CourseDetail, CourseSummary, LessonKind, Track } from "@/lib/academy/catalog";
import { normalizeAnswer, type AnswerResult, type LessonDetail, type Question } from "@/lib/academy/lesson";
import { mockLessonBody } from "./mock-academy-content";
import type { CourseLevel, LearningItem } from "./home";
import { ApiError } from "./errors";

export const MOCK_ACADEMY_STORAGE_KEY = "dsuc.mockAcademy";

// ---- Catalog ----

type LessonSeed = {
  id: string;
  title: string;
  kind: LessonKind;
  minutes?: number;
  questions?: number;
};

type ChapterSeed = { title: string; lessons: LessonSeed[] };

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
      L(`${prefix}-${ci + 1}-t`, `Bài test chương ${ci + 1}`, "test", 8),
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
          L("l-3-t", "Bài test chương 3", "test", 10),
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

/** Seed progress: Solana basics and the content course done, Rust & Anchor halfway through chapter 2. */
const SEED_STATE: MockAcademyState = {
  v: 1,
  completed: Object.fromEntries(
    [
      ...lessonIds("solana-tu-con-so-0"),
      ...lessonIds("viet-noi-dung-cong-dong"),
      "l-1-1",
      "l-1-2",
      "l-1-t",
      "l-2-1",
      "l-2-2",
    ].map((lessonId) => [lessonId, "2026-11-16T14:20:00.000Z"]),
  ),
  tests: {
    "l-1-t": [{ score: 9, total: 10, passed: true, at: "2026-11-15T10:00:00.000Z" }],
    ...Object.fromEntries(
      [...lessonIds("solana-tu-con-so-0"), ...lessonIds("viet-noi-dung-cong-dong")]
        .filter((lessonId) => lessonId.endsWith("-t"))
        .map((lessonId) => [lessonId, [{ score: 8, total: 8, passed: true, at: "2026-11-02T09:00:00.000Z" }]]),
    ),
  },
};

function lessonIds(slug: string): string[] {
  return (MOCK_ACADEMY_COURSES.find((c) => c.slug === slug)?.chapters ?? []).flatMap((ch) => ch.lessons.map((l) => l.id));
}

// ---- Progress state ----

export type MockTestResult = { score: number; total: number; passed: boolean; at: string };

export type MockAcademyState = {
  v: 1;
  /** lesson id → completed at. A test counts as completed once passed. */
  completed: Record<string, string>;
  /** test lesson id → submitted attempts, oldest first. */
  tests: Record<string, MockTestResult[]>;
  /** lesson id → question id → latest answer. */
  answers?: Record<string, Record<string, AnswerResult>>;
};

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export function readAcademyState(): MockAcademyState {
  try {
    const raw = globalThis.localStorage?.getItem(MOCK_ACADEMY_STORAGE_KEY);
    if (raw == null) return structuredClone(SEED_STATE);
    const parsed: unknown = JSON.parse(raw);
    if (isRecord(parsed) && isRecord(parsed.completed) && isRecord(parsed.tests)) {
      return { ...(parsed as MockAcademyState), v: 1 };
    }
  } catch {
    // fall through to the seed
  }
  return structuredClone(SEED_STATE);
}

export function writeAcademyState(state: MockAcademyState): void {
  try {
    globalThis.localStorage?.setItem(MOCK_ACADEMY_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage full or blocked: progress lasts until the next read only.
  }
}

// ---- Derived views ----

const minutesOf = (c: CourseSeed) =>
  c.chapters.flatMap((ch) => ch.lessons).reduce((sum, l) => sum + (l.minutes ?? (l.questions ? l.questions : 0)), 0);
const lessonCount = (c: CourseSeed) => c.chapters.reduce((sum, ch) => sum + ch.lessons.length, 0);

function trackTitle(key: string): string {
  return MOCK_TRACKS.find((t) => t.key === key)?.title ?? key;
}

function chaptersOf(seed: CourseSeed, state: MockAcademyState): Chapter[] {
  let previousTestPassed = true;
  return seed.chapters.map((ch, i) => {
    const lessons = ch.lessons.map((l, li) => ({
      id: l.id,
      number: `${i + 1}.${li + 1}`,
      title: l.title,
      kind: l.kind,
      duration_minutes: l.minutes ?? null,
      question_count: l.questions ?? null,
      completed: l.id in state.completed,
    }));
    const test = ch.lessons.find((l) => l.kind === "test");
    const attempts = test ? (state.tests[test.id] ?? []) : [];
    const best = attempts.reduce<MockTestResult | null>((b, a) => (!b || a.score > b.score ? a : b), null);
    const locked = !previousTestPassed;
    previousTestPassed = previousTestPassed && (test ? attempts.some((a) => a.passed) : true);
    const done = lessons.filter((l) => l.completed).length;
    return {
      id: `${seed.id}-ch${i + 1}`,
      number: i + 1,
      title: ch.title,
      status: locked ? "locked" : done === lessons.length ? "completed" : done > 0 ? "in_progress" : "not_started",
      lock_reason: locked ? `Mở khi đạt bài test chương ${i}` : null,
      test_result: best ? { score: best.score, total: best.total, passed: attempts.some((a) => a.passed) } : null,
      lessons: locked ? lessons.map((l) => ({ ...l, completed: false })) : lessons,
    } satisfies Chapter;
  });
}

function progressOf(seed: CourseSeed, state: MockAcademyState): number | null {
  const ids = seed.chapters.flatMap((ch) => ch.lessons.map((l) => l.id));
  const done = ids.filter((lessonId) => lessonId in state.completed).length;
  return done === 0 ? null : Math.round((done / ids.length) * 100);
}

function summaryOf(seed: CourseSeed, state: MockAcademyState): CourseSummary {
  return {
    id: seed.id,
    slug: seed.slug,
    title: seed.title,
    track: trackTitle(seed.track_key),
    track_key: seed.track_key,
    description: seed.description,
    cover_url: seed.cover_url,
    lesson_count: lessonCount(seed),
    duration_minutes: minutesOf(seed),
    level: seed.level,
    progress: progressOf(seed, state),
  };
}

export function mockCourseSummaries(state = readAcademyState()): CourseSummary[] {
  return MOCK_ACADEMY_COURSES.map((c) => summaryOf(c, state));
}

export function mockCourseDetail(slug: string, state = readAcademyState()): CourseDetail | null {
  const seed = MOCK_ACADEMY_COURSES.find((c) => c.slug === slug);
  if (!seed) return null;
  const inTrack = MOCK_ACADEMY_COURSES.filter((c) => c.track_key === seed.track_key);
  const summary = summaryOf(seed, state);
  const lastDone = Object.entries(state.completed)
    .filter(([lessonId]) => lessonIds(slug).includes(lessonId))
    .map(([, at]) => at)
    .sort()
    .at(-1);
  return {
    ...summary,
    mentor: seed.mentor,
    track_position: { index: inTrack.indexOf(seed) + 1, total: inTrack.length },
    tags: seed.tags,
    prerequisites: seed.prerequisites.flatMap((s) => {
      const pre = MOCK_ACADEMY_COURSES.find((c) => c.slug === s);
      return pre ? [{ slug: pre.slug, title: pre.title, completed: progressOf(pre, state) === 100 }] : [];
    }),
    certificate: {
      requirement: "Đạt mọi bài test chương từ 80% trở lên. Chứng chỉ hiện trên hồ sơ và có link xác minh.",
      earned_at: summary.progress === 100 ? (lastDone ?? null) : null,
    },
    chapters: chaptersOf(seed, state),
  };
}

/** GET /me/learning from the same progress, so HOME and Profile follow what the user does in the Academy. */
export function mockLearningFromAcademy(state = readAcademyState()): LearningItem[] {
  return MOCK_ACADEMY_COURSES.flatMap((seed) => {
    const detail = mockCourseDetail(seed.slug, state);
    if (!detail || detail.progress == null) return [];
    const next = detail.chapters
      .filter((c) => c.status !== "locked")
      .flatMap((c) => c.lessons)
      .find((l) => !l.completed);
    const ids = lessonIds(seed.slug);
    const last = Object.entries(state.completed)
      .filter(([lessonId]) => ids.includes(lessonId))
      .map(([, at]) => at)
      .sort()
      .at(-1);
    return [
      {
        course: summaryOf(seed, state),
        progress: detail.progress,
        next_lesson:
          detail.progress >= 100 || !next
            ? null
            : {
                id: next.id,
                number: next.number,
                title: next.title,
                kind: next.kind === "video" ? "video" : "text",
                duration_minutes: next.duration_minutes,
              },
        last_activity_at: last ?? "",
      },
    ];
  });
}

function findLesson(lessonId: string) {
  for (const seed of MOCK_ACADEMY_COURSES) {
    const flat = seed.chapters.flatMap((ch, ci) => ch.lessons.map((l, li) => ({ l, ci, li })));
    const index = flat.findIndex((x) => x.l.id === lessonId);
    if (index !== -1) return { seed, flat, index, ...flat[index] };
  }
  return null;
}

function bodyBody(init: RequestInit | undefined): Record<string, unknown> {
  try {
    const parsed: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : null;
    if (isRecord(parsed)) return parsed;
  } catch {
    // fall through
  }
  throw new ApiError(400, "bad_request", "Body không hợp lệ (mock).");
}

/** Looks the lesson up and refuses it while its chapter is locked, like the server does. */
function openLesson(lessonId: string, state: MockAcademyState) {
  const found = findLesson(lessonId);
  if (!found) throw new ApiError(404, "not_found", "Không tìm thấy bài học (mock).");
  const chapter = chaptersOf(found.seed, state)[found.ci];
  if (chapter.status === "locked") {
    throw new ApiError(403, "lesson_locked", chapter.lock_reason ?? "Chương này chưa mở.");
  }
  return { ...found, chapter };
}

export function mockLessonDetail(lessonId: string, state = readAcademyState()): LessonDetail {
  const { seed, flat, index, l, ci, li, chapter } = openLesson(lessonId, state);
  if (l.kind === "test") throw new ApiError(404, "not_found", "Bài test dùng /tests (mock).");
  const body = mockLessonBody(l.id, l.title, l.kind);
  const link = (i: number) => {
    const x = flat[i];
    return x ? { id: x.l.id, number: `${x.ci + 1}.${x.li + 1}`, title: x.l.title, kind: x.l.kind } : null;
  };
  const questions: Question[] = body.questions.map((q) => {
    if (q.type === "choice") return { id: q.id, type: q.type, prompt: q.prompt, options: q.options };
    if (q.type === "text") return { id: q.id, type: q.type, prompt: q.prompt };
    return q;
  });
  return {
    id: l.id,
    course_slug: seed.slug,
    course_title: seed.title,
    number: `${ci + 1}.${li + 1}`,
    title: l.title,
    kind: l.kind,
    duration_minutes: l.minutes ?? null,
    chapter: { number: ci + 1, title: chapter.title },
    completed: l.id in state.completed,
    prev: link(index - 1),
    next: link(index + 1),
    content: body.content,
    questions,
    answers: Object.values(state.answers?.[l.id] ?? {}),
  };
}

function completeLesson(lessonId: string) {
  const state = readAcademyState();
  const { seed, l } = openLesson(lessonId, state);
  if (l.kind === "test") throw new ApiError(400, "bad_request", "Bài test hoàn thành khi đạt (mock).");
  if (!(l.id in state.completed)) state.completed[l.id] = new Date().toISOString();
  writeAcademyState(state);
  return { completed: true, course_progress: progressOf(seed, state) ?? 0 };
}

function answerQuestion(lessonId: string, init: RequestInit | undefined): AnswerResult {
  const state = readAcademyState();
  const { l } = openLesson(lessonId, state);
  if (l.kind === "test") throw new ApiError(400, "bad_request", "Bài test nộp qua /tests (mock).");
  const body = bodyBody(init);
  const question = mockLessonBody(l.id, l.title, l.kind).questions.find((q) => q.id === body.question_id);
  if (!question) throw new ApiError(404, "not_found", "Không có câu hỏi này (mock).");
  if (question.type === "code") throw new ApiError(400, "bad_request", "Bài code chấm trong Playground (mock).");
  const answer = typeof body.answer === "string" ? body.answer.slice(0, 200) : "";
  if (!answer.trim()) throw new ApiError(400, "bad_request", "Chưa có đáp án.");
  const correct =
    question.type === "choice" ? answer === question.answer : normalizeAnswer(answer) === normalizeAnswer(question.answer);
  const result: AnswerResult = {
    question_id: question.id,
    answer,
    correct,
    correct_answer: question.answer,
    explanation: question.explanation,
  };
  state.answers = { ...state.answers, [l.id]: { ...state.answers?.[l.id], [question.id]: result } };
  writeAcademyState(state);
  return result;
}

/** Academy routes of the mock backend; returns `undefined` when the path is not an Academy path. */
export function mockAcademyFetch(
  method: string,
  pathname: string,
  search: URLSearchParams,
  init?: RequestInit,
): unknown {
  const lesson = /^\/lessons\/([^/]+)(\/complete|\/answers)?$/.exec(pathname);
  if (lesson) {
    const lessonId = decodeURIComponent(lesson[1]);
    if (method === "GET" && !lesson[2]) return mockLessonDetail(lessonId);
    if (method === "POST" && lesson[2] === "/complete") return completeLesson(lessonId);
    if (method === "POST" && lesson[2] === "/answers") return answerQuestion(lessonId, init);
  }
  if (method === "GET" && pathname === "/tracks") return MOCK_TRACKS;
  if (method === "GET" && pathname === "/courses") {
    const rows = mockCourseSummaries();
    const limit = Number(search.get("limit"));
    return Number.isInteger(limit) && limit > 0 ? rows.slice(0, limit) : rows;
  }
  if (method === "GET" && pathname.startsWith("/courses/")) {
    const detail = mockCourseDetail(decodeURIComponent(pathname.slice("/courses/".length)));
    if (!detail) throw new ApiError(404, "not_found", "Không tìm thấy khoá học (mock).");
    return detail;
  }
  return undefined;
}
