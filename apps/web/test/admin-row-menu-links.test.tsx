// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://admin.dsuc.website/users"}
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ path: "/users" }));
vi.mock("next/navigation", () => ({ usePathname: () => state.path }));
vi.mock("next/link", () => ({ default: ({ href, children, ...props }: { href: string; children: ReactNode }) => <a href={href} {...props}>{children}</a> }));
import { RowMenu } from "@/components/admin/users/row-menu";
let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });
it.each([
  ["/users", "https://dsuc.website/members/member_1", "https://dsuc.website/members/member_1"],
  ["/courses", "/admin/courses/c1", "/courses/c1"],
  ["/badges", "/admin/badges/edit?id=b1", "/badges/edit?id=b1"],
  ["/admin/courses", "/admin/courses/c1", "/admin/courses/c1"],
])("keeps the row action on the intended origin/path (%s)", async (path, href, expected) => {
  state.path = path;
  await act(async () => root.render(<RowMenu label="Row actions" items={[{ label: "Open", icon: null, href }]} />));
  await act(async () => host.querySelector("button")!.click());
  const link = host.querySelector("a")!;
  expect(link.getAttribute("href")).toBe(expected);
  expect(link.closest("[hidden]")).toBeNull();
});
