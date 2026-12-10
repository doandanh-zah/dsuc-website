// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TrackCard } from "@/components/academy/track-card";
import { TrackDetail, trackKeyFromPath } from "@/components/academy/track-detail";
import { apiFetch } from "@/lib/api/client";

const nav = vi.hoisted(() => ({ path: "/academy/tracks/solana-bootcamp" }));

vi.hoisted(() => {
  vi.stubEnv("NEXT_PUBLIC_API_MOCK", "0");
});

vi.mock("next/navigation", () => ({
  usePathname: () => nav.path,
}));

vi.mock("@/lib/api/client", async () => ({
  ApiError: (await import("@/lib/api/errors")).ApiError,
  apiFetch: vi.fn(),
}));

let host: HTMLDivElement;
let root: Root;

const TRACKS = [
  {
    key: "solana-bootcamp-2026",
    title: "Solana Developer Bootcamp 2026 – Vietnamese Edition",
    description: "Lộ trình thực chiến xây dựng ứng dụng Solana từ nền tảng đến triển khai sản phẩm.",
  },
  {
    key: "business-entrepreneurship",
    title: "Business & Entrepreneurship – Vietnamese Edition",
    description: "Tư duy sản phẩm, gọi vốn và tăng trưởng cho builder Web3.",
  },
];

const COURSES = [
  {
    id: "c1",
    slug: "solana-intro",
    title: "Nhập môn Solana",
    track: "Solana Developer Bootcamp 2026 – Vietnamese Edition",
    track_key: "solana-bootcamp-2026",
    cover_url: null,
    lesson_count: 8,
    duration_minutes: 90,
    level: "beginner",
    description: "Kiến thức nền tảng về tài khoản và giao dịch.",
    progress: 100,
  },
  {
    id: "c2",
    slug: "anchor-essentials",
    title: "Lập trình Anchor cơ bản",
    track: "Solana Developer Bootcamp 2026 – Vietnamese Edition",
    track_key: "solana-bootcamp-2026",
    cover_url: null,
    lesson_count: 10,
    duration_minutes: 120,
    level: "intermediate",
    description: "Xây dựng và kiểm thử chương trình Anchor.",
    progress: 40,
  },
  {
    id: "c3",
    slug: "web3-product",
    title: "Chiến lược sản phẩm Web3",
    track: "Business & Entrepreneurship – Vietnamese Edition",
    track_key: "business-entrepreneurship",
    cover_url: null,
    lesson_count: 6,
    duration_minutes: 60,
    level: "beginner",
    description: "Định vị sản phẩm và go-to-market.",
    progress: 0,
  },
];

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  nav.path = "/academy/tracks/solana-bootcamp";
  vi.mocked(apiFetch).mockReset();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.restoreAllMocks();
});

afterAll(() => vi.unstubAllEnvs());

async function render(node: Parameters<Root["render"]>[0]) {
  await act(async () => root.render(node));
}

describe("TrackCard", () => {
  it("renders as a link to the dedicated track page with overflow-safe classes", async () => {
    await render(
      <TrackCard
        track={{
          key: "solana bootcamp/2026",
          title: "Solana Developer Bootcamp 2026 – Vietnamese Edition",
          description: "Lộ trình thực chiến xây dựng ứng dụng Solana.",
          course_count: 2,
          progress: 70,
        }}
        index={0}
      />,
    );

    expect(host.querySelector("button")).toBeNull();
    const link = host.querySelector('a[href="/academy/tracks/solana%20bootcamp%2F2026"]');
    expect(link).not.toBeNull();
    expect(link?.className).toContain("min-w-0");
    expect(link?.className).toContain("max-w-full");
    expect(link?.textContent).toContain("Solana Developer Bootcamp 2026 – Vietnamese Edition");
    expect(link?.textContent).toContain("2 khoá");
    expect(link?.textContent).toContain("Xem lộ trình");
    expect(host.querySelector('[role="progressbar"]')?.getAttribute("aria-valuenow")).toBe("70");
    const heading = [...host.querySelectorAll("span")].find(
      (el) => el.textContent === "Solana Developer Bootcamp 2026 – Vietnamese Edition",
    );
    expect(heading?.className).toContain("font-display");
    expect(heading?.className).toContain("uppercase");
    expect(heading?.className).toContain("break-words");
  });
});

describe("TrackDetail", () => {
  function mockCatalogResponses() {
    vi.mocked(apiFetch).mockImplementation(async <T,>(path: string) => {
      if (path === "/tracks") return TRACKS as T;
      if (path === "/courses") return COURSES as T;
      throw new Error(`Unexpected path: ${path}`);
    });
  }

  it("renders only courses belonging to the requested track along with header and progress", async () => {
    mockCatalogResponses();
    await render(<TrackDetail trackKey={encodeURIComponent("solana-bootcamp-2026")} />);

    const backLink = host.querySelector('a[href="/academy"]');
    expect(backLink).not.toBeNull();
    expect(backLink?.textContent).toContain("Quay lại Academy");

    const title = host.querySelector("h1");
    expect(title?.textContent).toBe("Solana Developer Bootcamp 2026 – Vietnamese Edition");
    expect(title?.className).toContain("font-display");
    expect(title?.className).toContain("uppercase");
    expect(title?.className).toContain("break-words");
    expect(host.textContent).toContain("Lộ trình thực chiến xây dựng ứng dụng Solana");
    expect(host.textContent).toContain("2 khoá học");

    const progressBars = host.querySelectorAll('[role="progressbar"]');
    expect(progressBars[0]?.getAttribute("aria-valuenow")).toBe("70");

    expect(host.textContent).toContain("Nhập môn Solana");
    expect(host.textContent).toContain("Lập trình Anchor cơ bản");
    expect(host.textContent).not.toContain("Chiến lược sản phẩm Web3");
  });

  it("filters courses inside the track by status", async () => {
    mockCatalogResponses();
    await render(<TrackDetail trackKey="solana-bootcamp-2026" />);

    const inProgressBtn = [...host.querySelectorAll("button")].find((b) => b.textContent === "Đang học");
    const completedBtn = [...host.querySelectorAll("button")].find((b) => b.textContent === "Hoàn thành");
    const allBtn = [...host.querySelectorAll("button")].find((b) => b.textContent === "Tất cả");
    expect(inProgressBtn).toBeDefined();
    expect(completedBtn).toBeDefined();
    expect(allBtn).toBeDefined();

    await act(async () => inProgressBtn!.click());
    expect(host.textContent).toContain("Lập trình Anchor cơ bản");
    expect(host.textContent).not.toContain("Nhập môn Solana");

    await act(async () => completedBtn!.click());
    expect(host.textContent).toContain("Nhập môn Solana");
    expect(host.textContent).not.toContain("Lập trình Anchor cơ bản");

    await act(async () => allBtn!.click());
    expect(host.textContent).toContain("Nhập môn Solana");
    expect(host.textContent).toContain("Lập trình Anchor cơ bản");
  });

  it("shows not-found state for an unknown track key", async () => {
    mockCatalogResponses();
    await render(<TrackDetail trackKey="non-existent-track" />);

    expect(host.textContent).toContain("Không tìm thấy lộ trình");
    expect(host.querySelector('a[href="/academy"]')).not.toBeNull();
    expect(host.textContent).not.toContain("Nhập môn Solana");
  });

  it("shows load error and retries when API fails", async () => {
    vi.mocked(apiFetch).mockRejectedValue(new Error("Lỗi mạng"));
    await render(<TrackDetail trackKey="solana-bootcamp-2026" />);

    expect(host.textContent).toContain("Không tải được lộ trình");
    expect(host.textContent).toContain("Lỗi mạng");

    mockCatalogResponses();
    const retryBtn = [...host.querySelectorAll("button")].find((b) => b.textContent === "Thử lại");
    expect(retryBtn).toBeDefined();
    await act(async () => retryBtn!.click());

    const title = host.querySelector("h1");
    expect(title?.textContent).toBe("Solana Developer Bootcamp 2026 – Vietnamese Edition");
    expect(title?.className).toContain("font-display");
    expect(title?.className).toContain("uppercase");
    expect(title?.className).toContain("break-words");
  });

  it("resolves trackKey from usePathname when trackKey prop is omitted", async () => {
    expect(trackKeyFromPath("/academy/tracks/solana-bootcamp")).toBe("solana-bootcamp");
    expect(trackKeyFromPath("/academy/tracks/solana%20bootcamp/")).toBe("solana bootcamp");
    expect(trackKeyFromPath("/academy/solana-bootcamp")).toBeNull();

    nav.path = "/academy/tracks/solana-bootcamp";
    vi.mocked(apiFetch).mockImplementation(async <T,>(path: string) => {
      if (path === "/tracks") {
        return [
          {
            key: "solana-bootcamp",
            title: "Solana Bootcamp",
            description: "Lộ trình thực hành Solana.",
          },
          ...TRACKS,
        ] as T;
      }
      if (path === "/courses") {
        return [
          {
            ...COURSES[0],
            id: "c-boot",
            slug: "solana-bootcamp-101",
            title: "Solana Bootcamp 101",
            track: "Solana Bootcamp",
            track_key: "solana-bootcamp",
          },
          ...COURSES,
        ] as T;
      }
      throw new Error(`Unexpected path: ${path}`);
    });

    await render(<TrackDetail />);

    expect(host.querySelector("h1")?.textContent).toBe("Solana Bootcamp");
    expect(host.textContent).toContain("Solana Bootcamp 101");
    expect(host.textContent).not.toContain("Chiến lược sản phẩm Web3");
  });
});
