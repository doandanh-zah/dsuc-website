// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({
  search: "",
  replace: vi.fn((url: string) => {
    const q = url.split("?")[1] ?? "";
    nav.search = q;
  }),
}));

const apiMock = vi.hoisted(() => ({
  fetcher: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/audit",
  useRouter: () => ({ replace: nav.replace }),
  useSearchParams: () => new URLSearchParams(nav.search),
}));

vi.mock("@/lib/api/client", () => ({
  apiFetch: (path: string) => apiMock.fetcher(path),
}));

import { AuditLog } from "@/components/admin/audit/audit-log";

const ROW_1 = {
  id: "a-1",
  actor_user_id: "550e8400-e29b-41d4-a716-446655440000",
  action: "update",
  table_name: "courses",
  record_id: "c-1",
  before: { published: false },
  after: { published: true },
  created_at: "2026-11-20T03:05:00Z",
  via_agent: { client_id: "client-1", client_name: "Agent soạn bài" },
};

const ROW_2 = {
  id: "a-2",
  actor_user_id: "550e8400-e29b-41d4-a716-446655440000",
  action: "create",
  table_name: "users",
  record_id: "u-2",
  before: null,
  after: { role: "member" },
  created_at: "2026-11-19T03:05:00Z",
  via_agent: null,
};

let root: Root | null = null;
let host: HTMLDivElement | null = null;

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  nav.search = "";
  nav.replace.mockClear();
  apiMock.fetcher.mockReset();
  apiMock.fetcher.mockImplementation(async (path: string) => {
    if (path.startsWith("/admin/users")) {
      return {
        items: [{ id: "550e8400-e29b-41d4-a716-446655440000", display_name: "Trần Minh Khoa", handle: "minhkhoa", email: null, avatar_url: null }],
        next_cursor: null,
      };
    }
    if (path.includes("cursor=page-2")) {
      return { items: [ROW_2], next_cursor: null };
    }
    return { items: [ROW_1], next_cursor: "page-2" };
  });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  if (root) {
    await act(async () => root!.unmount());
    root = null;
  }
  host?.remove();
  host = null;
});

function auditCalls(): string[] {
  return apiMock.fetcher.mock.calls.map((c) => String(c[0])).filter((p) => p.startsWith("/admin/audit-log"));
}

describe("AuditLog server-side filters and pagination", () => {
  it("preserves frozen query params on loadMore and resets cursor when filters change", async () => {
    nav.search = "via_agent=1&table=courses&action=update&range=7";
    await act(async () => root!.render(<AuditLog />));

    const firstCall = auditCalls()[0];
    expect(firstCall).toBeDefined();
    const firstParams = new URL(`https://api.dsuc.website${firstCall}`).searchParams;
    expect(firstParams.get("cursor")).toBeNull();
    expect(firstParams.get("via_agent")).toBe("1");
    expect(firstParams.get("table_name")).toBe("courses");
    expect(firstParams.get("action")).toBe("update");
    expect(firstParams.get("since")).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);

    // Click "Tải thêm" and verify the exact same `since` and filter params are sent with cursor=page-2.
    const loadMoreBtn = Array.from(host!.querySelectorAll("button")).find((b) => b.textContent?.includes("Tải thêm"));
    expect(loadMoreBtn).toBeTruthy();
    await act(async () => loadMoreBtn!.click());

    const secondCall = auditCalls()[1];
    const secondParams = new URL(`https://api.dsuc.website${secondCall}`).searchParams;
    expect(secondParams.get("cursor")).toBe("page-2");
    expect(secondParams.get("via_agent")).toBe("1");
    expect(secondParams.get("table_name")).toBe("courses");
    expect(secondParams.get("action")).toBe("update");
    expect(secondParams.get("since")).toBe(firstParams.get("since"));

    // Change filter in URL (e.g. switch to via_agent=0 & custom range) and re-render: cursor must reset!
    nav.search = "via_agent=0&actor=550e8400-e29b-41d4-a716-446655440000&range=custom&since=2026-11-01T00:00:00Z&until=2026-11-22T23:59:59Z";
    await act(async () => root!.render(<AuditLog />));

    const thirdCall = auditCalls()[2];
    const thirdParams = new URL(`https://api.dsuc.website${thirdCall}`).searchParams;
    expect(thirdParams.get("cursor")).toBeNull();
    expect(thirdParams.get("via_agent")).toBe("0");
    expect(thirdParams.get("actor_user_id")).toBe("550e8400-e29b-41d4-a716-446655440000");
    expect(thirdParams.get("since")).toBe("2026-11-01T00:00:00.000Z");
    expect(thirdParams.get("until")).toBe("2026-11-22T23:59:59.000Z");
  });
});
