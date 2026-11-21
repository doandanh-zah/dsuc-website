// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://admin.dsuc.website/users"}
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ path: "/users", login: vi.fn(), replace: vi.fn(), session: { ready: true, configured: true, authenticated: false }, me: { role: "member", position: null } }));
vi.mock("next/navigation", () => ({ usePathname: () => state.path, useRouter: () => ({ replace: state.replace }), useSearchParams: () => new URLSearchParams() }));
vi.mock("next/link", () => ({ default: ({ children, href, ...props }: { children: ReactNode; href: string }) => <a href={href} {...props}>{children}</a> }));
vi.mock("@/lib/auth/session", () => ({ useSession: () => ({ ...state.session, login: state.login, logout: vi.fn() }) }));
vi.mock("@/lib/api/use-me", () => ({ useMe: () => ({ me: state.me, loading: false, error: null }) }));
vi.mock("@/components/system/system-header", () => ({ SystemHeader: () => <header /> }));
import { AuthGuard } from "@/components/auth/auth-guard";
import { AdminGuard } from "@/components/auth/admin-guard";
import { AdminLink } from "@/components/admin/admin-link";
vi.mock("@/components/admin/content/use-admin-list", () => ({ useAdminList: () => ({ rows: [] }) }));
vi.mock("@/components/admin/content/content-panel", () => ({ ContentPanel: () => null }));
import { HomeContentAdmin } from "@/components/admin/content/home-content-admin";
import { LoginControl } from "@/components/site/login-control";
import { Logo } from "@/components/site/logo";
import { NotFoundScreen } from "@/components/system/not-found-screen";
let cleanup: (() => Promise<void>) | undefined;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  history.replaceState(null, "", "/users");
  state.path = "/users"; state.login.mockClear(); state.replace.mockClear();
  state.session = { ready: true, configured: true, authenticated: false };
});
afterEach(async () => { await cleanup?.(); cleanup = undefined; });
describe("Admin routing keeps authentication and permissions", () => {
  it("opens login on the current admin host/path once and allows retry after cancellation", async () => {
    history.replaceState(null, "", "/courses/c1?tab=settings#outline");
    const host = document.createElement("div"); document.body.append(host);
    const root = createRoot(host); cleanup = async () => { await act(async () => root.unmount()); host.remove(); };
    await act(async () => root.render(<AuthGuard><p>Protected</p></AuthGuard>));
    expect(state.login).toHaveBeenCalledTimes(1);
    expect(state.replace).not.toHaveBeenCalled();
    expect(location.href).toBe("https://admin.dsuc.website/courses/c1?tab=settings#outline");
    expect(host.textContent).not.toContain("Protected");
    await act(async () => root.render(<AuthGuard><p>Protected</p></AuthGuard>));
    expect(state.login).toHaveBeenCalledTimes(1);
    await act(async () => host.querySelector("button")!.click());
    expect(state.login).toHaveBeenCalledTimes(2);
    state.session.authenticated = true;
    await act(async () => root.render(<AuthGuard><p>Protected</p></AuthGuard>));
    expect(host.textContent).toContain("Protected");
  });
  it("retains the existing non-admin denial", () => {
    const html = renderToStaticMarkup(<AdminGuard><p>Admin content</p></AdminGuard>);
    expect(html).toContain("403"); expect(html).not.toContain("Admin content");
  });
  it("renders clean deep links on the admin host, preserving legacy preview paths", () => {
    expect(renderToStaticMarkup(<AdminLink href="/admin/badges/edit?id=b1">Edit</AdminLink>)).toContain('href="/badges/edit?id=b1"');
    state.path = "/admin/users";
    expect(renderToStaticMarkup(<AdminLink href="/admin/badges/edit?id=b1">Edit</AdminLink>)).toContain('href="/admin/badges/edit?id=b1"');
  });
});
describe("System 404", () => {
  it("renders the reference heading, both recovery links and decorative responsive assets", () => {
    const host = document.createElement("div"); host.innerHTML = renderToStaticMarkup(<NotFoundScreen />);
    expect(host.querySelector("h1")?.textContent).toBe("Không tìm thấy trang này");
    expect([...host.querySelectorAll("main a")].map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["Về trang chủ", "/"], ["Vào Academy", "/academy"],
    ]);
    expect(host.querySelectorAll("main")).toHaveLength(1);
    expect(host.querySelectorAll('div[aria-hidden="true"] picture img[alt=""]')).toHaveLength(2);
    expect(host.querySelectorAll("picture source")).toHaveLength(2);
    expect(host.textContent).not.toContain("next=");
  });
});


it("keeps the site's default logo destination while allowing System recovery to public home", () => {
  expect(renderToStaticMarkup(<Logo />)).toContain('href="/"');
  expect(renderToStaticMarkup(<Logo href="https://dsuc.website/" />)).toContain('href="https://dsuc.website/"');
});


it("preserves the default profile link and allows a System menu to recover across the admin boundary", () => {
  state.session.authenticated = true;
  expect(renderToStaticMarkup(<LoginControl compact />)).toContain('href="/profile"');
  expect(renderToStaticMarkup(<LoginControl compact profileHref="https://dsuc.website/profile" />)).toContain('href="https://dsuc.website/profile"');
});


it("opens the public home preview from the admin content screen", async () => {
  const host = document.createElement("div"); document.body.append(host);
  const root = createRoot(host); cleanup = async () => { await act(async () => root.unmount()); host.remove(); };
  await act(async () => root.render(<HomeContentAdmin />));
  const preview = Array.from(host.querySelectorAll("a")).find((link) => link.textContent?.includes("Xem trang chủ"));
  expect(preview?.getAttribute("href")).toBe("https://dsuc.website/");
  expect(preview?.getAttribute("target")).toBe("_blank");
});
