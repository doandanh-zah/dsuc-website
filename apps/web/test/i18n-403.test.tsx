// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  me: {
    id: "u1",
    role: "member" as "community" | "member" | "mentor",
    position: null as "president" | "vice_president" | "corelead" | null,
    display_name: "Minh Nguyen",
    handle: "minh",
  },
  session: { ready: true, configured: true, authenticated: true },
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/content",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: { children: ReactNode; href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("@/lib/auth/session", () => ({
  useSession: () => ({ ...state.session, login: vi.fn(), logout: vi.fn() }),
}));

vi.mock("@/lib/api/use-me", () => ({
  useMe: () => ({ me: state.me, loading: false, error: null, retry: vi.fn() }),
}));

vi.mock("@/components/system/system-header", () => ({
  SystemHeader: () => <header data-testid="system-header" />,
}));

import { AdminGuard } from "@/components/auth/admin-guard";
import { Activities } from "@/components/landing/activities";
import { FaqList } from "@/components/landing/faq";
import { Hero } from "@/components/landing/hero";
import { HomeContentProvider } from "@/components/landing/home-content";
import { StatsSection } from "@/components/landing/stats-section";
import { LocaleToggle } from "@/components/site/locale-toggle";
import { SiteFooter } from "@/components/site/site-footer";
import { SkipLink } from "@/components/site/skip-link";
import { ForbiddenScreen } from "@/components/system/forbidden-screen";
import { NotFoundScreen } from "@/components/system/not-found-screen";
import type { SiteStat } from "@/lib/api/types";
import { LOCALE_STORAGE_KEY, LocaleProvider, useLocale } from "@/lib/i18n";

let cleanup: (() => Promise<void>) | undefined;

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  window.localStorage.clear();
  document.documentElement.lang = "vi";
  state.me = {
    id: "u1",
    role: "member",
    position: null,
    display_name: "Minh Nguyen",
    handle: "minh",
  };
  state.session = { ready: true, configured: true, authenticated: true };
});

afterEach(async () => {
  await cleanup?.();
  cleanup = undefined;
  window.localStorage.clear();
});

async function mount(node: ReactNode) {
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

describe("LocaleProvider and LocaleToggle", () => {
  it("defaults to vi, persists changes to localStorage, and updates document.documentElement.lang", async () => {
    function Probe() {
      const { locale, setLocale, toggleLocale } = useLocale();
      return (
        <div>
          <span data-locale>{locale}</span>
          <button type="button" data-en onClick={() => setLocale("en")}>
            EN
          </button>
          <button type="button" data-toggle onClick={toggleLocale}>
            Toggle
          </button>
        </div>
      );
    }

    const host = await mount(
      <LocaleProvider>
        <Probe />
      </LocaleProvider>,
    );

    expect(host.querySelector("[data-locale]")?.textContent).toBe("vi");
    expect(document.documentElement.lang).toBe("vi");

    await act(async () => {
      host.querySelector<HTMLButtonElement>("[data-en]")!.click();
    });
    expect(host.querySelector("[data-locale]")?.textContent).toBe("en");
    expect(window.localStorage.getItem(LOCALE_STORAGE_KEY)).toBe("en");
    expect(document.documentElement.lang).toBe("en");

    await act(async () => {
      host.querySelector<HTMLButtonElement>("[data-toggle]")!.click();
    });
    expect(host.querySelector("[data-locale]")?.textContent).toBe("vi");
    expect(window.localStorage.getItem(LOCALE_STORAGE_KEY)).toBe("vi");
    expect(document.documentElement.lang).toBe("vi");
  });

  it("restores persisted en locale from localStorage on mount", async () => {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, "en");
    function Probe() {
      const { locale } = useLocale();
      return <span data-locale>{locale}</span>;
    }

    const host = await mount(
      <LocaleProvider>
        <Probe />
      </LocaleProvider>,
    );
    expect(host.querySelector("[data-locale]")?.textContent).toBe("en");
    expect(document.documentElement.lang).toBe("en");
  });

  it("renders accessible group and buttons without yellow primary CTA styling", async () => {
    const host = await mount(
      <LocaleProvider>
        <LocaleToggle />
      </LocaleProvider>,
    );

    const group = host.querySelector('[role="group"]');
    expect(group?.getAttribute("aria-label")).toBe("Ngôn ngữ");
    const buttons = [...host.querySelectorAll("button")];
    expect(buttons.map((b) => b.textContent)).toEqual(["VI", "EN"]);
    expect(buttons[0].getAttribute("aria-pressed")).toBe("true");
    expect(buttons[1].getAttribute("aria-pressed")).toBe("false");
    // Preserve max 1 primary yellow CTA per screen
    expect(host.innerHTML).not.toContain("bg-accent");

    await act(async () => {
      buttons[1].click();
    });
    expect(group?.getAttribute("aria-label")).toBe("Language");
    expect(buttons[0].getAttribute("aria-pressed")).toBe("false");
    expect(buttons[1].getAttribute("aria-pressed")).toBe("true");
  });
});

describe("ForbiddenScreen (System 403)", () => {
  it("renders Figma 77:2 / 77:49 VI copy, dynamic role message, both recovery links, and responsive assets", () => {
    const host = document.createElement("div");
    host.innerHTML = renderToStaticMarkup(<ForbiddenScreen me={{ role: "member" }} />);

    expect(host.querySelector("h1")?.textContent).toBe("Khu vực dành cho Ban điều hành");
    expect(host.textContent).toContain("Bạn đang đăng nhập với role Member.");
    expect(host.textContent).toContain("Chủ nhiệm, Phó chủ nhiệm và Core lead");
    expect(host.textContent).toContain("Mã lỗi 403 · Không có quyền truy cập");
    expect([...host.querySelectorAll("main a")].map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["Về trang chủ", "/"],
      ["Xem hồ sơ của tôi", "/profile"],
    ]);
    expect(host.querySelectorAll("main")).toHaveLength(1);
    expect(host.querySelectorAll('div[aria-hidden="true"] picture img[alt=""]')).toHaveLength(2);
    expect(host.querySelectorAll("picture source")).toHaveLength(2);
  });

  it("adapts description for community, mentor, and guest states and supports English", () => {
    const communityVi = renderToStaticMarkup(<ForbiddenScreen me={{ role: "community" }} />);
    expect(communityVi).toContain("role Community");

    const mentorEn = renderToStaticMarkup(
      <LocaleProvider initialLocale="en">
        <ForbiddenScreen me={{ role: "mentor" }} />
      </LocaleProvider>,
    );
    expect(mentorEn).toContain("Executive Board Only");
    expect(mentorEn).toContain("You are signed in as Mentor.");
    expect(mentorEn).toContain("Back to home");
    expect(mentorEn).toContain("View my profile");
    expect(mentorEn).toContain("Error 403 · Access denied");

    const guestEn = renderToStaticMarkup(
      <LocaleProvider initialLocale="en">
        <ForbiddenScreen />
      </LocaleProvider>,
    );
    expect(guestEn).toContain("President, Vice President, and Core leads");
  });

  it("supports custom title, description, and codeLine overrides", () => {
    const html = renderToStaticMarkup(
      <ForbiddenScreen title="Custom heading" description="Custom details" codeLine="Error 403 · Custom" />,
    );
    expect(html).toContain("Custom heading");
    expect(html).toContain("Custom details");
    expect(html).toContain("Error 403 · Custom");
  });
});

describe("AdminGuard", () => {
  it("renders ForbiddenScreen for non-admin users in VI and EN", () => {
    const viHtml = renderToStaticMarkup(
      <AdminGuard>
        <p>Admin secret</p>
      </AdminGuard>,
    );
    expect(viHtml).toContain("Khu vực dành cho Ban điều hành");
    expect(viHtml).toContain("role Member");
    expect(viHtml).not.toContain("Admin secret");

    const enHtml = renderToStaticMarkup(
      <LocaleProvider initialLocale="en">
        <AdminGuard>
          <p>Admin secret</p>
        </AdminGuard>
      </LocaleProvider>,
    );
    expect(enHtml).toContain("Executive Board Only");
    expect(enHtml).toContain("You are signed in as Member.");
    expect(enHtml).not.toContain("Admin secret");
  });

  it("renders children when user is an Executive Board admin", () => {
    state.me = { ...state.me, role: "member", position: "president" };
    const html = renderToStaticMarkup(
      <AdminGuard>
        <p>Admin secret</p>
      </AdminGuard>,
    );
    expect(html).toContain("Admin secret");
    expect(html).not.toContain("Khu vực dành cho Ban điều hành");
  });
});

describe("StatsSection VI/EN switching", () => {
  const rows: SiteStat[] = [
    { id: "1", value: "120+", label_vi: "Thành viên", label_en: "Members", sort_order: 1, visible: true },
    { id: "2", value: "15", label_vi: "Dự án ship", label_en: "", sort_order: 2, visible: true },
  ];

  it("uses label_vi in VI and label_en with fallback to label_vi in EN", () => {
    const viHtml = renderToStaticMarkup(<StatsSection id="tac-dong" stats={rows} />);
    expect(viHtml).toContain("Dựng bởi builder");
    expect(viHtml).toContain("Thành viên");
    expect(viHtml).toContain("Dự án ship");

    const enHtml = renderToStaticMarkup(
      <LocaleProvider initialLocale="en">
        <StatsSection id="tac-dong" stats={rows} />
      </LocaleProvider>,
    );
    expect(enHtml).toContain("Built by builders");
    expect(enHtml).toContain("Members");
    expect(enHtml).toContain("Dự án ship");
  });
});

describe("Localized landing and system screens", () => {
  it("renders NotFoundScreen and SkipLink in both VI and EN", () => {
    const vi404 = renderToStaticMarkup(<NotFoundScreen />);
    expect(vi404).toContain("Không tìm thấy trang này");
    expect(vi404).toContain("Về trang chủ");

    const en404 = renderToStaticMarkup(
      <LocaleProvider initialLocale="en">
        <NotFoundScreen />
      </LocaleProvider>,
    );
    expect(en404).toContain("Page not found");
    expect(en404).toContain("Back to home");
    expect(en404).toContain("Open Academy");

    expect(renderToStaticMarkup(<SkipLink />)).toContain("Bỏ qua tới nội dung");
    expect(
      renderToStaticMarkup(
        <LocaleProvider initialLocale="en">
          <SkipLink />
        </LocaleProvider>,
      ),
    ).toContain("Skip to content");
  });

  it("renders Hero, Activities, FaqList, and SiteFooter in EN", () => {
    const html = renderToStaticMarkup(
      <LocaleProvider initialLocale="en">
        <HomeContentProvider>
          <Hero id="ve-dsuc" />
          <Activities id="hoat-dong" />
          <FaqList />
          <SiteFooter />
        </HomeContentProvider>
      </LocaleProvider>,
    );
    expect(html).toContain("Solana Builder Community");
    expect(html).toContain("Activities");
    expect(html).toContain("What is DSUC?");
    expect(html).toContain("Da Nang University of Science and Technology");
  });
});
