// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const stubs = vi.hoisted(() => ({ api: vi.fn(), replace: vi.fn(), params: new URLSearchParams({ dept: " Custom/Key+ ", role: "member" }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: stubs.replace }), usePathname: () => "/members", useSearchParams: () => stubs.params }));
vi.mock("@/lib/api/client", async (original) => ({ ...await original<typeof import("@/lib/api/client")>(), apiFetch: stubs.api }));
vi.mock("@/components/members/member-card", () => ({ MemberCard: () => <span>Member</span> }));
vi.mock("@/components/members/member-row", () => ({ MemberRow: () => <span>Member</span> }));
import { MembersDirectory } from "@/components/members/members-directory";
import { ApiError } from "@/lib/api/client";
let root: Root;
let host: HTMLDivElement;
const row = { key: " Custom/Key+ ", name: "Custom department", lead_user_id: null, lead: null, member_count: 1 };
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.createElement("div"); document.body.append(host); root = createRoot(host); stubs.api.mockReset();
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });
it("uses public names and keeps the URL department and next cursor opaque across pagination", async () => {
  stubs.api.mockImplementation((path: string) => path === "/departments" ? Promise.resolve([row]) : Promise.resolve({ items: [{ id: "u1", handle: "member", role: "member", skills: [] }], next_cursor: new URL(path, "https://api.example.test").searchParams.has("cursor") ? null : " opaque +/= ", total: 2 }));
  await act(async () => root.render(<MembersDirectory />));
  expect(host.textContent).toContain("Custom department");
  const more = Array.from(host.querySelectorAll("button")).find((b) => b.textContent === "Tải thêm")!;
  await act(async () => more.click());
  const paths = stubs.api.mock.calls.map((c) => c[0] as string).filter((p) => p.startsWith("/members?"));
  expect(paths).toHaveLength(2);
  for (const path of paths) expect(new URL(path, "https://api.example.test").searchParams.get("dept")).toBe(row.key);
  expect(new URL(paths[1], "https://api.example.test").searchParams.get("cursor")).toBe(" opaque +/= ");
  expect(host.querySelectorAll("li")).toHaveLength(2);
});
it("keeps a current filter while departments fail and shows permission denial for Members", async () => {
  stubs.api.mockImplementation((path: string) => Promise.reject(new ApiError(403, "forbidden", path === "/departments" ? "Ban chưa tải" : "Không đủ quyền")));
  await act(async () => root.render(<MembersDirectory />));
  expect(host.textContent).toContain("Ban chưa tải");
  expect(host.textContent).toContain("Không đủ quyền");
  expect(host.textContent).toContain(row.key);
  expect(host.querySelectorAll("li")).toHaveLength(0);
});
