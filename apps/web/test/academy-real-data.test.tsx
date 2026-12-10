// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AcademyCatalog } from "@/components/academy/academy-catalog";
import { AcademySection } from "@/components/home/academy-section";
import { PlaygroundView } from "@/components/academy/playground/playground-view";
import { apiFetch } from "@/lib/api/client";
import { ApiError } from "@/lib/api/errors";
import { mockPlaygroundFetch, MOCK_EXERCISE_ID } from "@/lib/api/mock-playground";
import { parseAnswerResult, parseLessonDetail } from "@/lib/academy/lesson";
import { parseTestResult } from "@/lib/academy/test";
import { parseExercise, parseSubmissionResult } from "@/lib/playground/exercise";

const navigation = vi.hoisted(() => {
  vi.stubEnv("NEXT_PUBLIC_API_MOCK", "0");
  return { search: "", replace: vi.fn(), dynamic: vi.fn() };
});
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(navigation.search),
  usePathname: () => "/academy", useRouter: () => ({ replace: navigation.replace }),
}));
vi.mock("next/dynamic", () => ({ default: navigation.dynamic }));
vi.mock("@/lib/api/client", async () => ({
  ApiError: (await import("@/lib/api/errors")).ApiError, apiFetch: vi.fn(),
}));

let host: HTMLDivElement, root: Root;
const course = {
  id: "published-course", slug: "published-course", title: "Khoá học từ API", track: null,
  track_key: null, cover_url: null, lesson_count: 0, duration_minutes: 0, level: "beginner",
  description: null, progress: null,
};
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.mocked(apiFetch).mockReset();
  navigation.search = "";
  navigation.replace.mockReset();
  localStorage.clear();
  for (const key of ["dsuc.mockAcademy", "dsuc.mockAcademyCatalog", "dsuc.mockCourses", "dsuc.mockLearning", "dsuc.mockBadges"])
    localStorage.setItem(key, JSON.stringify([{ title: "Poisoned local demo", progress: 100 }]));
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks(); });
afterAll(() => vi.unstubAllEnvs());
async function render(node: Parameters<Root["render"]>[0]) { await act(async () => root.render(node)); }
async function retry() {
  const button = [...host.querySelectorAll("button")].find((b) => b.textContent === "Thử lại");
  expect(button).toBeDefined();
  await act(async () => button!.click());
}

describe("API-only Academy catalog", () => {
  it("shows loading without borrowing local courses or tracks", async () => {
    vi.mocked(apiFetch).mockImplementation(() => new Promise(() => {}));
    await render(<AcademyCatalog />);
    expect(host.querySelector('[aria-label="Đang tải khoá học"]')).not.toBeNull();
    expect(host.textContent).not.toContain("Chưa có khoá học nào");
    expect(host.textContent).not.toContain("Poisoned local demo");
    expect(host.querySelector('a[href^="/academy/"]')).toBeNull();
  });

  it("keeps a successful empty catalog empty despite persisted mock state", async () => {
    vi.mocked(apiFetch).mockResolvedValue([]);
    const getItem = vi.spyOn(Storage.prototype, "getItem");
    await render(<AcademyCatalog />);
    expect(host.textContent).toContain("Chưa có khoá học nào");
    expect(host.querySelector('a[href^="/academy/"]')).toBeNull();
    expect(getItem).not.toHaveBeenCalled();
    expect(host.textContent).not.toMatch(/Poisoned|Developer|Product|Media|Rust/);
  });

  it("keeps endpoint failure distinct from empty and retries the catalog", async () => {
    vi.mocked(apiFetch).mockRejectedValue(new Error("Kết nối chưa sẵn sàng."));
    await render(<AcademyCatalog />);
    expect(host.textContent).toContain("Không tải được khoá học");
    expect(host.textContent).toContain("Không tải được lộ trình");
    expect(host.textContent).not.toContain("Chưa có khoá học nào");
    vi.mocked(apiFetch).mockResolvedValue([]);
    await retry();
    expect(host.textContent).toContain("Chưa có khoá học nào");
    expect(vi.mocked(apiFetch).mock.calls.map(([path]) => path)).toEqual(["/tracks", "/courses", "/tracks", "/courses"]);
  });

  it("retains actual courses when only tracks fail, without invented tracks", async () => {
    vi.mocked(apiFetch).mockImplementation(async <T,>(path: string) => {
      if (path.startsWith("/tracks")) throw new Error("Lộ trình chưa tải được.");
      return [course] as T;
    });
    await render(<AcademyCatalog />);
    expect(host.textContent).toContain(course.title);
    expect(host.textContent).toContain("Không tải được lộ trình");
    expect(host.textContent).not.toMatch(/Developer|Product|Media|Poisoned/);
    expect(host.querySelector('select[aria-label="Lọc theo lộ trình"]')).toBeNull();
  });

  it("syncs status dropdown, track dropdown, and clear button with URL params", async () => {
    const tracks = [
      { key: "dev", title: "Solana Developer", description: null },
      { key: "design", title: "Web3 Design", description: null },
    ];
    const courses = [
      { ...course, id: "c1", slug: "c1", title: "Rust 101", track_key: "dev", progress: 40 },
      { ...course, id: "c2", slug: "c2", title: "UI 101", track_key: "design", progress: 100 },
    ];
    vi.mocked(apiFetch).mockImplementation(async <T,>(path: string) =>
      (path.startsWith("/tracks") ? tracks : courses) as T,
    );

    const changeSelect = async (el: HTMLSelectElement, value: string) => {
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set?.call(el, value);
        el.dispatchEvent(new Event("change", { bubbles: true }));
      });
    };

    await render(<AcademyCatalog />);

    const statusSelect = host.querySelector<HTMLSelectElement>('select[aria-label="Lọc theo trạng thái"]');
    const trackSelect = host.querySelector<HTMLSelectElement>('select[aria-label="Lọc theo lộ trình"]');
    expect(statusSelect).not.toBeNull();
    expect(trackSelect).not.toBeNull();
    expect([...statusSelect!.options].map((o) => o.value)).toEqual(["", "in_progress", "completed"]);
    expect([...trackSelect!.options].map((o) => o.value)).toEqual(["", "dev", "design"]);
    expect([...host.querySelectorAll("button")].find((b) => b.textContent === "Xoá lọc")).toBeUndefined();

    await changeSelect(statusSelect!, "in_progress");
    expect(navigation.replace).toHaveBeenLastCalledWith("/academy?status=in_progress", { scroll: false });

    await changeSelect(trackSelect!, "dev");
    expect(navigation.replace).toHaveBeenLastCalledWith("/academy?track=dev", { scroll: false });

    navigation.search = "status=completed&track=design";
    await render(<AcademyCatalog key="filtered" />);
    expect(host.querySelector<HTMLSelectElement>('select[aria-label="Lọc theo trạng thái"]')?.value).toBe("completed");
    expect(host.querySelector<HTMLSelectElement>('select[aria-label="Lọc theo lộ trình"]')?.value).toBe("design");
    expect(host.textContent).toContain("UI 101");
    expect(host.textContent).not.toContain("Rust 101");

    const clearBtn = [...host.querySelectorAll("button")].find((b) => b.textContent === "Xoá lọc");
    expect(clearBtn).toBeDefined();
    await act(async () => clearBtn!.click());
    expect(navigation.replace).toHaveBeenLastCalledWith("/academy", { scroll: false });
  });
});

describe("HOME Academy", () => {
  it("distinguishes loading, successful empty, and failed reads", async () => {
    vi.mocked(apiFetch).mockImplementation(() => new Promise(() => {}));
    await render(<AcademySection id="loading" />);
    expect(host.querySelector('[aria-label="Đang tải khoá học"]')).not.toBeNull();
    await render(<AcademySection key="empty" id="empty" />);
    vi.mocked(apiFetch).mockResolvedValue([]);
    await render(<AcademySection key="loaded" id="loaded" />);
    expect(host.textContent).toContain("Chưa có khoá học nào");
    vi.mocked(apiFetch).mockRejectedValue(new Error("Tải dữ liệu bị lỗi."));
    await render(<AcademySection key="failed" id="failed" />);
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("Không tải được dữ liệu Academy");
    expect(host.textContent).not.toContain("Chưa có khoá học nào");
    vi.mocked(apiFetch).mockClear();
    vi.mocked(apiFetch).mockResolvedValue([]);
    await retry();
    expect(vi.mocked(apiFetch).mock.calls.map(([path]) => path)).toEqual(["/me/learning", "/courses?limit=3"]);
    expect(host.textContent).toContain("Chưa có khoá học nào");
    expect(host.textContent).not.toContain("Poisoned");
  });

  it("renders only successful API courses when progress is unavailable", async () => {
    vi.mocked(apiFetch).mockImplementation(async <T,>(path: string) => {
      if (path.startsWith("/me/learning")) throw new Error("Chưa tải được tiến độ.");
      return [course] as T;
    });
    await render(<AcademySection id="partial" />);
    expect(host.textContent).toContain(course.title);
    expect(host.querySelector('[role="alert"]')).not.toBeNull();
    expect(host.querySelector('[role="progressbar"]')).toBeNull();
    expect(host.textContent).not.toContain("Poisoned");
  });
});

describe("real Playground stays closed", () => {
  it("requires an explicit exercise and never supplies a default counter", async () => {
    await render(<PlaygroundView />);
    expect(host.textContent).toContain("Chưa chọn bài tập");
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it("keeps loading, 404, 403 and error responses out of the editor", async () => {
    navigation.search = "exercise=published-exercise";
    vi.mocked(apiFetch).mockImplementation(() => new Promise(() => {}));
    await render(<PlaygroundView />);
    expect(host.querySelector('[aria-label="Đang tải Playground"]')).not.toBeNull();
    for (const [status, title] of [[404, "Không tìm thấy bài tập"], [403, "Bài tập chưa mở"], [503, "Không tải được bài tập"]] as const) {
      vi.mocked(apiFetch).mockRejectedValue(new ApiError(status, "unavailable", "Chưa sẵn sàng."));
      await render(<PlaygroundView key={status} />);
      expect(host.textContent).toContain(title);
      expect(host.querySelector("iframe,textarea,[role=textbox]")).toBeNull();
    }
    expect(navigation.dynamic).not.toHaveBeenCalled();
  });

  it("does not load execution, create a wallet or offer grading for a returned exercise", async () => {
    navigation.search = `exercise=${MOCK_EXERCISE_ID}`;
    vi.mocked(apiFetch).mockResolvedValue(mockPlaygroundFetch("GET", `/exercises/${MOCK_EXERCISE_ID}`));
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    await render(<PlaygroundView />);
    expect(host.textContent).toContain("Playground chưa sẵn sàng");
    expect(host.querySelector("button,iframe,textarea")).toBeNull();
    expect(setItem).not.toHaveBeenCalled();
    expect(navigation.dynamic).not.toHaveBeenCalled();
    expect(vi.mocked(apiFetch).mock.calls.every(([, init]) => !init?.method)).toBe(true);
  });
});

describe("server-authoritative learning results", () => {
  it("discards solution keys while retaining the user's answer and server outcome", () => {
    const raw = { question_id: "q", answer: "my answer", correct: false, correct_answer: "private key", explanation: "private explanation" };
    expect(parseAnswerResult(raw)).toEqual({ ...raw, correct_answer: null, explanation: null });
    const result = parseTestResult({ attempt_id: "api-attempt", score: 0, total: 1, percent: 0, passed: false,
      review: [{ ...raw, prompt: "Question", number: 1, your_answer: raw.answer, lesson: null }] });
    expect(result?.review[0]).toMatchObject({ correct: false, your_answer: "my answer", correct_answer: null, explanation: null });
    expect(parseLessonDetail(null)).toBeNull();
  });

  it("rejects a non-devnet exercise rather than relabeling it", () => {
    const raw = mockPlaygroundFetch("GET", `/exercises/${MOCK_EXERCISE_ID}`) as Record<string, unknown>;
    expect(parseExercise(raw)).not.toBeNull();
    expect(parseExercise({ ...raw, cluster: "mainnet-beta" })).toBeNull();
    expect(parseExercise({ ...raw, cluster: undefined })).toBeNull();
  });

  it("requires real submission counts and time and rejects contradictory acceptance", () => {
    const valid = { accepted: true, passed: 3, total: 3, submitted_at: "2026-11-20T08:00:00Z", message: null };
    expect(parseSubmissionResult(valid)).toEqual(valid);
    for (const patch of [{ passed: undefined }, { total: undefined }, { submitted_at: null }, { submitted_at: "bad" }, { passed: 2 }, { passed: 0, total: 0 }, { passed: 4 }, { passed: 1.5 }])
      expect(parseSubmissionResult({ ...valid, ...patch })).toBeNull();
    expect(parseSubmissionResult({ ...valid, accepted: false, passed: 0, total: 3 })).toMatchObject({ accepted: false, passed: 0, total: 3 });
  });
});
