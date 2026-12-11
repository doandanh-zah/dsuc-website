// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MemberCard } from "@/components/members/member-card";
import { Avatar } from "@/components/ui/avatar";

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

describe("Avatar broken-image fallback", () => {
  it("sets referrerPolicy=no-referrer, falls back to initials on error, and resets when src changes", async () => {
    await act(async () => {
      root.render(<Avatar name="Nguyen Van A" src="https://broken.example.test/a.png" size={48} />);
    });

    const img = host.querySelector("img");
    expect(img).not.toBeNull();
    expect(img?.getAttribute("referrerpolicy")).toBe("no-referrer");

    await act(async () => {
      img?.dispatchEvent(new Event("error"));
    });

    expect(host.querySelector("img")).toBeNull();
    expect(host.textContent).toBe("VA");

    await act(async () => {
      root.render(<Avatar name="Nguyen Van A" src="https://media.dsuc.website/uploads/2026/12/new.png" size={48} />);
    });

    const nextImg = host.querySelector("img");
    expect(nextImg).not.toBeNull();
    expect(nextImg?.getAttribute("src")).toBe("https://media.dsuc.website/uploads/2026/12/new.png");
    expect(nextImg?.getAttribute("referrerpolicy")).toBe("no-referrer");
  });
});

describe("MemberCard broken-image fallback", () => {
  it("sets referrerPolicy=no-referrer and falls back to initials on image error", async () => {
    await act(async () => {
      root.render(
        <MemberCard
          member={{
            handle: "nguyenvana",
            display_name: "Nguyen Van A",
            avatar_url: "https://broken.example.test/member.png",
            role: "member",
            position: null,
            department: null,
            member_number: 7,
            socials: null,
          }}
          departmentNames={{}}
        />,
      );
    });

    const photo = host.querySelector<HTMLImageElement>('img[src="https://broken.example.test/member.png"]');
    expect(photo).not.toBeNull();
    expect(photo?.getAttribute("referrerpolicy")).toBe("no-referrer");

    await act(async () => {
      photo?.dispatchEvent(new Event("error"));
    });

    expect(host.querySelector('img[src="https://broken.example.test/member.png"]')).toBeNull();
    expect(host.textContent).toContain("VA");
  });
});
