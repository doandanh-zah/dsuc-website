// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NftAvatarEditor } from "@/components/profile/nft-avatar-editor";
import { mapNftResolveError, type ResolvedNft } from "@/lib/admin/users";
import type { ApiFetch } from "@/lib/api/client";
import { ApiError } from "@/lib/api/errors";
import { mockFetch, type MockIdentity } from "@/lib/api/mock";
import type { Me } from "@/lib/api/types";
import { LocaleProvider } from "@/lib/i18n";
import {
  MY_NFT_RESOLVE_PATH,
  formFromMe,
  isDirty,
  patchBody,
  profileErrorField,
  resolveMyNft,
  validateProfile,
  type ProfileForm,
} from "@/lib/profile/profile";

const SAMPLE_MINT = "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU";

const baseMe = (over: Partial<Me> = {}): Me => ({
  id: "me-1",
  privy_did: "did:privy:me-1",
  email: "duong@dut.udn.vn",
  handle: "anhduong",
  display_name: "Nguyễn Ánh Dương",
  avatar_url: "https://cdn.dsuc.website/duong.jpg",
  nft_avatar_url: null,
  nft_mint: null,
  socials: null,
  solana_address: null,
  role: "member",
  position: null,
  department: "Technical",
  title: null,
  bio: null,
  skills: [],
  show_wallet: false,
  member_number: 1,
  created_at: "2026-01-01T00:00:00Z",
  ...over,
});

const validForm = (over: Partial<ProfileForm> = {}): ProfileForm => ({
  ...formFromMe(baseMe()),
  ...over,
});

describe("profile NFT avatar helpers", () => {
  it("hydrates nft_avatar_url and nft_mint from Me and tracks dirty state", () => {
    const initial = formFromMe(
      baseMe({
        nft_avatar_url: "https://cdn.dsuc.website/nft.png",
        nft_mint: SAMPLE_MINT,
      }),
    );
    expect(initial.nft_avatar_url).toBe("https://cdn.dsuc.website/nft.png");
    expect(initial.nft_mint).toBe(SAMPLE_MINT);
    expect(isDirty({ ...initial, nft_avatar_url: ` ${initial.nft_avatar_url} ` }, initial)).toBe(false);
    expect(isDirty({ ...initial, nft_avatar_url: "https://cdn.dsuc.website/nft-2.png", nft_mint: "" }, initial)).toBe(true);
  });

  it("clears nft_mint in patchBody when nft_avatar_url is cleared", () => {
    const body = patchBody(validForm({ nft_avatar_url: "", nft_mint: SAMPLE_MINT }));
    expect(body.nft_avatar_url).toBeNull();
    expect(body.nft_mint).toBeNull();

    const withNft = patchBody(
      validForm({
        nft_avatar_url: "  https://cdn.dsuc.website/nft.png  ",
        nft_mint: `  ${SAMPLE_MINT}  `,
      }),
    );
    expect(withNft.nft_avatar_url).toBe("https://cdn.dsuc.website/nft.png");
    expect(withNft.nft_mint).toBe(SAMPLE_MINT);
  });

  it("validates nft_avatar_url and nft_mint and maps server error fields", () => {
    expect(validateProfile(validForm({ nft_avatar_url: "http://example.com/a.png" })).nft_avatar_url).toBeDefined();
    expect(validateProfile(validForm({ nft_avatar_url: "https://example.com/a.svg" })).nft_avatar_url).toBeDefined();
    expect(validateProfile(validForm({ nft_avatar_url: "https://cdn.dsuc.website/nft.png", nft_mint: "not-a-mint" })).nft_mint).toBeDefined();
    expect(validateProfile(validForm({ nft_avatar_url: "https://cdn.dsuc.website/nft.png", nft_mint: SAMPLE_MINT }))).toEqual({});

    expect(profileErrorField("validation_error", "nft_avatar_url")).toBe("nft_avatar_url");
    expect(profileErrorField("validation_error", "nft_mint")).toBe("nft_mint");
    expect(profileErrorField("invalid_nft_avatar_url")).toBe("nft_avatar_url");
    expect(profileErrorField("invalid_nft_mint")).toBe("nft_mint");
  });

  it("calls POST /me/nft/resolve and maps 429 rate_limited and 422 invalid_nft_input", async () => {
    const fetcher = vi.fn().mockResolvedValue({
      mint: SAMPLE_MINT,
      name: "Mad Lads #42",
      image_url: "https://cdn.dsuc.website/madlad-42.png",
      collection: "Mad Lads",
    });

    const resolved = await resolveMyNft(`  ${SAMPLE_MINT}  `, fetcher as unknown as ApiFetch);
    expect(fetcher).toHaveBeenCalledWith(MY_NFT_RESOLVE_PATH, {
      method: "POST",
      body: JSON.stringify({ input: SAMPLE_MINT }),
    });
    expect(resolved).toEqual({
      mint: SAMPLE_MINT,
      name: "Mad Lads #42",
      image_url: "https://cdn.dsuc.website/madlad-42.png",
      collection: "Mad Lads",
    });

    expect(mapNftResolveError(new ApiError(429, "rate_limited", "Too many requests"))).toContain("quá nhanh");
    expect(mapNftResolveError(new ApiError(429, "rate_limited", "Too many requests"), "en")).toContain("Too many requests");
    expect(mapNftResolveError(new ApiError(422, "invalid_nft_input", "bad"))).toContain("mint Solana");
    expect(mapNftResolveError(new ApiError(422, "invalid_nft_input", "bad"), "en")).toContain("Solana mint");
  });

  it("supports POST /me/nft/resolve and PATCH /me NFT fields in mock mode", async () => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    });
    const identity: MockIdentity = { did: "did:privy:self" };

    const resolved = (await mockFetch(
      "/me/nft/resolve",
      { method: "POST", body: JSON.stringify({ input: `https://solscan.io/token/${SAMPLE_MINT}` }) },
      identity,
    )) as ResolvedNft;
    expect(resolved.mint).toBe(SAMPLE_MINT);
    expect(resolved.image_url).toMatch(/^https:\/\//);

    const saved = (await mockFetch(
      "/me",
      { method: "PATCH", body: JSON.stringify({ nft_avatar_url: resolved.image_url, nft_mint: resolved.mint }) },
      identity,
    )) as Me;
    expect(saved.nft_avatar_url).toBe(resolved.image_url);
    expect(saved.nft_mint).toBe(SAMPLE_MINT);

    const cleared = (await mockFetch(
      "/me",
      { method: "PATCH", body: JSON.stringify({ nft_avatar_url: null }) },
      identity,
    )) as Me;
    expect(cleared.nft_avatar_url).toBeNull();
    expect(cleared.nft_mint).toBeNull();

    vi.unstubAllGlobals();
  });
});

function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

function EditorHarness({
  initialUrl = "",
  initialMint = "",
  onResolveNft,
  onUploadImage,
  onLatest,
}: {
  initialUrl?: string;
  initialMint?: string;
  onResolveNft?: (input: string) => Promise<ResolvedNft>;
  onUploadImage?: (file: File) => Promise<{ url: string; width: number; height: number }>;
  onLatest: (next: { nft_avatar_url: string; nft_mint: string }) => void;
}) {
  const [url, setUrl] = useState(initialUrl);
  const [mint, setMint] = useState(initialMint);
  return (
    <LocaleProvider>
      <NftAvatarEditor
        nftAvatarUrl={url}
        nftMint={mint}
        onResolveNft={onResolveNft}
        onUploadImage={onUploadImage}
        onChange={(next) => {
          setUrl(next.nft_avatar_url);
          setMint(next.nft_mint);
          onLatest(next);
        }}
      />
    </LocaleProvider>
  );
}

describe("NftAvatarEditor UI", () => {
  let host: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    host.remove();
    vi.restoreAllMocks();
  });

  it("resolves onchain NFT and populates URL, mint, preview, and metadata", async () => {
    let latest = { nft_avatar_url: "", nft_mint: "" };
    const onResolveNft = vi.fn().mockResolvedValue({
      mint: SAMPLE_MINT,
      name: "Mad Lads #42",
      image_url: "https://cdn.dsuc.website/madlad-42.png",
      collection: "Mad Lads",
    });

    await act(async () => {
      root.render(<EditorHarness onResolveNft={onResolveNft} onLatest={(v) => { latest = v; }} />);
    });

    const input = host.querySelector<HTMLInputElement>('input[name="nft_input"]');
    expect(input).not.toBeNull();
    await act(async () => {
      setInputValue(input!, `https://solscan.io/token/${SAMPLE_MINT}`);
    });

    const fetchBtn = Array.from(host.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Lấy ảnh onchain"),
    );
    expect(fetchBtn).toBeDefined();

    await act(async () => {
      fetchBtn!.click();
    });

    expect(onResolveNft).toHaveBeenCalledWith(`https://solscan.io/token/${SAMPLE_MINT}`);
    expect(latest).toEqual({
      nft_avatar_url: "https://cdn.dsuc.website/madlad-42.png",
      nft_mint: SAMPLE_MINT,
    });
    expect(host.textContent).toContain("Mad Lads #42");
    expect(host.textContent).toContain("Mad Lads");
    expect(host.textContent).toContain("7xKX…gAsU");
    const img = host.querySelector("img");
    expect(img?.getAttribute("src")).toBe("https://cdn.dsuc.website/madlad-42.png");
    expect(img?.getAttribute("referrerpolicy")).toBe("no-referrer");
  });

  it("shows clear error when onchain resolve returns 429 rate_limited", async () => {
    const onResolveNft = vi.fn().mockRejectedValue(new ApiError(429, "rate_limited", "Too many requests"));

    await act(async () => {
      root.render(<EditorHarness onResolveNft={onResolveNft} onLatest={() => {}} />);
    });

    const input = host.querySelector<HTMLInputElement>('input[name="nft_input"]')!;
    await act(async () => {
      setInputValue(input, SAMPLE_MINT);
    });

    const fetchBtn = Array.from(host.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Lấy ảnh onchain"),
    )!;
    await act(async () => {
      fetchBtn.click();
    });

    expect(host.textContent).toContain("quá nhanh");
  });

  it("clears nft_mint when uploading or pasting a manual URL on the upload tab, and clears both on Xoá NFT", async () => {
    let latest = { nft_avatar_url: "https://cdn.dsuc.website/nft.png", nft_mint: SAMPLE_MINT };
    const onUploadImage = vi.fn().mockResolvedValue({
      url: "https://cdn.dsuc.website/uploaded-nft.png",
      width: 512,
      height: 512,
    });

    await act(async () => {
      root.render(
        <EditorHarness
          initialUrl={latest.nft_avatar_url}
          initialMint={latest.nft_mint}
          onUploadImage={onUploadImage}
          onLatest={(v) => { latest = v; }}
        />,
      );
    });

    const uploadTab = Array.from(host.querySelectorAll<HTMLButtonElement>('button[role="tab"]')).find((b) =>
      b.textContent?.includes("Tải ảnh lên"),
    );
    expect(uploadTab).toBeDefined();

    await act(async () => {
      uploadTab!.click();
    });

    const fileInput = host.querySelector<HTMLInputElement>('input[type="file"]');
    expect(fileInput).not.toBeNull();
    const fakeFile = new File(["png"], "nft.png", { type: "image/png" });
    Object.defineProperty(fileInput!, "files", { value: [fakeFile], configurable: true });

    await act(async () => {
      fileInput!.dispatchEvent(new Event("change", { bubbles: true }));
    });

    expect(onUploadImage).toHaveBeenCalledWith(fakeFile);
    expect(latest).toEqual({
      nft_avatar_url: "https://cdn.dsuc.website/uploaded-nft.png",
      nft_mint: "",
    });

    const removeBtn = Array.from(host.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Xoá NFT"),
    );
    expect(removeBtn).toBeDefined();
    await act(async () => {
      removeBtn!.click();
    });

    expect(latest).toEqual({ nft_avatar_url: "", nft_mint: "" });
  });
});
