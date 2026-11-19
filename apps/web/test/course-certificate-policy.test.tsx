// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CourseDetailView } from "@/components/academy/course-detail";
import { parseCourseDetail, type CourseDetail } from "@/lib/academy/catalog";
import { apiFetch } from "@/lib/api/client";

vi.mock("next/navigation", () => ({ usePathname: () => "/academy/rust" }));
vi.mock("@/lib/api/client", async () => ({
  ApiError: (await import("@/lib/api/errors")).ApiError,
  apiFetch: vi.fn(),
}));

const issuedAt = "2026-11-19T05:00:00.000Z";
const code = "DSUC-RA-7K2Q9F";
const certificate = { requirement: "Đạt mọi bài test chương.", earned_at: null };
const base: CourseDetail = {
  id: "rust", slug: "rust", title: "Rust", track: null, cover_url: null,
  lesson_count: 1, duration_minutes: 10, level: "beginner", track_key: null,
  description: null, progress: 100, mentor: null, track_position: null,
  tags: [], prerequisites: [], certificate,
  chapters: [{
    id: "chapter", number: 1, title: "Nền tảng", status: "completed",
    lock_reason: null, test_result: null,
    lessons: [{ id: "lesson", number: "1.1", title: "Bài đọc", kind: "reading", duration_minutes: 10, question_count: null, completed: true }],
  }],
};

describe("course certificate parser", () => {
  it.each([true, false])("preserves enabled=%s and the server's earned date", (enabled) => {
    expect(parseCourseDetail({ ...base, certificate: { ...certificate, enabled, earned_at: issuedAt } })?.certificate)
      .toEqual({ ...certificate, enabled, earned_at: issuedAt });
  });

  it("preserves an omitted optional flag without inventing an earned date at 100%", () => {
    const parsed = parseCourseDetail(base);
    expect(parsed?.certificate).toEqual(certificate);
    expect(parsed?.certificate).not.toHaveProperty("enabled");
    expect(base.certificate).toEqual(certificate);
  });
});

let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  vi.mocked(apiFetch).mockReset();
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.createElement("div"); document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

async function render(course: CourseDetail, certificates: unknown[] = []) {
  vi.mocked(apiFetch).mockImplementation(async <T,>(path: string): Promise<T> => {
    if (path === "/courses/rust") return course as T;
    if (path === "/me/certificates") return certificates as T;
    throw new Error(`Unexpected request: ${path}`);
  });
  await act(async () => root.render(<CourseDetailView />));
}

function certificateLinks() {
  return [...host.querySelectorAll("a")].filter((a) => a.textContent?.includes("Xem chứng chỉ"));
}

function expectReadOnlyRequests() {
  expect(vi.mocked(apiFetch).mock.calls.every(([, init]) => !init?.method || init.method === "GET")).toBe(true);
}

describe("course certificate policy", () => {
  it.each([true, undefined])("keeps the existing completion link with enabled=%s", async (enabled) => {
    const course = { ...base, certificate: { ...certificate, ...(enabled === undefined ? {} : { enabled }) } };
    await render(course);
    expect(certificateLinks().map((a) => a.getAttribute("href"))).toEqual(["#chung-chi"]);
    expect(host.textContent).toContain("Chứng chỉ khi hoàn thành");
    expect(host.textContent).not.toContain("Đã có chứng chỉ");
    expect(apiFetch).not.toHaveBeenCalledWith("/me/certificates");
    expect(course.certificate.earned_at).toBeNull();
    expectReadOnlyRequests();
  });

  it.each([true, false, undefined])("keeps learning before completion with enabled=%s", async (enabled) => {
    await render({
      ...base, progress: 40,
      certificate: { ...certificate, ...(enabled === undefined ? {} : { enabled }) },
      chapters: [{ ...base.chapters[0], status: "in_progress", lessons: [{ ...base.chapters[0].lessons[0], completed: false }] }],
    });
    expect(certificateLinks()).toHaveLength(0);
    const cta = host.querySelector("header a[href='/academy/rust/lesson']");
    expect(cta?.textContent).toContain("Học tiếp bài 1.1");
    expectReadOnlyRequests();
  });

  it.each([null, issuedAt])("suppresses certificate links and reads when disabled, earned_at=%s", async (earned_at) => {
    await render({ ...base, certificate: { ...certificate, enabled: false, earned_at } });
    expect(certificateLinks()).toHaveLength(0);
    expect(host.textContent).toContain("Khoá này không cấp chứng chỉ.");
    expect(host.textContent).not.toContain("Chứng chỉ khi hoàn thành");
    expect(host.textContent).not.toContain("Đã có chứng chỉ");
    expect(host.querySelector("header a")?.textContent).toContain("Ôn lại khoá");
    expect(apiFetch).not.toHaveBeenCalledWith("/me/certificates");
    expectReadOnlyRequests();
  });

  it("does not leave a certificate CTA when a disabled course has no open lessons", async () => {
    await render({ ...base, chapters: [], certificate: { ...certificate, enabled: false } });
    expect(host.querySelector("header a")).toBeNull();
    expect(certificateLinks()).toHaveLength(0);
  });

  it.each([true, undefined])("links only to the server-provided earned certificate with enabled=%s", async (enabled) => {
    await render({ ...base, certificate: { ...certificate, ...(enabled === undefined ? {} : { enabled }), earned_at: issuedAt } }, [
      { id: code, course_slug: "rust", course_title: "Rust", issued_at: issuedAt, certificate_url: null },
    ]);
    expect(certificateLinks().map((a) => a.getAttribute("href"))).toEqual([`/verify/${code}`, `/verify/${code}`]);
    expect(host.textContent).toContain("Đã có chứng chỉ");
    expect(apiFetch).toHaveBeenCalledWith("/me/certificates");
    expectReadOnlyRequests();
  });
});
