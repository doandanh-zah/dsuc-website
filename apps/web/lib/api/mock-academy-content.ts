// Public mock lesson content. Answer keys live only in lib/mock-server.
import type { CodeFile, LessonContent } from "@/lib/academy/lesson";
import { MOCK_HTML5_ASSET_ID, MOCK_YOUTUBE_ASSET_ID, mockSubtitleSummaries, } from "@/lib/api/mock-academy-subtitles";
export type MockQuestion = {
    id: string;
    type: "choice";
    prompt: string;
    options: {
        id: string;
        text: string;
    }[];
} | {
    id: string;
    type: "multi_choice";
    prompt: string;
    options: {
        id: string;
        text: string;
    }[];
} | {
    id: string;
    type: "text";
    prompt: string;
} | {
    id: string;
    type: "code";
    prompt: string;
    playground_url: string | null;
    test_count: number;
};
export type MockLessonBody = {
    content: LessonContent;
    questions: MockQuestion[];
};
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
    },
    {
        id: "q2",
        type: "text",
        prompt: "Hàm CPI dùng để mint là token::______",
    },
    {
        id: "q3",
        type: "code",
        prompt: "Gọi increment trên counter đã deploy, xử lý lỗi CounterFull",
        playground_url: "/playground?exercise=counter-full",
        test_count: 3,
    },
    {
        id: "q4",
        type: "multi_choice",
        prompt: "Những account nào cần có trong lệnh token::mint_to?",
        options: [
            { id: "a", text: "mint" },
            { id: "b", text: "to (token account nhận)" },
            { id: "c", text: "authority (mint authority)" },
            { id: "d", text: "validator" },
        ],
    },
];
const BODIES: Record<string, MockLessonBody> = {
    "l-1-1": {
        content: {
            type: "video",
            video_url: "https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4",
            poster_url: "/images/mock/course-1.jpg",
            video_asset_id: MOCK_HTML5_ASSET_ID,
            start_seconds: 0,
            end_seconds: null,
            subtitles: mockSubtitleSummaries(MOCK_HTML5_ASSET_ID),
            summary: "Tổng quan mô hình Account và Program trên Solana với phụ đề song ngữ Việt - Anh hỗ trợ chế độ Overlay và Docked.",
            resources: [
                { title: "Tài liệu Solana Accounts", url: "https://solana.com/docs/core/accounts", kind: "link" },
            ],
        },
        questions: [MINT_QUESTIONS[0]],
    },
    "l-2-1": {
        content: {
            type: "video",
            video_url: "https://www.youtube.com/watch?v=0P8JeL3TURU",
            poster_url: null,
            video_asset_id: MOCK_YOUTUBE_ASSET_ID,
            start_seconds: 10,
            end_seconds: 65,
            subtitles: mockSubtitleSummaries(MOCK_YOUTUBE_ASSET_ID),
            summary: "Giải thích Mint account, Associated Token Account (ATA) và cách xác thực chữ ký authority khi gọi CPI trên Solana.",
            resources: [
                { title: "Slide bài giảng (PDF)", url: "/images/mock/slides/token-account.pdf", kind: "pdf" },
                { title: "Tài liệu SPL Token", url: "https://spl.solana.com/token", kind: "link" },
            ],
        },
        questions: [MINT_QUESTIONS[0]],
    },
    "l-2-2": {
        content: {
            type: "reading",
            files: [LIB_RS, CARGO_TOML, TEST_TS],
            media: [
                {
                    id: "cpi-walkthrough",
                    title: "Minh hoạ luồng gọi CPI token::mint_to",
                    video_url: "https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4",
                    poster_url: "/images/mock/course-1.jpg",
                    video_asset_id: MOCK_HTML5_ASSET_ID,
                    start_seconds: 0,
                    end_seconds: null,
                    subtitles: mockSubtitleSummaries(MOCK_HTML5_ASSET_ID),
                },
                {
                    id: "mint-recap",
                    title: "Ôn lại Mint & ATA (đoạn 00:10 – 00:52)",
                    video_url: "https://www.youtube.com/watch?v=0P8JeL3TURU",
                    poster_url: null,
                    video_asset_id: MOCK_YOUTUBE_ASSET_ID,
                    start_seconds: 10,
                    end_seconds: 52,
                    subtitles: mockSubtitleSummaries(MOCK_YOUTUBE_ASSET_ID),
                },
            ],
            markdown: `## Mint là gì

Mỗi loại token trên Solana có một **Mint account** giữ tổng cung và quyền mint. Muốn tạo thêm token, chương trình phải gọi Token Program qua CPI. Bạn có thể [xem lại đoạn Mint & ATA](#media:mint-recap) nếu cần ôn nhanh khái niệm.

## Gọi Token Program bằng CPI

Ta dựng \`CpiContext\` từ account của Token Program và ba account liên quan: mint, tài khoản nhận và authority. Xem [dòng 10–15](#L10-15) ở panel code bên cạnh hoặc [xem video minh hoạ CPI](#media:cpi-walkthrough).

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
            video_url: "about:blank",
            poster_url: null,
            summary: "Chưa có video được duyệt cho bài này. Bạn có thể tham khảo tài liệu đi kèm; nội dung video vẫn còn thiếu.",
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
            },
            {
                id: "q2",
                type: "text",
                prompt: "Hàm tìm PDA và bump là Pubkey::______",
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
            },
        ],
    },
};
function genericBody(title: string, kind: "video" | "reading" | "slide" | "quiz"): MockLessonBody {
    const question: MockQuestion = {
        id: "q1",
        type: "choice",
        prompt: `Ý chính của bài “${title}” là gì?`,
        options: [
            { id: "a", text: "Làm nhỏ, ship sớm, đo kết quả" },
            { id: "b", text: "Học hết lý thuyết rồi mới làm" },
        ],
    };
    switch (kind) {
        case "video":
            return {
                content: {
                    type: "video",
                    video_url: "about:blank",
                    poster_url: null,
                    summary: `Chưa có video được duyệt cho bài “${title}”.`,
                    resources: [],
                },
                questions: [question],
            };
        case "slide":
            return {
                content: {
                    type: "slide",
                    pdf_url: null,
                    pages: [],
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
export type MockTestQuestion = {
    id: string;
    type: "choice";
    prompt: string;
    options: string[];
    lesson: string;
} | {
    id: string;
    type: "multi_choice";
    prompt: string;
    options: string[];
    lesson: string;
} | {
    id: string;
    type: "text";
    prompt: string;
    lesson: string;
};
export type MockTest = {
    description: string;
    minutes: number;
    questions: MockTestQuestion[];
};
const C = (id: string, lesson: string, prompt: string, options: string[]): MockTestQuestion => ({
    id, type: "choice", prompt, options, lesson,
});
const T = (id: string, lesson: string, prompt: string): MockTestQuestion => ({
    id, type: "text", prompt, lesson,
});
const TESTS: Record<string, MockTest> = {
    "l-1-t": {
        description: "Account, chương trình và môi trường Anchor. Làm đạt để mở chương 2.",
        minutes: 15,
        questions: [
            C("t1", "l-1-1", "Trên Solana, dữ liệu của chương trình nằm ở đâu?", ["Trong chương trình", "Trong account riêng", "Trong ví người gọi"]),
            C("t2", "l-1-1", "Account chứa mã chương trình được đánh dấu là gì?", ["executable", "writable", "signer"]),
            C("t3", "l-1-1", "Ai trả phí lưu trữ (rent) cho account mới?", ["Validator", "Người tạo account", "Chương trình System"]),
            T("t4", "l-1-2", "Lệnh tạo dự án Anchor mới là anchor ____"),
            C("t5", "l-1-2", "File khai báo cluster và ví mặc định của Anchor là?", ["Cargo.toml", "Anchor.toml", "package.json"]),
            T("t6", "l-1-2", "Lệnh build chương trình Anchor là anchor ____"),
            C("t7", "l-1-1", "Một giao dịch gồm những gì?", ["Chỉ chữ ký", "Danh sách instruction và chữ ký", "Chỉ số lamport"]),
            C("t8", "l-1-2", "Macro nào đánh dấu module chứa các instruction?", ["#[account]", "#[program]", "#[derive(Accounts)]"]),
            C("t9", "l-1-1", "Mạng nào dùng để thử miễn phí?", ["mainnet-beta", "devnet", "Không có"]),
            T("t10", "l-1-2", "Ngôn ngữ viết chương trình Anchor là ____"),
        ],
    },
    "l-2-t": {
        description: "Token và CPI. Làm đạt để mở khoá chương 3. Đề gồm trắc nghiệm và điền đáp án.",
        minutes: 15,
        questions: [
            C("t1", "l-2-2", "Trong lời gọi token::mint_to, account nào bắt buộc phải ký giao dịch?", ["mint", "authority (mint authority)", "token_program", "Tài khoản nhận (to)"]),
            C("t2", "l-2-1", "Account nào giữ tổng cung của token?", ["Mint", "Token account", "Ví owner"]),
            T("t3", "l-2-2", "Hàm CPI dùng để mint là token::______"),
            C("t4", "l-2-1", "Số dư token của một ví nằm ở đâu?", ["Trong ví", "Trong token account", "Trong mint"]),
            C("t5", "l-2-3", "decimals = 6 nghĩa là 1 token bằng bao nhiêu đơn vị nhỏ nhất?", ["1.000", "1.000.000", "6"]),
            T("t6", "l-2-4", "Viết tắt của Associated Token Account là ___"),
            C("t7", "l-2-2", "Lỗi nào xảy ra khi authority không ký?", ["OwnerMismatch hoặc thiếu chữ ký", "InsufficientFunds", "Không có lỗi"]),
            {
                id: "t8",
                type: "multi_choice",
                prompt: "Những lệnh nào thuộc hệ sinh thái CLI Solana / SPL Token?",
                options: ["spl-token create-token", "solana airdrop 1", "anchor mint", "npm deploy-sol"],
                lesson: "l-2-3",
            },
        ],
    },
    "l-3-t": {
        description: "PDA và CPI. Bài test cuối khoá: đạt để nhận chứng chỉ.",
        minutes: 12,
        questions: [
            C("t1", "l-3-1", "PDA được tạo từ những gì?", ["Chỉ program id", "Seeds + program id + bump", "Khoá bí mật"]),
            T("t2", "l-3-1", "Hàm tìm PDA và bump là Pubkey::______"),
            C("t3", "l-3-2", "CPI là gì?", ["Gọi chương trình khác từ chương trình của mình", "Một loại ví", "Phí giao dịch"]),
            C("t4", "l-3-2", "PDA ký thay trong CPI bằng hàm nào?", ["invoke", "invoke_signed", "sign"]),
            C("t5", "l-3-1", "Vì sao PDA không có private key?", ["Nằm ngoài đường cong ed25519", "Bị xoá", "Do validator giữ"]),
            T("t6", "l-3-2", "Kiểu context dùng cho CPI trong Anchor là ______"),
        ],
    },
};
function genericTest(testId: string, chapterTitle: string, lessonIds: string[]): MockTest {
    const l = (i: number) => lessonIds[i % Math.max(1, lessonIds.length)] ?? "";
    return {
        description: `Ôn lại chương “${chapterTitle}”. Làm đạt để mở chương tiếp theo.`,
        minutes: 10,
        questions: [
            C(`${testId}-1`, l(0), `Ý chính của chương “${chapterTitle}” là gì?`, ["Làm nhỏ, ship sớm, đo kết quả", "Học hết rồi mới làm", "Không cần thử"]),
            C(`${testId}-2`, l(1), "Khi bí, bạn nên làm gì trước?", ["Bỏ cuộc", "Đọc lại bài và hỏi mentor", "Đoán"]),
            T(`${testId}-3`, l(0), "Tên CLB viết tắt là ____"),
            C(`${testId}-4`, l(1), "Bài nộp nên kèm gì?", ["Link mã nguồn hoặc demo", "Không gì cả", "Ảnh chụp màn hình mờ"]),
        ],
    };
}
export function mockTest(testId: string, chapterTitle: string, lessonIds: string[]): MockTest {
    return TESTS[testId] ?? genericTest(testId, chapterTitle, lessonIds);
}
export function mockTestQuestionCount(testId: string): number | null {
    return TESTS[testId]?.questions.length ?? null;
}
