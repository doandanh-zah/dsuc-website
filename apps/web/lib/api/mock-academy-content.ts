// Lesson bodies and answer keys for the Academy mock. Answer keys stay here, in the mock "server":
// a real API never sends them to the browser (see lib/academy/lesson.ts).

import type { CodeFile, LessonContent } from "@/lib/academy/lesson";

export type MockQuestion =
  | { id: string; type: "choice"; prompt: string; options: { id: string; text: string }[]; answer: string; explanation: string }
  | { id: string; type: "text"; prompt: string; answer: string; explanation: string }
  | { id: string; type: "code"; prompt: string; playground_url: string | null; test_count: number };

export type MockLessonBody = { content: LessonContent; questions: MockQuestion[] };

const LIB_RS: CodeFile = {
  name: "lib.rs",
  path: "programs/dsuc_token/src/lib.rs",
  language: "rust",
  highlight: [[10, 15]],
  code: `use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount};

declare_id!("DsUc1111111111111111111111111111111111111111");

#[program]
pub mod dsuc_token {
    use super::*;
    // mint thêm token vào tài khoản người nhận
    pub fn mint_to(ctx: Context<MintTo>, amount: u64) -> Result<()> {
        let cpi = CpiContext::new(
            ctx.accounts.token_program.to_account_info(),
            token::MintTo { mint: ctx.accounts.mint.to_account_info(), to: ctx.accounts.to.to_account_info(), authority: ctx.accounts.authority.to_account_info() },
        );
        token::mint_to(cpi, amount)
    }
}

#[derive(Accounts)]
pub struct MintTo<'info> {
    #[account(mut)]
    pub mint: Account<'info, Mint>,
    #[account(mut, token::mint = mint)]
    pub to: Account<'info, TokenAccount>,
    pub authority: Signer<'info>,
    pub token_program: Program<'info, Token>,
}`,
};

const CARGO_TOML: CodeFile = {
  name: "Cargo.toml",
  path: "programs/dsuc_token/Cargo.toml",
  language: "toml",
  highlight: [[10, 11]],
  code: `[package]
name = "dsuc_token"
version = "0.1.0"
edition = "2021"

[lib]
crate-type = ["cdylib", "lib"]

[dependencies]
anchor-lang = "0.31.1"
anchor-spl = "0.31.1"`,
};

const TEST_TS: CodeFile = {
  name: "tests/dsuc.ts",
  path: "tests/dsuc.ts",
  language: "typescript",
  highlight: [[8, 13]],
  code: `import * as anchor from "@coral-xyz/anchor";
import { getAccount } from "@solana/spl-token";

describe("dsuc_token", () => {
  const program = anchor.workspace.DsucToken;

  it("mint 1.000 token", async () => {
    await program.methods
      .mintTo(new anchor.BN(1_000))
      .accounts({ mint, to: ata, authority: wallet.publicKey })
      .rpc();
    const account = await getAccount(provider.connection, ata);
    expect(Number(account.amount)).toBe(1_000);
  });
});`,
};

const MINT_QUESTIONS: MockQuestion[] = [
  {
    id: "q1",
    type: "choice",
    prompt: "token::mint_to cần account nào ký?",
    options: [
      { id: "a", text: "mint" },
      { id: "b", text: "authority (mint authority)" },
      { id: "c", text: "token_program" },
    ],
    answer: "b",
    explanation: "Chỉ mint authority được phép tạo thêm token.",
  },
  {
    id: "q2",
    type: "text",
    prompt: "Hàm CPI dùng để mint là token::______",
    answer: "mint_to",
    explanation: "Xem lại dòng 15 trong panel code.",
  },
  {
    id: "q3",
    type: "code",
    prompt: "Giới hạn mint tối đa 1.000 token",
    playground_url: null,
    test_count: 3,
  },
];

const BODIES: Record<string, MockLessonBody> = {
  "l-2-2": {
    content: {
      type: "reading",
      files: [LIB_RS, CARGO_TOML, TEST_TS],
      markdown: `## Mint là gì

Mỗi loại token trên Solana có một **Mint account** giữ tổng cung và quyền mint. Muốn tạo thêm token, chương trình phải gọi Token Program qua CPI.

## Gọi Token Program bằng CPI

Ta dựng \`CpiContext\` từ account của Token Program và ba account liên quan: mint, tài khoản nhận và authority. Xem [dòng 10–15](#L10-15) ở panel code bên cạnh.

1. Lấy \`token_program\` làm chương trình được gọi.
2. Truyền \`token::MintTo { mint, to, authority }\`.
3. Gọi \`token::mint_to(cpi, amount)\` ở [dòng 15](#L15).

Thư viện \`anchor-spl\` khai báo trong [Cargo.toml dòng 10–11](#Cargo.toml:L10-11).

## Kiểm tra quyền

Nếu authority không ký, giao dịch bị từ chối với lỗi \`OwnerMismatch\`. Đây là lớp bảo vệ quan trọng nhất của một token.

> Struct \`MintTo\` ở [dòng 20–27](#L20-27) ràng buộc \`to\` phải thuộc đúng \`mint\`.

## Chạy thử

Bài test ở [tests/dsuc.ts dòng 8–13](#tests/dsuc.ts:L8-13) mint 1.000 token rồi đọc lại số dư. Chạy \`anchor test\` trên máy của bạn hoặc mở Playground ở câu hỏi cuối bài.`,
    },
    questions: MINT_QUESTIONS,
  },
  "l-2-3": {
    content: {
      type: "video",
      // Sample video from the YouTube IFrame API docs; mentors paste the real link in Admin.
      video_url: "https://www.youtube.com/watch?v=M7lc1UVf-VE",
      poster_url: "/images/mock/course-1.jpg",
      summary:
        "Trong bài này bạn tạo một mint mới bằng Anchor, đặt 6 chữ số thập phân và mint 1.000 token vào ví nhúng của mình trên devnet. Xem hết video rồi làm bài test chương 2.",
      resources: [
        { title: "Slide bài giảng (PDF)", url: "/images/mock/slides/token-account.pdf", kind: "pdf" },
        { title: "Mã nguồn mẫu trên GitHub", url: "https://github.com/solana-developers/program-examples", kind: "github" },
        { title: "Tài liệu SPL Token", url: "https://spl.solana.com/token", kind: "link" },
      ],
    },
    questions: [MINT_QUESTIONS[0]],
  },
  "l-2-4": {
    content: {
      type: "slide",
      pdf_url: "/images/mock/slides/token-account.pdf",
      pages: [
        "Token account và ATA",
        "Mint giữ tổng cung và quyền mint",
        "Số dư nằm ở token account",
        "Mỗi ví giữ token trong một account riêng",
        "Địa chỉ ATA tính được từ ví và mint",
        "Ôn tập: mint, ATA, số dư",
      ].map((alt, i) => ({ image_url: `/images/mock/slides/token-account-${String(i + 1).padStart(2, "0")}.png`, alt })),
    },
    questions: MINT_QUESTIONS,
  },
  "l-3-3": {
    content: { type: "quiz", intro: "Năm câu ngắn để chắc bạn nắm PDA trước khi làm bài test chương 3." },
    questions: [
      {
        id: "q1",
        type: "choice",
        prompt: "PDA có khoá bí mật không?",
        options: [
          { id: "a", text: "Có, chương trình giữ khoá" },
          { id: "b", text: "Không, PDA nằm ngoài đường cong ed25519" },
        ],
        answer: "b",
        explanation: "PDA được tính để không có khoá bí mật; chỉ chương trình sở hữu mới \"ký\" thay được.",
      },
      {
        id: "q2",
        type: "text",
        prompt: "Hàm tìm PDA và bump là Pubkey::______",
        answer: "find_program_address",
        explanation: "find_program_address thử bump từ 255 trở xuống tới khi ra địa chỉ hợp lệ.",
      },
      {
        id: "q3",
        type: "choice",
        prompt: "Seed nào thường dùng cho PDA lưu hồ sơ của một user?",
        options: [
          { id: "a", text: "[b\"profile\", user.key()]" },
          { id: "b", text: "Số ngẫu nhiên" },
          { id: "c", text: "Thời gian hiện tại" },
        ],
        answer: "a",
        explanation: "Seed cố định + khoá của user cho ra cùng một địa chỉ mỗi lần.",
      },
    ],
  },
};

/** A plain body for lessons without hand-written content. */
function genericBody(title: string, kind: "video" | "reading" | "slide" | "quiz"): MockLessonBody {
  const question: MockQuestion = {
    id: "q1",
    type: "choice",
    prompt: `Ý chính của bài “${title}” là gì?`,
    options: [
      { id: "a", text: "Làm nhỏ, ship sớm, đo kết quả" },
      { id: "b", text: "Học hết lý thuyết rồi mới làm" },
    ],
    answer: "a",
    explanation: "Mỗi bài trong Academy đều hướng tới việc ship một thứ nhỏ.",
  };
  switch (kind) {
    case "video":
      return {
        content: {
          type: "video",
          video_url: "https://www.youtube.com/watch?v=M7lc1UVf-VE",
          poster_url: "/images/act-01.jpg",
          summary: `Video ngắn về “${title}”. Ghi chú lại một câu hỏi để hỏi mentor ở buổi sinh hoạt.`,
          resources: [],
        },
        questions: [question],
      };
    case "slide":
      return {
        content: {
          type: "slide",
          pdf_url: "/images/mock/slides/token-account.pdf",
          pages: [1, 2, 3].map((n) => ({ image_url: `/images/mock/slides/token-account-0${n}.png`, alt: `Trang ${n}` })),
        },
        questions: [question],
      };
    case "quiz":
      return { content: { type: "quiz", intro: null }, questions: [question] };
    default:
      return {
        content: {
          type: "reading",
          files: [],
          markdown: `## Mở đầu\n\nBài đọc “${title}”. Đọc chậm, thử lại trên máy của bạn.\n\n## Làm thử\n\nViết ra ba điều bạn rút ra được rồi trả lời câu hỏi cuối bài.`,
        },
        questions: [question],
      };
  }
}

export function mockLessonBody(lessonId: string, title: string, kind: "video" | "reading" | "slide" | "quiz"): MockLessonBody {
  return BODIES[lessonId] ?? genericBody(title, kind);
}
