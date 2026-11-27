// @vitest-environment jsdom
import { act, createRef, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LocaleProvider } from "@/lib/i18n";
import { SessionProvider, type Session } from "@/lib/auth/session";

const state = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock("@/lib/api/client", () => ({ apiFetch: (...args: unknown[]) => state.fetch(...args) }));
vi.mock("next/navigation", () => ({ usePathname: () => "/", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ replace: vi.fn() }) }));
vi.mock("next/link", () => ({ default: ({ href, children, ...props }: { href: string; children: ReactNode }) => <a href={href} data-route-link {...props}>{children}</a> }));
// eslint-disable-next-line @next/next/no-img-element
vi.mock("next/image", () => ({ default: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} /> }));
vi.mock("@/lib/api/use-me", () => ({ useMe: () => ({ me: { id: "member", role: "member", display_name: "Thành viên thử", handle: "member_test" }, loading: false }) }));
vi.mock("@/components/auth/auth-guard", () => ({ AuthGuard: ({ children }: { children: ReactNode }) => children }));
vi.mock("@/components/site/user-chip", () => ({ UserChip: () => null }));
vi.mock("@/components/site/login-intent", () => ({ LoginIntent: () => null }));
vi.mock("@/components/site/sticky-header", () => ({ StickyHeader: ({ menuLinks = [] }: { menuLinks?: { href: string; label: string }[] }) => <nav aria-label="Sticky navigation">{menuLinks.map(l => <a key={l.href} href={l.href}>{l.label}</a>)}</nav> }));
vi.mock("@/components/landing/hero", () => ({ Hero: () => <header>Guest</header> }));
vi.mock("@/components/landing/sea-section", () => ({ SeaSection: ({ id }: { id: string }) => <section id={id} /> }));
vi.mock("@/components/landing/mission", () => ({ Mission: () => null }));
vi.mock("@/components/landing/chapters", () => ({ Chapters: () => null }));
vi.mock("@/components/landing/activities", () => ({ Activities: () => null }));
vi.mock("@/components/landing/faq", () => ({ Faq: () => null }));
vi.mock("@/components/home/academy-section", () => ({ AcademySection: () => <section id="academy" /> }));
vi.mock("@/components/home/featured-members", () => ({ FeaturedMembers: () => <section id="member-noi-bat" /> }));
vi.mock("@/components/home/outbound-cards", () => ({ OutboundCards: () => <section id="outbound" /> }));
import Home from "@/app/page";
import { SiteMenu } from "@/components/site/site-menu";
import { getMemberNav } from "@/lib/i18n/common";

const stats = [
  { id: "stat", value: "24+", label_vi: "Thành viên kiểm thử", label_en: "Test members", sort_order: 1, visible: true },
  { id: "hidden-stat", value: "999", label_vi: "Ẩn chỉ số", label_en: "Hidden statistic", sort_order: 2, visible: false },
];
const partners = [
  { id: "partner", name: "Đối tác kiểm thử", logo_url: "/images/partner.png", url: "https://example.test", sort_order: 1, visible: true },
  { id: "hidden-partner", name: "Ẩn đối tác", logo_url: "/images/hidden.png", url: "https://hidden.example.test", sort_order: 2, visible: false },
];
let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
let authenticated = true;
let locale: "vi" | "en" = "vi";
const session = (): Session => ({ configured: true, ready: true, authenticated, privyDid: authenticated ? "did:privy:test" : null, email: null, solanaAddress: null, login: vi.fn(), logout: vi.fn() });
async function render() {
  await act(async () => root.render(<LocaleProvider initialLocale={locale}><SessionProvider value={session()}><Home /></SessionProvider></LocaleProvider>));
}
const links = (id: string) => [...host.querySelectorAll<HTMLAnchorElement>(`a[href="#${id}"]`)];

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  localStorage.clear(); authenticated = true; locale = "vi";
  state.fetch.mockReset();
  state.fetch.mockImplementation((path: string) => Promise.resolve(path === "/public/stats" ? stats : partners));
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); localStorage.clear(); });

it("shows visible public content and its anchors on the signed-in home", async () => {
  await render();
  expect(host.querySelectorAll("#tac-dong")).toHaveLength(1);
  expect(host.querySelectorAll("#doi-tac")).toHaveLength(1);
  expect(host.querySelectorAll("main")).toHaveLength(1);
  expect(host.textContent).toContain("24+");
  expect(host.textContent).toContain("Thành viên kiểm thử");
  expect(host.querySelector('#doi-tac img[alt="Đối tác kiểm thử"]')).not.toBeNull();
  expect(host.textContent).not.toContain("999");
  expect(host.querySelector('img[alt="Ẩn đối tác"]')).toBeNull();
  expect(links("tac-dong")).toHaveLength(3);
  expect(links("doi-tac")).toHaveLength(3);
  expect(host.querySelectorAll('[data-route-link][href^="#"]')).toHaveLength(0);
  expect(host.querySelector('[data-route-link][href="/academy"]')).not.toBeNull();
  expect(host.querySelector("#academy")).not.toBeNull();
  expect(host.querySelector("#member-noi-bat")).not.toBeNull();
  expect(getMemberNav("vi").some(l => l.href.startsWith("#"))).toBe(false);
});

it("shares pending data across guest, login and logout without duplicate requests or section IDs", async () => {
  let resolveStats!: (value: unknown) => void;
  let resolvePartners!: (value: unknown) => void;
  state.fetch.mockImplementation((path: string) => new Promise(resolve => { if (path === "/public/stats") resolveStats = resolve; else resolvePartners = resolve; }));
  authenticated = false; await render();
  expect(host.querySelector("#tac-dong")).toBeNull(); expect(links("tac-dong")).toHaveLength(0);
  authenticated = true; await render();
  expect(state.fetch.mock.calls.map(c => c[0])).toEqual(["/public/stats", "/public/partners"]);
  await act(async () => { resolveStats(stats); resolvePartners(partners); });
  expect(host.querySelectorAll("#tac-dong")).toHaveLength(1);
  expect(host.querySelectorAll("#doi-tac")).toHaveLength(1);
  authenticated = false; await render();
  expect(host.querySelector("#guest-landing")).not.toBeNull();
  expect(host.querySelectorAll("#tac-dong")).toHaveLength(1);
  expect(host.querySelectorAll("#doi-tac")).toHaveLength(1);
  expect(state.fetch).toHaveBeenCalledTimes(2);
});

it("hides empty sections and their member navigation links", async () => {
  state.fetch.mockResolvedValue([]); await render();
  for (const id of ["tac-dong", "doi-tac"]) {
    expect(host.querySelector(`#${id}`)).toBeNull(); expect(links(id)).toHaveLength(0);
  }
  expect(host.querySelector("#academy")).not.toBeNull();
});

it.each(["/public/stats", "/public/partners"])("keeps the other section available when %s fails", async failingPath => {
  state.fetch.mockImplementation((path: string) => path === failingPath ? Promise.reject(new Error("unavailable")) : Promise.resolve(path === "/public/stats" ? stats : partners));
  await render();
  const failed = failingPath.endsWith("stats") ? "tac-dong" : "doi-tac";
  const available = failed === "tac-dong" ? "doi-tac" : "tac-dong";
  expect(host.querySelector(`#${failed}`)).toBeNull(); expect(links(failed)).toHaveLength(0);
  expect(host.querySelector(`#${available}`)).not.toBeNull(); expect(links(available)).toHaveLength(3);
});

it("uses English labels for the restored sections and member anchors", async () => {
  locale = "en"; await render();
  expect(host.textContent).toContain("Built by builders"); expect(host.textContent).toContain("Test members");
  expect(links("tac-dong").every(a => a.textContent === "Impact")).toBe(true);
  expect(links("doi-tac").every(a => a.textContent === "Partners")).toBe(true);
});


it("uses native fragment anchors in the member menu while keeping route links", () => {
  const menu = document.createElement("div");
  menu.innerHTML = renderToStaticMarkup(<SiteMenu dialogRef={createRef<HTMLDialogElement>()} onOpenChange={() => {}} links={getMemberNav("vi", { stats: true, partners: true })} />);
  expect(menu.querySelectorAll('a[href^="#"]')).toHaveLength(2);
  expect(menu.querySelectorAll('[data-route-link][href^="#"]')).toHaveLength(0);
  expect(menu.querySelector('[data-route-link][href="/academy"]')).not.toBeNull();
});
