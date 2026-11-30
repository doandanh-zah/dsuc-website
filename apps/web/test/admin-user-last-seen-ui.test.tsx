// @vitest-environment jsdom
// @vitest-environment-options {"url":"http://admin.localhost:3453/users"}
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { formatDateTime } from "@/lib/admin/format";
import type { AdminUser } from "@/lib/admin/users";

const state = vi.hoisted(() => ({
  api: vi.fn(),
  me: { id: "admin", privy_did: "did:privy:admin", role: "member", position: "president" },
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/users",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ replace: vi.fn() }),
}));
vi.mock("@/lib/api/client", () => ({ apiFetch: (...args: unknown[]) => state.api(...args) }));
vi.mock("@/lib/api/use-me", () => ({ useMe: () => ({ me: state.me, loading: false, error: null, refresh: vi.fn() }) }));
vi.mock("@/components/admin/admin-counts", () => ({
  useDepartments: () => ({ departments: [], loading: false, error: null, reload: vi.fn() }),
}));
vi.mock("@/components/admin/users/departments-panel", () => ({ DepartmentsPanel: () => <aside /> }));

import { UsersAdmin } from "@/components/admin/users/users-admin";

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

async function mount() {
  await act(async () => {
    root.render(<UsersAdmin />);
  });
}

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-30T12:00:00Z"));
  state.api.mockReset();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  host.remove();
  vi.useRealTimers();
});

it("renders the Online gần nhất column with relative times, tooltips, online dot and switches sort to last_seen_desc", async () => {
  const rows: AdminUser[] = [
    {
      id: "u-online",
      privy_did: "did:privy:online",
      display_name: "Trần Minh Khoa",
      handle: "minhkhoa",
      email: "khoa@dut.udn.vn",
      avatar_url: null,
      role: "member",
      status: "active",
      lock_reason: null,
      position: "president",
      department: "Technical",
      created_at: "2026-11-01T00:00:00Z",
      last_seen_at: "2026-11-30T11:57:00Z",
    },
    {
      id: "u-hours",
      privy_did: "did:privy:hours",
      display_name: "Nguyễn Thu Hà",
      handle: "thuha",
      email: "ha@dut.udn.vn",
      avatar_url: null,
      role: "member",
      status: "active",
      lock_reason: null,
      position: "vice_president",
      department: "Business",
      created_at: "2026-11-02T00:00:00Z",
      last_seen_at: "2026-11-30T09:00:00Z",
    },
    {
      id: "u-never",
      privy_did: null,
      display_name: "Nguyễn Gia Khánh",
      handle: "giakhanh",
      email: "khanh@dut.udn.vn",
      avatar_url: null,
      role: "member",
      status: "active",
      lock_reason: null,
      position: null,
      department: "Technical",
      created_at: "2026-11-29T00:00:00Z",
      last_seen_at: null,
    },
  ];

  state.api.mockImplementation((path: string) => {
    if (path.startsWith("/admin/users?")) {
      return Promise.resolve({ items: rows, next_cursor: "cursor-2", total: 30 });
    }
    throw new Error(`Unexpected request ${path}`);
  });

  await mount();

  const headers = [...host.querySelectorAll("th")].map((th) => th.textContent?.trim());
  expect(headers).toContain("Online gần nhất");

  const table = host.querySelector("table")!;
  const onlineTime = table.querySelector('time[dateTime="2026-11-30T11:57:00Z"]')!;
  expect(onlineTime.textContent).toContain("Vừa xong");
  expect(onlineTime.getAttribute("title")).toBe(formatDateTime("2026-11-30T11:57:00Z"));
  expect(onlineTime.querySelector("span.bg-emerald-400")).not.toBeNull();

  const hoursTime = table.querySelector('time[dateTime="2026-11-30T09:00:00Z"]')!;
  expect(hoursTime.textContent).toContain("3 giờ trước");
  expect(hoursTime.getAttribute("title")).toBe(formatDateTime("2026-11-30T09:00:00Z"));
  expect(hoursTime.querySelector("span.bg-emerald-400")).toBeNull();

  expect(table.textContent).toContain("Chưa từng đăng nhập");

  // Move to page 2 first, then switch sort and verify cursor is reset.
  const nextBtn = [...host.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.trim() === "Sau")!;
  await act(async () => {
    nextBtn.click();
  });
  expect(state.api.mock.calls.at(-1)?.[0]).toBe("/admin/users?cursor=cursor-2&limit=20");

  const sortSelect = host.querySelector<HTMLSelectElement>('select[aria-label="Sắp xếp theo"]')!;
  expect(sortSelect.value).toBe("created_desc");

  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(sortSelect, "last_seen_desc");
    sortSelect.dispatchEvent(new Event("change", { bubbles: true }));
  });

  expect(state.api.mock.calls.at(-1)?.[0]).toBe("/admin/users?limit=20&sort=last_seen_desc");
});
