// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://admin.dsuc.website/oauth/consent"}

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/errors";
import type { AdminUser } from "@/lib/admin/users";

const state = vi.hoisted(() => ({
  search: "",
  apiFetch: vi.fn(),
  me: {
    id: "u-admin",
    display_name: "Trần Minh Khoa",
    handle: "minhkhoa",
    role: "member",
    position: "president",
    solana_address: null,
  },
  session: {
    ready: true,
    configured: true,
    authenticated: true,
    privyDid: "did:privy:admin",
    email: "khoa@dut.udn.vn",
    solanaAddress: null,
    login: vi.fn(),
    logout: vi.fn(),
  },
  departments: [
    { key: "Technical", name: "Technical", lead_user_id: null, lead: null, member_count: 2 },
    { key: "Media", name: "Media", lead_user_id: null, lead: null, member_count: 1 },
  ],
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(state.search),
  usePathname: () => "/users",
  useRouter: () => ({ replace: vi.fn() }),
}));
vi.mock("@/lib/api/client", () => ({
  apiFetch: (...args: unknown[]) => state.apiFetch(...args),
}));
vi.mock("@/lib/api/use-me", () => ({
  useMe: () => ({ me: state.me, loading: false, error: null }),
}));
vi.mock("@/lib/auth/session", () => ({
  useSession: () => state.session,
}));
vi.mock("@/components/admin/admin-counts", () => ({
  useDepartments: () => ({
    departments: state.departments,
    loading: false,
    error: null,
    reload: vi.fn(),
  }),
}));
vi.mock("@/components/admin/users/departments-panel", () => ({
  DepartmentsPanel: () => <aside />,
}));

import { OAuthConsent } from "@/components/agent/oauth-consent";
import { AgentConnections } from "@/components/admin/agents/agent-connections";
import { UsersAdmin } from "@/components/admin/users/users-admin";
import { CreateUserDrawer } from "@/components/admin/users/user-drawers";

const REQ_ID = "a".repeat(43);

let cleanup: (() => Promise<void>) | undefined;

async function render(node: React.ReactNode) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  cleanup = async () => {
    await act(async () => root.unmount());
    host.remove();
  };
  await act(async () => root.render(node));
  return host;
}

function setInput(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  state.search = `request=${REQ_ID}`;
  state.apiFetch.mockReset();
});

afterEach(async () => {
  await cleanup?.();
  cleanup = undefined;
});

describe("OAuthConsent scope rendering", () => {
  it("preserves academy:write copy and restrictions", async () => {
    state.apiFetch.mockResolvedValueOnce({
      client: { id: "c-1", name: "Agent soạn bài" },
      redirect_origin: "https://agent.example",
      redirect_origin_known: true,
      scope: "academy:write",
      resource: "https://api.dsuc.website/mcp",
      expires_at: "2026-11-25T10:00:00Z",
    });
    const host = await render(<OAuthConsent />);
    expect(host.textContent).toContain("Soạn, sửa và xuất bản khoá học Academy");
    expect(host.textContent).toContain("Người dùng, role và ban");
    expect(host.textContent).toContain("Huy hiệu, nội dung trang chủ, dữ liệu");
    expect(host.textContent).toContain("Ví và tài sản của bạn");
    expect(host.textContent).not.toContain("Cảnh báo: Toàn quyền DSUC Admin");
  });

  it("shows prominent admin:write warning, full capabilities, and only wallet restriction", async () => {
    state.apiFetch.mockResolvedValueOnce({
      client: { id: "c-2", name: "Agent quản trị" },
      redirect_origin: "https://agent-la.example",
      redirect_origin_known: false,
      scope: "admin:write",
      resource: "https://api.dsuc.website/mcp",
      expires_at: "2026-11-25T10:00:00Z",
    });
    const host = await render(<OAuthConsent />);
    expect(host.textContent).toContain("Cảnh báo: Toàn quyền DSUC Admin");
    expect(host.textContent).toContain("Quản lý & tạo sẵn thành viên theo email");
    expect(host.textContent).toContain("Ví và tài sản của bạn");
    expect(host.textContent).not.toContain("Người dùng, role và ban");
    expect(host.textContent).not.toContain("Huy hiệu, nội dung trang chủ, dữ liệu");
    // Anti-phishing gate still blocks Approve until checkbox is ticked
    const approveBtn = Array.from(host.querySelectorAll("button")).find((b) => b.textContent?.includes("Cho phép"));
    expect(approveBtn?.disabled).toBe(true);
    const checkbox = host.querySelector('input[type="checkbox"]') as HTMLInputElement;
    await act(async () => {
      checkbox.click();
    });
    expect(approveBtn?.disabled).toBe(false);
  });
});

describe("AgentConnections scope badges", () => {
  it("renders distinct badges for academy:write and admin:write", async () => {
    state.apiFetch.mockResolvedValueOnce({
      items: [
        {
          id: "ac-1",
          client: { id: "c-1", name: "Agent soạn bài" },
          granted_by: { id: "u-1", display_name: "Trần Minh Khoa", handle: "minhkhoa" },
          scope: "academy:write",
          created_at: "2026-11-20T00:00:00Z",
          last_used_at: null,
        },
        {
          id: "ac-2",
          client: { id: "c-2", name: "Agent quản trị" },
          granted_by: { id: "u-2", display_name: "Nguyễn Thu Hà", handle: "thuha" },
          scope: "admin:write",
          created_at: "2026-11-21T00:00:00Z",
          last_used_at: null,
        },
      ],
    });
    const host = await render(<AgentConnections />);
    expect(host.textContent).toContain("Khoá học");
    expect(host.textContent).toContain("Toàn quyền Admin");
    const adminBadges = Array.from(host.querySelectorAll("span")).filter((s) => s.children.length === 0 && s.textContent === "Toàn quyền Admin");
    expect(adminBadges.length).toBeGreaterThan(0);
    expect(adminBadges[0].className).toContain("--warning");
  });
});

describe("UsersAdmin pre-provisioned badge & CreateUserDrawer", () => {
  it("shows 'Chưa đăng nhập' badge only when privy_did is null and exposes 'Thêm thành viên'", async () => {
    const rows: AdminUser[] = [
      {
        id: "u-pre",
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
        created_at: "2026-11-20T00:00:00Z",
        last_seen_at: null,
      },
      {
        id: "u-signed",
        privy_did: "did:privy:signed",
        display_name: "Trần Minh Khoa",
        handle: "minhkhoa",
        email: "khoa@dut.udn.vn",
        avatar_url: null,
        role: "member",
        status: "active",
        lock_reason: null,
        position: "president",
        department: "Technical",
        created_at: "2026-11-19T00:00:00Z",
        last_seen_at: "2026-11-20T01:00:00Z",
      },
    ];
    state.apiFetch.mockResolvedValueOnce({ items: rows, next_cursor: null });
    const host = await render(<UsersAdmin />);
    const badges = Array.from(host.querySelectorAll("span")).filter((s) => s.textContent === "Chưa đăng nhập");
    // Rendered once in mobile list and once in desktop table (only for u-pre, not u-signed)
    expect(badges).toHaveLength(2);
    const addBtn = Array.from(host.querySelectorAll("button")).find((b) => b.textContent?.includes("Thêm thành viên"));
    expect(addBtn).toBeTruthy();
  });

  it("maps API error codes inline inside CreateUserDrawer", async () => {
    const onCreate = vi.fn().mockRejectedValueOnce(new ApiError(409, "email_taken", "Email đã tồn tại"));
    const host = await render(<CreateUserDrawer onClose={vi.fn()} onCreate={onCreate} />);
    const emailInput = host.querySelector('input[type="email"]') as HTMLInputElement;
    await act(async () => {
      setInput(emailInput, "dup@dut.udn.vn");
    });
    const form = host.querySelector("form") as HTMLFormElement;
    await act(async () => {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(onCreate).toHaveBeenCalledWith({ email: "dup@dut.udn.vn", role: "member" });
    expect(host.textContent).toContain("Email này đã tồn tại trong hệ thống.");
  });
});
