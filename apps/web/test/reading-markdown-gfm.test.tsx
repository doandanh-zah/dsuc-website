// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ReadingArticle } from "@/components/academy/lesson/reading-lesson";
import type { LineRef } from "@/lib/academy/lesson";

let root: Root;
let host: HTMLDivElement;

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  localStorage.clear();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.restoreAllMocks();
});

async function render(node: Parameters<Root["render"]>[0]) {
  await act(async () => root.render(node));
}

const COURSE_01_LESSON_01_TABLE = `
## Khái niệm cốt lõi

| Khái niệm | Vai trò | Ví dụ |
|---|---|---|
| Blockchain | Hạ tầng lưu trữ và xác thực trạng thái | Solana |
| SOL | Tài sản native của mạng | Trả phí, staking |
| Program | Logic được mạng thực thi | Program chuyển SOL |
| dApp | Ứng dụng tương tác với mạng | Website bỏ phiếu |
`;

describe("ReadingArticle GFM markdown support", () => {
  it("renders Course 01 Lesson 01 table as semantic HTML inside a horizontal scroll container", async () => {
    await render(<ReadingArticle markdown={COURSE_01_LESSON_01_TABLE} />);

    const table = host.querySelector("table");
    expect(table).not.toBeNull();
    expect(table?.parentElement?.className).toContain("overflow-x-auto");
    expect(table?.parentElement?.className).toContain("max-w-full");

    const headers = [...host.querySelectorAll("thead th")].map((el) => el.textContent);
    expect(headers).toEqual(["Khái niệm", "Vai trò", "Ví dụ"]);

    const rows = [...host.querySelectorAll("tbody tr")];
    expect(rows).toHaveLength(4);
    expect([...rows[0].querySelectorAll("td")].map((el) => el.textContent)).toEqual([
      "Blockchain",
      "Hạ tầng lưu trữ và xác thực trạng thái",
      "Solana",
    ]);
    expect([...rows[3].querySelectorAll("td")].map((el) => el.textContent)).toEqual([
      "dApp",
      "Ứng dụng tương tác với mạng",
      "Website bỏ phiếu",
    ]);

    // Ensure raw markdown pipe syntax is not leaked as plain text
    expect(host.textContent).not.toContain("|---|---|---|");
  });

  it("supports inline code, bold, links, Vietnamese Unicode, column alignment, and long text inside cells", async () => {
    const md = `
| Mục | Cú pháp | Tài liệu | Ghi chú |
|:---|:---:|---:|:---|
| **PDA** | \`Pubkey::find_program_address\` | [Solana Docs](https://solana.com/docs) | Địa chỉ dẫn xuất không có khoá bí mật, dùng để lưu trữ trạng thái chương trình trên mạng lưới phân tán dài hạn. |
`;
    await render(<ReadingArticle markdown={md} />);

    const ths = [...host.querySelectorAll("thead th")] as HTMLElement[];
    expect(ths[0].style.textAlign).toBe("left");
    expect(ths[1].style.textAlign).toBe("center");
    expect(ths[2].style.textAlign).toBe("right");
    expect(ths[3].style.textAlign).toBe("left");

    const tds = [...host.querySelectorAll("tbody td")] as HTMLElement[];
    expect(tds[0].querySelector("strong")?.textContent).toBe("PDA");
    expect(tds[1].querySelector("code")?.textContent).toBe("Pubkey::find_program_address");
    expect(tds[1].style.textAlign).toBe("center");
    const link = tds[2].querySelector("a");
    expect(link?.getAttribute("href")).toBe("https://solana.com/docs");
    expect(link?.getAttribute("target")).toBe("_blank");
    expect(tds[3].textContent).toContain("Địa chỉ dẫn xuất không có khoá bí mật");
  });

  it("renders GFM strikethrough, read-only task lists, and safe autolinks", async () => {
    const md = `
Văn bản ~~đã bỏ~~ và link tự động https://solana.com trong câu.

- [x] Cài đặt Solana CLI
- [ ] Tạo ví devnet
`;
    await render(<ReadingArticle markdown={md} />);

    const del = host.querySelector("del");
    expect(del?.textContent).toBe("đã bỏ");
    expect(del?.className).toContain("line-through");

    const autolink = host.querySelector('a[href^="https://solana.com"]');
    expect(autolink).not.toBeNull();
    expect(autolink?.getAttribute("href")).toBe("https://solana.com/");
    expect(autolink?.getAttribute("rel")).toContain("noopener");

    const checkboxes = [...host.querySelectorAll('input[type="checkbox"]')] as HTMLInputElement[];
    expect(checkboxes).toHaveLength(2);
    expect(checkboxes[0].checked).toBe(true);
    expect(checkboxes[0].disabled).toBe(true);
    expect(checkboxes[1].checked).toBe(false);
    expect(checkboxes[1].disabled).toBe(true);
  });

  it("keeps skipHtml, blocks unsafe javascript: links, and preserves line refs, media refs, heading anchors, and code blocks", async () => {
    const onLineRef = vi.fn<(ref: LineRef) => void>();
    const onMediaRef = vi.fn<(mediaId: string) => void>();

    const md = `
## Kiểm tra bảo mật

<script>alert(1)</script>
<img src="x" onerror="alert(1)" />

| Link | Kết quả |
|---|---|
| [XSS](javascript:alert(1)) | Bị chặn |
| [Dòng 10-15](#lib.rs:L10-15) | Mở code |
| [Video demo](#media:cpi-walkthrough) | Nhảy video |

\`\`\`rust
pub fn main() {}
\`\`\`
`;
    await render(<ReadingArticle markdown={md} onLineRef={onLineRef} onMediaRef={onMediaRef} />);

    // Security: raw HTML skipped, javascript: URL blocked
    expect(host.querySelector("script")).toBeNull();
    expect(host.querySelector("img")).toBeNull();
    expect(host.querySelector('a[href^="javascript:"]')).toBeNull();
    expect(host.textContent).toContain("XSS");

    // Heading anchor preserved
    const h2 = host.querySelector("h2");
    expect(h2?.getAttribute("id")).toBe("kiem-tra-bao-mat");

    // Code block preserved
    const preCode = host.querySelector("pre code");
    expect(preCode?.textContent).toContain("pub fn main()");

    // #line: and #media: buttons inside table cells work
    const buttons = [...host.querySelectorAll("td button")] as HTMLButtonElement[];
    expect(buttons).toHaveLength(2);
    await act(async () => {
      buttons[0].click();
      buttons[1].click();
    });
    expect(onLineRef).toHaveBeenCalledWith({ file: "lib.rs", from: 10, to: 15 });
    expect(onMediaRef).toHaveBeenCalledWith("cpi-walkthrough");
  });
});
