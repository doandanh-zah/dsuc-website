// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FlippableMemberPhoto } from "@/components/members/flippable-member-photo";

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

function mockReducedMotion(matches: boolean) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query === "(prefers-reduced-motion: reduce)" ? matches : false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

async function mount(node: React.ReactNode) {
  await act(async () => {
    root.render(node);
  });
}

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.useFakeTimers();
  mockReducedMotion(false);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.useRealTimers();
});

describe("FlippableMemberPhoto", () => {
  it("renders a static normal avatar without flip timer when nftAvatarUrl is absent", async () => {
    const intervalSpy = vi.spyOn(globalThis, "setInterval");
    await mount(
      <FlippableMemberPhoto
        name="Trần Minh Khoa"
        avatarUrl="https://cdn.dsuc.website/khoa.jpg"
        nftAvatarUrl={null}
      />,
    );

    const container = host.querySelector<HTMLElement>("[data-flippable]");
    expect(container?.dataset.flippable).toBe("false");
    expect(container?.dataset.face).toBe("avatar");
    expect(host.querySelectorAll("img")).toHaveLength(1);
    expect(host.querySelector("img")?.getAttribute("src")).toBe("https://cdn.dsuc.website/khoa.jpg");
    expect(host.textContent).not.toContain("NFT");
    expect(intervalSpy).not.toHaveBeenCalled();
    intervalSpy.mockRestore();
  });

  it("renders front & back faces and flips automatically every 10 seconds", async () => {
    await mount(
      <FlippableMemberPhoto
        name="Trần Minh Khoa"
        avatarUrl="https://cdn.dsuc.website/khoa.jpg"
        nftAvatarUrl="https://cdn.dsuc.website/khoa-nft.png"
        nftMint="7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU"
      />,
    );

    const container = host.querySelector<HTMLElement>('[data-flippable="true"]')!;
    const inner = host.querySelector<HTMLElement>('[data-flip-inner="true"]')!;
    expect(container).toBeTruthy();
    expect(container.dataset.face).toBe("avatar");
    expect(inner.style.transform).toBe("rotateY(0deg)");
    expect(host.querySelectorAll("img")).toHaveLength(2);
    expect(host.textContent).toContain("NFT");

    await act(async () => {
      vi.advanceTimersByTime(10_000);
    });
    expect(container.dataset.face).toBe("nft");
    expect(inner.style.transform).toBe("rotateY(180deg)");

    await act(async () => {
      vi.advanceTimersByTime(10_000);
    });
    expect(container.dataset.face).toBe("avatar");
    expect(inner.style.transform).toBe("rotateY(0deg)");
  });

  it("flips immediately on hover, pauses the 10s timer during hover, and reverts on leave", async () => {
    await mount(
      <FlippableMemberPhoto
        name="Trần Minh Khoa"
        avatarUrl="https://cdn.dsuc.website/khoa.jpg"
        nftAvatarUrl="https://cdn.dsuc.website/khoa-nft.png"
      />,
    );

    const container = host.querySelector<HTMLElement>('[data-flippable="true"]')!;
    expect(container.dataset.face).toBe("avatar");

    await act(async () => {
      container.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
    });
    expect(container.dataset.face).toBe("nft");

    // While hovered, 10s timer is paused so face stays NFT.
    await act(async () => {
      vi.advanceTimersByTime(25_000);
    });
    expect(container.dataset.face).toBe("nft");

    await act(async () => {
      container.dispatchEvent(new MouseEvent("mouseout", { bubbles: true }));
    });
    expect(container.dataset.face).toBe("avatar");

    // After leaving, 10s auto-flip resumes cleanly.
    await act(async () => {
      vi.advanceTimersByTime(10_000);
    });
    expect(container.dataset.face).toBe("nft");
  });

  it("disables auto-flip when prefers-reduced-motion is enabled", async () => {
    mockReducedMotion(true);
    await mount(
      <FlippableMemberPhoto
        name="Trần Minh Khoa"
        avatarUrl="https://cdn.dsuc.website/khoa.jpg"
        nftAvatarUrl="https://cdn.dsuc.website/khoa-nft.png"
      />,
    );

    const container = host.querySelector<HTMLElement>('[data-flippable="true"]')!;
    expect(container.dataset.face).toBe("avatar");

    await act(async () => {
      vi.advanceTimersByTime(30_000);
    });
    expect(container.dataset.face).toBe("avatar");
  });

  it("disables flipping cleanly and falls back to normal avatar when NFT image fails to load", async () => {
    await mount(
      <FlippableMemberPhoto
        name="Trần Minh Khoa"
        avatarUrl="https://cdn.dsuc.website/khoa.jpg"
        nftAvatarUrl="https://cdn.dsuc.website/broken-nft.png"
      />,
    );

    const nftImg = host.querySelector<HTMLImageElement>('[data-face-layer="nft"] img')!;
    expect(nftImg).toBeTruthy();

    await act(async () => {
      nftImg.dispatchEvent(new Event("error"));
    });

    const container = host.querySelector<HTMLElement>("[data-flippable]")!;
    expect(container.dataset.flippable).toBe("false");
    expect(container.dataset.face).toBe("avatar");
    expect(host.querySelectorAll("img")).toHaveLength(1);
    expect(host.querySelector("img")?.getAttribute("src")).toBe("https://cdn.dsuc.website/khoa.jpg");
  });
});
