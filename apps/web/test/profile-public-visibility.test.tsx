// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Role } from "@/lib/api/types";
import { memberNumberLabel } from "@/lib/api/home";
const state = vi.hoisted(() => ({ me: { id: "u1", role: "member" as Role, handle: "test_member" as string | null, member_number: null as number | null | undefined, socials: { github: "test_member" } } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/api/use-me", () => ({ useMe: () => ({ me: state.me, loading: false, error: null, refresh: vi.fn() }) }));
vi.mock("@/lib/auth/session", () => ({ useSession: () => ({ solanaAddress: null }) }));
vi.mock("@/components/profile/badges-section", () => ({ BadgesSection: () => null }));
vi.mock("@/components/profile/learning-section", () => ({ LearningSection: () => null }));
vi.mock("@/components/profile/my-projects-section", () => ({ MyProjectsSection: () => null }));
vi.mock("@/components/profile/wallet-line", () => ({ WalletLine: () => <section aria-label="Ví Solana" /> }));
vi.mock("@/components/ui/toast", () => ({ Toast: () => null }));
import { ProfileView } from "@/components/profile/profile-view";
beforeEach(() => { state.me = { id: "u1", role: "member", handle: "test_member", member_number: null, socials: { github: "test_member" } }; });
describe("public profile links follow backend publication requirements", () => {
  for (const role of ["member", "mentor"] as const) {
    it.each([null, undefined])(`hides both public links for ${role} with no assigned membership number (%j)`, (number) => {
      state.me = { ...state.me, role, member_number: number };
      const html = renderToStaticMarkup(<ProfileView />);
      expect(html).not.toContain('href="/members/');
      expect(html).not.toContain("Trang công khai");
      expect(html).toContain("#—");
      expect(html).not.toContain("#000");
    });
    it(`links both the card and CTA for a published ${role}`, () => {
      state.me = { ...state.me, role, member_number: 7 };
      const html = renderToStaticMarkup(<ProfileView />);
      expect(html.match(/href="\/members\/test_member"/g)).toHaveLength(2);
      expect(html).toContain("Trang công khai");
      expect(html).toContain("#007");
    });
  }
  it.each([null, "", "invalid handle", "featured"])("keeps an unavailable public handle %j unlinked even with a number", (handle) => {
    state.me = { ...state.me, handle, member_number: 7 };
    expect(renderToStaticMarkup(<ProfileView />)).not.toContain('href="/members/');
  });
  it("never publishes a community account with an assigned number", () => {
    state.me = { ...state.me, role: "community", member_number: 7 };
    expect(renderToStaticMarkup(<ProfileView />)).not.toContain('href="/members/');
  });
  it("does not treat zero as an assigned membership number", () => {
    state.me.member_number = 0;
    expect(renderToStaticMarkup(<ProfileView />)).not.toContain('href="/members/');
  });
});

describe("membership number label", () => {
  it("keeps unassigned numbers distinct from valid assigned numbers", () => {
    expect(memberNumberLabel(null)).toBe("#—");
    expect(memberNumberLabel(undefined)).toBe("#—");
    expect(memberNumberLabel(7)).toBe("#007");
    expect(memberNumberLabel(1234)).toBe("#1234");
  });
});

describe("profile action order", () => {
  it.each([null, 7])("places social links before actions and the wallet after actions (number %j)", (member_number) => {
    state.me.member_number = member_number;
    const host = document.createElement("div");
    host.innerHTML = renderToStaticMarkup(<ProfileView />);
    const content = host.querySelector("#profile-title")!.parentElement!;
    const social = content.querySelector('a[aria-label="GitHub (mở tab mới)"]');
    const edit = content.querySelector('a[href="/profile/edit"]');
    const publicLink = content.querySelector('a[href="/members/test_member"]');
    const wallet = content.querySelector('section[aria-label="Ví Solana"]');
    expect(social).not.toBeNull();
    expect(edit).not.toBeNull();
    expect(wallet).not.toBeNull();
    expect(social!.compareDocumentPosition(edit!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(edit!.compareDocumentPosition(wallet!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    if (member_number === null) {
      expect(publicLink).toBeNull();
    } else {
      expect(publicLink).not.toBeNull();
      expect(edit!.compareDocumentPosition(publicLink!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(publicLink!.compareDocumentPosition(wallet!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });
});
