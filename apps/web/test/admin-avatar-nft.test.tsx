// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AvatarDrawer } from "@/components/admin/users/user-drawers";
import {
  ADMIN_USER_PATHS,
  adminUsersApi,
  avatarFormPatch,
  mapNftResolveError,
  parseAdminUser,
  shortMint,
  validateHttpsImageUrl,
  type AdminUser,
  type ResolvedNft,
} from "@/lib/admin/users";
import type { ApiFetch } from "@/lib/api/client";
import { ApiError } from "@/lib/api/errors";
import { MOCK_ME_STORAGE_KEY, mockFetch, type MockIdentity } from "@/lib/api/mock";

const SAMPLE_MINT = "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU";

const baseUser = (over: Partial<AdminUser> = {}): AdminUser => ({
  id: "u-1",
  privy_did: "did:privy:u-1",
  display_name: "Trần Minh Khoa",
  handle: "minhkhoa",
  email: "khoa@dut.udn.vn",
  avatar_url: "https://cdn.dsuc.website/khoa.jpg",
  nft_avatar_url: null,
  nft_mint: null,
  role: "member",
  status: "active",
  lock_reason: null,
  position: "corelead",
  department: "Technical",
  member_number: 2,
  featured: false,
  created_at: "2026-03-03T00:00:00Z",
  last_seen_at: null,
  ...over,
});

describe("admin avatar & NFT helpers", () => {
  it("builds dirty-only PATCH payloads and clears nft_mint when nft_avatar_url is removed", () => {
    const withNft = baseUser({
      nft_avatar_url: "https://cdn.dsuc.website/nft.png",
      nft_mint: SAMPLE_MINT,
    });

    expect(
      avatarFormPatch(withNft, {
        avatar_url: withNft.avatar_url,
        nft_avatar_url: withNft.nft_avatar_url ?? null,
        nft_mint: withNft.nft_mint ?? null,
        note: "",
      }),
    ).toEqual({});

    expect(
      avatarFormPatch(withNft, {
        avatar_url: "https://cdn.dsuc.website/khoa-v2.jpg",
        nft_avatar_url: withNft.nft_avatar_url ?? null,
        nft_mint: withNft.nft_mint ?? null,
        note: "  Cập nhật ảnh mới  ",
      }),
    ).toEqual({
      avatar_url: "https://cdn.dsuc.website/khoa-v2.jpg",
      note: "Cập nhật ảnh mới",
    });

    expect(
      avatarFormPatch(withNft, {
        avatar_url: withNft.avatar_url,
        nft_avatar_url: null,
        nft_mint: SAMPLE_MINT,
        note: "",
      }),
    ).toEqual({
      nft_avatar_url: null,
      nft_mint: null,
    });
  });

  it("parses nft_avatar_url and nft_mint on AdminUser", () => {
    const parsed = parseAdminUser({
      id: "u-2",
      role: "member",
      created_at: "2026-01-01T00:00:00Z",
      avatar_url: "https://cdn.dsuc.website/a.jpg",
      nft_avatar_url: "https://cdn.dsuc.website/nft.png",
      nft_mint: SAMPLE_MINT,
    });
    expect(parsed?.nft_avatar_url).toBe("https://cdn.dsuc.website/nft.png");
    expect(parsed?.nft_mint).toBe(SAMPLE_MINT);
  });

  it("calls POST /admin/nft/resolve and validates response", async () => {
    const fetcher = vi.fn().mockResolvedValue({
      mint: SAMPLE_MINT,
      name: "DSUC Genesis #1",
      image_url: "https://cdn.dsuc.website/nft-1.png",
      collection: "DSUC Genesis",
    });
    const res = await adminUsersApi(fetcher as unknown as ApiFetch).resolveNft(`  ${SAMPLE_MINT}  `);
    expect(fetcher).toHaveBeenCalledWith(ADMIN_USER_PATHS.resolveNft, {
      method: "POST",
      body: JSON.stringify({ input: SAMPLE_MINT }),
    });
    expect(res).toEqual({
      mint: SAMPLE_MINT,
      name: "DSUC Genesis #1",
      image_url: "https://cdn.dsuc.website/nft-1.png",
      collection: "DSUC Genesis",
    });
  });

  it("maps NFT resolve error codes to Vietnamese messages and validates HTTPS URLs", () => {
    expect(mapNftResolveError(new ApiError(422, "invalid_nft_input", "bad"))).toContain("mint Solana");
    expect(mapNftResolveError(new ApiError(404, "nft_not_found", "missing"))).toContain("metadata onchain");
    expect(mapNftResolveError(new ApiError(502, "nft_metadata_unavailable", "down"))).toContain("RPC");
    expect(shortMint(SAMPLE_MINT)).toBe("7xKX…gAsU");
    expect(validateHttpsImageUrl("")).toBeUndefined();
    expect(validateHttpsImageUrl("https://cdn.dsuc.website/img.png")).toBeUndefined();
    expect(validateHttpsImageUrl("http://cdn.dsuc.website/img.png")).toContain("https://");
    expect(validateHttpsImageUrl("https://cdn.dsuc.website/img.svg")).toContain("SVG");
  });

  it("supports POST /admin/nft/resolve and avatar/NFT PATCH in mockFetch", async () => {
    const adminId: MockIdentity = { did: "did:privy:admin", email: "admin@dut.udn.vn" };
    localStorage.setItem(MOCK_ME_STORAGE_KEY, JSON.stringify({ id: "u-khoa", role: "member", position: "president" }));

    const resolved = (await mockFetch(
      "/admin/nft/resolve",
      { method: "POST", body: JSON.stringify({ input: `https://solscan.io/token/${SAMPLE_MINT}` }) },
      adminId,
    )) as ResolvedNft;
    expect(resolved.mint).toBe(SAMPLE_MINT);
    expect(resolved.image_url).toMatch(/^https:\/\//);

    await expect(
      mockFetch("/admin/nft/resolve", { method: "POST", body: JSON.stringify({ input: "not-a-mint" }) }, adminId),
    ).rejects.toMatchObject({ status: 422, code: "invalid_nft_input" });

    const patched = (await mockFetch(
      "/admin/users/u-duong",
      {
        method: "PATCH",
        body: JSON.stringify({
          avatar_url: "https://cdn.dsuc.website/duong.jpg",
          nft_avatar_url: resolved.image_url,
          nft_mint: resolved.mint,
        }),
      },
      adminId,
    )) as AdminUser;
    expect(patched.avatar_url).toBe("https://cdn.dsuc.website/duong.jpg");
    expect(patched.nft_avatar_url).toBe(resolved.image_url);
    expect(patched.nft_mint).toBe(resolved.mint);

    const cleared = (await mockFetch(
      "/admin/users/u-duong",
      { method: "PATCH", body: JSON.stringify({ nft_avatar_url: null }) },
      adminId,
    )) as AdminUser;
    expect(cleared.nft_avatar_url).toBeNull();
    expect(cleared.nft_mint).toBeNull();
    localStorage.clear();
  });
});

describe("AvatarDrawer UI", () => {
  let host: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
  });

  async function setInput(selector: string, value: string) {
    const el = host.querySelector<HTMLInputElement>(selector)!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, value);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }

  function buttonByText(label: string): HTMLButtonElement {
    const btn = [...host.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.trim() === label);
    if (!btn) throw new Error(`Button not found: ${label}`);
    return btn;
  }

  it("resolves Solana NFT onchain and submits only changed NFT fields", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const onResolveNft = vi.fn().mockResolvedValue({
      mint: SAMPLE_MINT,
      name: "Mad Lads #42",
      image_url: "https://cdn.dsuc.website/madlad-42.png",
      collection: "Mad Lads",
    });

    await act(async () => {
      root.render(<AvatarDrawer user={baseUser()} onClose={vi.fn()} onSave={onSave} onResolveNft={onResolveNft} />);
    });

    await setInput('input[name="nft_input"]', `https://tensor.trade/item/${SAMPLE_MINT}`);
    await act(async () => {
      buttonByText("Lấy ảnh onchain").click();
    });

    expect(onResolveNft).toHaveBeenCalledWith(`https://tensor.trade/item/${SAMPLE_MINT}`);
    expect(host.textContent).toContain("Mad Lads #42");
    expect(host.textContent).toContain("Mad Lads");
    expect(host.textContent).toContain("7xKX…gAsU");

    await act(async () => {
      buttonByText("Lưu").click();
    });

    expect(onSave).toHaveBeenCalledWith({
      nft_avatar_url: "https://cdn.dsuc.website/madlad-42.png",
      nft_mint: SAMPLE_MINT,
    });
  });

  it("shows clear Vietnamese error when onchain NFT resolution fails", async () => {
    const onResolveNft = vi.fn().mockRejectedValue(new ApiError(404, "nft_not_found", "not found"));
    await act(async () => {
      root.render(<AvatarDrawer user={baseUser()} onClose={vi.fn()} onSave={vi.fn()} onResolveNft={onResolveNft} />);
    });

    await setInput('input[name="nft_input"]', SAMPLE_MINT);
    await act(async () => {
      buttonByText("Lấy ảnh onchain").click();
    });

    expect(host.textContent).toContain("Không tìm thấy metadata onchain");
  });

  it("clears both nft_avatar_url and nft_mint on Xoá NFT and clears avatar_url on Xoá ảnh", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const userWithNft = baseUser({
      nft_avatar_url: "https://cdn.dsuc.website/nft.png",
      nft_mint: SAMPLE_MINT,
    });

    await act(async () => {
      root.render(<AvatarDrawer user={userWithNft} onClose={vi.fn()} onSave={onSave} />);
    });

    await act(async () => {
      buttonByText("Xoá ảnh").click();
      buttonByText("Xoá NFT").click();
    });

    await act(async () => {
      buttonByText("Lưu").click();
    });

    expect(onSave).toHaveBeenCalledWith({
      avatar_url: null,
      nft_avatar_url: null,
      nft_mint: null,
    });
  });
});
