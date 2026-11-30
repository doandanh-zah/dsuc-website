// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CourseCard } from "@/components/academy/course-card";
import { CourseDetailView } from "@/components/academy/course-detail";
import { LessonView } from "@/components/academy/lesson/lesson-view";
import { CourseEditor } from "@/components/admin/courses/course-editor";
import type { CourseDetail } from "@/lib/academy/catalog";
import type { AdminCourse } from "@/lib/admin/courses";
import { ApiError, apiFetch } from "@/lib/api/client";

let currentPathname = "/academy/member-course";

vi.mock("next/navigation", () => ({
  usePathname: () => currentPathname,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock("@/lib/api/client", async () => ({
  ApiError: (await import("@/lib/api/errors")).ApiError,
  apiFetch: vi.fn(),
}));

const lockedCourse: CourseDetail = {
  id: "c-mem",
  slug: "member-course",
  title: "Khoá nội bộ DSUC",
  track: "Developer",
  cover_url: null,
  lesson_count: 2,
  duration_minutes: 30,
  level: "intermediate",
  track_key: "developer",
  description: "Dành riêng cho Member và Mentor.",
  visibility: "member_only",
  access_locked: true,
  progress: null,
  mentor: null,
  track_position: null,
  tags: [],
  prerequisites: [],
  certificate: { enabled: true, requirement: "Đạt bài test.", earned_at: null },
  chapters: [
    {
      id: "ch-1",
      number: 1,
      title: "Chương 1",
      status: "locked",
      lock_reason: "Khoá học dành riêng cho Member và Mentor DSUC.",
      test_result: null,
      lessons: [
        { id: "l-1", number: "1.1", title: "Bài mở đầu", kind: "video", duration_minutes: 15, question_count: null, completed: false },
      ],
    },
  ],
};

describe("CourseCard visibility badges", () => {
  const baseCourse = {
    id: "c-1",
    slug: "solana-core",
    title: "Solana Core",
    track: "Developer",
    cover_url: null,
    lesson_count: 5,
    duration_minutes: 60,
    level: "beginner" as const,
  };

  it("shows no member-only badge for public courses", () => {
    const html = renderToStaticMarkup(<CourseCard course={{ ...baseCourse, visibility: "public", access_locked: false }} />);
    expect(html).not.toContain("Chỉ Member &amp; Mentor");
    expect(html).toContain("Bắt đầu học");
  });

  it("shows Member & Mentor badge and syllabus CTA when access_locked is true", () => {
    const html = renderToStaticMarkup(
      <CourseCard course={{ ...baseCourse, visibility: "member_only", access_locked: true }} progress={50} />,
    );
    expect(html).toContain("Chỉ Member &amp; Mentor");
    expect(html).toContain("Xem giáo trình");
    expect(html).not.toContain("Bắt đầu học");
    expect(html).not.toContain("Học tiếp");
  });

  it("shows Member & Mentor badge with learning CTA when unlocked for members", () => {
    const html = renderToStaticMarkup(
      <CourseCard course={{ ...baseCourse, visibility: "member_only", access_locked: false }} />,
    );
    expect(html).toContain("Chỉ Member &amp; Mentor");
    expect(html).toContain("Bắt đầu học");
  });
});

let root: Root;
let host: HTMLDivElement;

beforeEach(() => {
  vi.mocked(apiFetch).mockReset();
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

describe("CourseDetailView access_locked state", () => {
  it("shows locked banner with Apply CTA and hides start-learning CTA", async () => {
    currentPathname = "/academy/member-course";
    vi.mocked(apiFetch).mockImplementation(async <T,>(path: string): Promise<T> => {
      if (path === "/courses/member-course") return lockedCourse as T;
      throw new Error(`Unexpected request: ${path}`);
    });

    await act(async () => root.render(<CourseDetailView />));

    expect(host.textContent).toContain("Chỉ Member & Mentor");
    expect(host.textContent).toContain("Khoá học dành riêng cho Member và Mentor DSUC");
    const applyLink = host.querySelector("a[href='/apply']");
    expect(applyLink).not.toBeNull();
    expect(host.textContent).not.toContain("Bắt đầu học");
    expect(host.textContent).not.toContain("Học tiếp");
    expect(host.textContent).toContain("Chương 1");
  });
});

describe("LessonView 403 members_only state", () => {
  it("shows Member & Mentor locked screen with Apply CTA and back-to-course link", async () => {
    currentPathname = "/academy/member-course/l-1";
    vi.mocked(apiFetch).mockImplementation(async <T,>(path: string): Promise<T> => {
      if (path === "/lessons/l-1") throw new ApiError(403, "members_only", "Khoá học dành riêng cho Member và Mentor DSUC.");
      if (path === "/courses/member-course") return lockedCourse as T;
      throw new Error(`Unexpected request: ${path}`);
    });

    await act(async () => root.render(<LessonView />));

    expect(host.textContent).toContain("Khoá học dành riêng cho Member và Mentor");
    expect(host.querySelector("a[href='/apply']")).not.toBeNull();
    expect(host.querySelector("a[href='/academy/member-course']")).not.toBeNull();
  });
});

describe("Admin CourseEditor visibility setting", () => {
  it("reads and patches visibility without sending conflicting members_only", async () => {
    currentPathname = "/admin/courses/c-1";
    const adminCourse: AdminCourse = {
      id: "c-1",
      status: "draft",
      created_at: "2026-11-01T00:00:00.000Z",
      updated_at: "2026-11-02T00:00:00.000Z",
      published_at: null,
      learner_count: 0,
      pending_changes: 1,
      published: null,
      draft: {
        slug: "solana-core",
        title: "Solana Core",
        track_key: "developer",
        description: "Intro",
        cover_url: null,
        certificate: true,
        sequential: true,
        members_only: false,
        visibility: "public",
        chapters: [],
      },
    };
    const patches: Record<string, unknown>[] = [];
    vi.mocked(apiFetch).mockImplementation(async <T,>(path: string, init?: RequestInit): Promise<T> => {
      if (path === "/admin/courses/c-1" && (!init?.method || init.method === "GET")) return adminCourse as T;
      if (path === "/admin/tracks") return [{ key: "developer", title: "Developer", description: null, course_count: 1 }] as T;
      if (path === "/admin/courses/c-1" && init?.method === "PATCH") {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        patches.push(body);
        return {
          ...adminCourse,
          updated_at: "2026-11-03T00:00:00.000Z",
          draft: { ...adminCourse.draft, visibility: "member_only", members_only: true },
        } as T;
      }
      throw new Error(`Unexpected request: ${init?.method ?? "GET"} ${path}`);
    });

    await act(async () => root.render(<CourseEditor />));

    const selects = [...host.querySelectorAll("select")];
    const accessSelect = selects.find((s) => [...s.options].some((o) => o.value === "member_only"));
    expect(accessSelect).toBeDefined();
    expect(accessSelect?.value).toBe("public");

    await act(async () => {
      if (!accessSelect) return;
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set;
      setter?.call(accessSelect, "member_only");
      accessSelect.dispatchEvent(new Event("change", { bubbles: true }));
    });

    const saveBtn = [...host.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Lưu nháp");
    expect(saveBtn).toBeDefined();
    await act(async () => {
      saveBtn?.click();
    });

    expect(patches).toHaveLength(1);
    expect(patches[0].visibility).toBe("member_only");
    expect(patches[0]).not.toHaveProperty("members_only");
  });
});
