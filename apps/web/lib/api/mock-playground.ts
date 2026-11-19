import { languageOf } from "@/lib/playground/exercise";
// Playground in mock mode (NEXT_PUBLIC_API_MOCK=1): one sample exercise (its simulated program for
// the mock devnet is in ./mock-playground-chain.ts). Submissions are kept in localStorage
// under "dsuc.mockPlayground" and mark the lesson's code question as done in the Academy progress.
//   localStorage.removeItem("dsuc.mockPlayground")        // forget submissions
//   localStorage.removeItem("dsuc.mockPlaygroundChain")   // empty the simulated devnet (balances, counters)
//
// Contract: lib/playground/exercise.ts.

import type { AnswerResult } from "@/lib/academy/lesson";
import type { Idl } from "@/lib/playground/idl";
import { ApiError } from "./errors";
import { readAcademyState, writeAcademyState } from "./mock-academy";

export const MOCK_PLAYGROUND_STORAGE_KEY = "dsuc.mockPlayground";
export const MOCK_PLAYGROUND_CHAIN_KEY = "dsuc.mockPlaygroundChain";

export const COUNTER_PROGRAM_ID = "CntHgBdifUZQ3X72h8ox3Cn7rtCM3QtB4CqMRotRuXwt";
export const COUNTER_MAX = 1000;
const SYSTEM_PROGRAM = "11111111111111111111111111111111";

export const COUNTER_IDL: Idl = {
  instructions: [
    {
      name: "initialize",
      discriminator: [175, 175, 109, 31, 13, 152, 155, 237],
      accounts: [
        { name: "counter", writable: true, signer: false, address: null },
        { name: "authority", writable: true, signer: true, address: null },
        { name: "system_program", writable: false, signer: false, address: SYSTEM_PROGRAM },
      ],
      args: [
        { name: "id", type: "u64" },
        { name: "start", type: "u64" },
      ],
    },
    {
      name: "increment",
      discriminator: [11, 18, 104, 9, 104, 174, 59, 33],
      accounts: [
        { name: "counter", writable: true, signer: false, address: null },
        { name: "authority", writable: false, signer: true, address: null },
      ],
      args: [],
    },
  ],
  accounts: [
    {
      name: "Counter",
      discriminator: [255, 176, 4, 245, 188, 253, 124, 25],
      fields: [
        { name: "authority", type: "pubkey" },
        { name: "count", type: "u64" },
        { name: "bump", type: "u8" },
      ],
    },
  ],
  errors: [{ code: 6000, name: "CounterFull", msg: "Counter đã đạt giới hạn 1000" }],
};

const LIB_RS = `use anchor_lang::prelude::*;

declare_id!("${COUNTER_PROGRAM_ID}");

pub const MAX_COUNT: u64 = 1000;

#[program]
pub mod counter {
    use super::*;

    /// Tạo counter (PDA theo authority + id) với giá trị ban đầu \`start\`.
    pub fn initialize(ctx: Context<Initialize>, _id: u64, start: u64) -> Result<()> {
        require!(start <= MAX_COUNT, CounterError::CounterFull);
        let counter = &mut ctx.accounts.counter;
        counter.authority = ctx.accounts.authority.key();
        counter.count = start;
        counter.bump = ctx.bumps.counter;
        Ok(())
    }

    /// Tăng count thêm 1. Đã đạt MAX_COUNT thì trả lỗi CounterFull (mã 6000).
    pub fn increment(ctx: Context<Increment>) -> Result<()> {
        let counter = &mut ctx.accounts.counter;
        require!(counter.count < MAX_COUNT, CounterError::CounterFull);
        counter.count += 1;
        Ok(())
    }
}

#[derive(Accounts)]
#[instruction(id: u64)]
pub struct Initialize<'info> {
    #[account(
        init,
        payer = authority,
        space = 8 + Counter::INIT_SPACE,
        seeds = [b"counter", authority.key().as_ref(), &id.to_le_bytes()],
        bump
    )]
    pub counter: Account<'info, Counter>,
    #[account(mut)]
    pub authority: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Increment<'info> {
    #[account(mut, has_one = authority)]
    pub counter: Account<'info, Counter>,
    pub authority: Signer<'info>,
}

#[account]
#[derive(InitSpace)]
pub struct Counter {
    pub authority: Pubkey,
    pub count: u64,
    pub bump: u8,
}

#[error_code]
pub enum CounterError {
    #[msg("Counter đã đạt giới hạn 1000")]
    CounterFull,
}
`;

const COUNTER_TS = `import { AnchorError, program, wallet } from "@dsuc/playground";

export type IncrementResult =
  | { ok: true; signature: string }
  | { ok: false; error: "CounterFull" };

/**
 * Gọi lệnh increment của chương trình counter đã deploy trên devnet.
 *
 * Khi counter đã đạt 1000, chương trình trả lỗi CounterFull (mã 6000).
 * Bắt lỗi đó và trả về { ok: false, error: "CounterFull" } thay vì để lỗi văng ra.
 * Lỗi khác vẫn ném tiếp.
 */
export async function incrementCounter(counter: string): Promise<IncrementResult> {
  const signature = await program.methods
    .increment()
    .accounts({ counter, authority: wallet.publicKey })
    .rpc();

  // TODO: bắt AnchorError có code "CounterFull" và trả về { ok: false, error: "CounterFull" }
  return { ok: true, signature };
}
`;

const SETUP_TS = `import { findProgramAddress, program, seed, wallet } from "@dsuc/playground";

/** Tạo một counter mới của ví playground, bắt đầu từ \`start\`, trả về địa chỉ counter. */
export async function createCounter(start = 0): Promise<string> {
  const id = BigInt(Date.now()) * 1000n + BigInt(Math.floor(Math.random() * 1000));
  const [counter] = await findProgramAddress([
    seed.utf8("counter"),
    seed.address(wallet.publicKey),
    seed.u64(id),
  ]);
  await program.methods.initialize(id, start).accounts({ counter, authority: wallet.publicKey }).rpc();
  return counter;
}

/** Đọc giá trị count hiện tại trên devnet. */
export async function readCount(counter: string): Promise<number> {
  const account = await program.account.counter.fetch(counter);
  return account.count;
}
`;

const INDEX_TS = `import { LAMPORTS_PER_SOL, connection, wallet } from "@dsuc/playground";
import { incrementCounter } from "./counter";
import { createCounter, readCount } from "./setup";

// "Chạy" (npm start) gọi hàm main() này.
export async function main() {
  const balance = await connection.getBalance(wallet.publicKey);
  console.log(\`Ví playground \${wallet.publicKey} · \${balance / LAMPORTS_PER_SOL} SOL\`);

  const counter = await createCounter(998);
  console.log(\`Counter mới: \${counter} (count = 998)\`);

  for (let i = 0; i < 3; i++) {
    const result = await incrementCounter(counter);
    if (result.ok) console.log(\`increment ok · count = \${await readCount(counter)}\`);
    else console.log(\`Dừng: \${result.error}\`);
  }
}
`;

const TEST_TS = `import { incrementCounter } from "../client/counter";
import { createCounter, readCount } from "../client/setup";

test("increment tăng count thêm 1", async () => {
  const counter = await createCounter(0);
  const result = await incrementCounter(counter);
  expect(result.ok).toBe(true);
  expect(await readCount(counter)).toBe(1);
});

test("trả về CounterFull khi count = 1000", async () => {
  const counter = await createCounter(1000);
  const result = await incrementCounter(counter);
  expect(result).toEqual({ ok: false, error: "CounterFull" });
  expect(await readCount(counter)).toBe(1000);
});

test("từ 999 tăng được lên 1000", async () => {
  const counter = await createCounter(999);
  const result = await incrementCounter(counter);
  expect(result.ok).toBe(true);
  expect(await readCount(counter)).toBe(1000);
});
`;

export const MOCK_EXERCISE_ID = "counter-full";

const MOCK_EXERCISES: Record<string, Record<string, unknown>> = {
  [MOCK_EXERCISE_ID]: {
    id: MOCK_EXERCISE_ID,
    title: "Counter có giới hạn",
    description:
      "Chương trình counter đã deploy sẵn trên devnet: lệnh increment trả lỗi CounterFull khi count đạt 1000.\n\nSửa hàm incrementCounter trong client/counter.ts để bắt lỗi đó và trả về { ok: false, error: \"CounterFull\" }. Giữ nguyên hai test đang đạt.",
    course_slug: "rust-anchor-co-ban",
    course_title: "Rust & Anchor cho người mới",
    chapter: { number: 2, title: "Token SPL" },
    lesson: { id: "l-2-2", title: "Mint token bằng CPI" },
    question_id: "q3",
    cluster: "devnet",
    program: { id: COUNTER_PROGRAM_ID, name: "counter", idl: COUNTER_IDL },
    files: [
      { path: "client/counter.ts", content: COUNTER_TS },
      { path: "client/setup.ts", content: SETUP_TS },
      { path: "client/index.ts", content: INDEX_TS },
      { path: "tests/counter.test.ts", content: TEST_TS },
      { path: "programs/counter/src/lib.rs", content: LIB_RS, readonly: true },
    ],
    entry: "client/index.ts",
    test_files: ["tests/counter.test.ts"],
    tests: [
      { name: "increment tăng count thêm 1" },
      { name: "trả về CounterFull khi count = 1000" },
      { name: "từ 999 tăng được lên 1000" },
    ],
    hints: [
      "Lỗi từ chương trình Anchor đến client dưới dạng AnchorError; tên lỗi nằm ở error.code (\"CounterFull\"), mã số ở error.number (6000).",
      "Bọc lời gọi .rpc() trong try/catch: nếu err instanceof AnchorError && err.code === \"CounterFull\" thì return { ok: false, error: \"CounterFull\" }, còn lại throw err.",
    ],
  },
};

type Submission = { passed: number; total: number; submitted_at: string };

function readSubmissions(): Record<string, Submission> {
  try {
    const raw = globalThis.localStorage?.getItem(MOCK_PLAYGROUND_STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, Submission>) : {};
  } catch {
    return {};
  }
}

function writeSubmissions(rows: Record<string, Submission>) {
  try {
    globalThis.localStorage?.setItem(MOCK_PLAYGROUND_STORAGE_KEY, JSON.stringify(rows));
  } catch {
    // Storage blocked: the submission lasts until reload.
  }
}

function body(init: RequestInit | undefined): Record<string, unknown> {
  try {
    const parsed: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : null;
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
  } catch {
    // fall through
  }
  throw new ApiError(400, "bad_request", "Body không hợp lệ (mock).");
}

/**
 * Mock grading trusts the browser's results (a real server must re-run the official tests or
 * check the chain itself; see lib/playground/exercise.ts).
 */
function submit(id: string, init: RequestInit | undefined) {
  const ex = MOCK_EXERCISES[id];
  if (!ex) throw new ApiError(404, "not_found", "Không tìm thấy bài tập (mock).");
  const b = body(init);
  const results = Array.isArray(b.client_results) ? b.client_results : [];
  const names = (ex.tests as { name: string }[]).map((t) => t.name);
  const passed = names.filter((n) =>
    results.some((r) => typeof r === "object" && r !== null && (r as { name?: unknown }).name === n && (r as { passed?: unknown }).passed === true),
  ).length;
  const total = names.length;
  const submitted_at = new Date().toISOString();
  if (passed < total) {
    return { accepted: false, passed, total, submitted_at, message: `Cần đạt đủ ${total}/${total} test.` };
  }
  writeSubmissions({ ...readSubmissions(), [id]: { passed, total, submitted_at } });

  // Mark the lesson's code question as done so the lesson page shows it.
  const lesson = ex.lesson as { id: string } | null;
  const qid = ex.question_id as string | null;
  if (lesson && qid) {
    const state = readAcademyState();
    const answer: AnswerResult = {
      question_id: qid,
      answer: `${passed}/${total} test`,
      correct: true,
      correct_answer: null,
      explanation: null,
    };
    state.answers = { ...state.answers, [lesson.id]: { ...state.answers?.[lesson.id], [qid]: answer } };
    writeAcademyState(state);
  }
  return { accepted: true, passed, total, submitted_at, message: null };
}

/** Playground routes of the mock backend; `undefined` when the path is not one of them. */
export function mockPlaygroundFetch(method: string, pathname: string, init?: RequestInit): unknown {
  const m = /^\/exercises\/([^/]+)(\/submissions)?$/.exec(pathname);
  if (!m) return undefined;
  const id = decodeURIComponent(m[1]);
  if (method === "GET" && !m[2]) {
    const ex = MOCK_EXERCISES[id];
    if (!ex) throw new ApiError(404, "not_found", "Không tìm thấy bài tập (mock).");
    return { ...ex, files: (ex.files as { path: string; content: string; readonly?: boolean }[]).map((f) => ({ ...f, readonly: f.readonly === true, language: languageOf(f.path) })), submission: readSubmissions()[id] ?? null };
  }
  if (method === "POST" && m[2]) return submit(id, init);
  return undefined;
}
