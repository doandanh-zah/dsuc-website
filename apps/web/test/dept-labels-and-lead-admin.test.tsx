// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({ API_MOCK: false, API_URL: "https://api.example.test" }));
vi.mock("@/lib/api/client", async (original) => ({ ...await original<object>(), apiFetch: vi.fn(), setApiAuth: vi.fn() }));
vi.mock("@/components/wallet/wallet-menu-entry", () => ({ WalletMenuEntry: () => null }));

import { AdminGuard } from "@/components/auth/admin-guard";
import { MemberCard, type MemberCardData } from "@/components/members/member-card";
import { UserChip } from "@/components/site/user-chip";
import { apiFetch } from "@/lib/api/client";
import type { Me } from "@/lib/api/types";
import { MeProvider } from "@/lib/api/use-me";
import { SessionProvider, type Session } from "@/lib/auth/session";
import { clearPublicDepartmentCache } from "@/lib/profile/public-departments";

const UUID = "df498da5-0e49-48de-b633-e3fa1ae6c94a";

const session: Session = {
  configured: true,
  ready: true,
  authenticated: true,
  privyDid: "did:privy:lead-1",
  email: "lead@dut.udn.vn",
  solanaAddress: null,
  login() {},
  logout: async () => {},
};

const cardMember: MemberCardData = {
  handle: "khanhlinh",
  display_name: "Võ Khánh Linh",
  avatar_url: null,
  role: "member",
  position: null,
  department: UUID,
  member_number: 12,
  socials: null,
};

function makeMe(overrides: Partial<Me> = {}): Me {
  return {
    id: "u-lead",
    privy_did: "did:privy:lead-1",
    email: "lead@dut.udn.vn",
    display_name: "Võ Khánh Linh",
    handle: "khanhlinh",
    avatar_url: null,
    socials: null,
    role: "member",
    position: null,
    department: UUID,
    solana_address: null,
    title: null,
    bio: null,
    skills: [],
    show_wallet: false,
    member_number: null,
    created_at: "2026-11-20T00:00:00.000Z",
    ...overrides,
  };
}

let root: Root;
let host: HTMLDivElement;

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  vi.mocked(apiFetch).mockReset();
  clearPublicDepartmentCache();
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  clearPublicDepartmentCache();
});

describe("MemberCard public department resolution", () => {
  it("loads /departments once across multiple cards and renders the display name instead of UUID", async () => {
    vi.mocked(apiFetch).mockResolvedValue([
      { key: UUID, name: "Technical", lead_user_id: null, lead: null, member_count: 5 },
    ]);

    await act(async () => {
      root.render(
        <>
          <MemberCard member={cardMember} />
          <MemberCard member={{ ...cardMember, handle: "other" }} />
        </>,
      );
    });

    expect(apiFetch).toHaveBeenCalledTimes(1);
    expect(apiFetch).toHaveBeenCalledWith("/departments");
    expect(host.textContent).toContain("Ban Technical");
    expect(host.textContent).not.toContain(UUID);
  });

  it("falls back to the role label without flashing a UUID when /departments fails", async () => {
    vi.mocked(apiFetch).mockRejectedValue(new Error("Network error"));

    await act(async () => {
      root.render(<MemberCard member={cardMember} />);
    });

    expect(host.textContent).not.toContain(UUID);
    expect(host.textContent).toContain("Member");
  });
});

describe("AdminGuard and UserChip with session isAdmin", () => {
  async function renderWithSession(me: Me, sessionIsAdmin: boolean | undefined) {
    vi.mocked(apiFetch).mockImplementation(async (path) => {
      if (path === "/auth/session") {
        return sessionIsAdmin === undefined ? { user: me } : { user: me, isAdmin: sessionIsAdmin };
      }
      return me;
    });

    await act(async () => {
      root.render(
        <SessionProvider value={session}>
          <MeProvider>
            <UserChip />
            <AdminGuard>
              <div data-testid="admin-content">Admin dashboard</div>
            </AdminGuard>
          </MeProvider>
        </SessionProvider>,
      );
    });
  }

  it("allows a custom department lead with position=null when POST /auth/session returns isAdmin=true", async () => {
    await renderWithSession(makeMe({ position: null }), true);
    expect(host.querySelector('[data-testid="admin-content"]')?.textContent).toBe("Admin dashboard");
    expect(host.textContent).toContain("Admin");
  });

  it("allows a media_lead when POST /auth/session returns isAdmin=true", async () => {
    await renderWithSession(makeMe({ position: "media_lead", department: "Media" }), true);
    expect(host.querySelector('[data-testid="admin-content"]')?.textContent).toBe("Admin dashboard");
    expect(host.textContent).toContain("Admin");
  });

  it("blocks a regular member when POST /auth/session returns isAdmin=false", async () => {
    await renderWithSession(makeMe({ position: null }), false);
    expect(host.querySelector('[data-testid="admin-content"]')).toBeNull();
    expect(host.querySelector('a[href="/admin"]')).toBeNull();
  });
});
