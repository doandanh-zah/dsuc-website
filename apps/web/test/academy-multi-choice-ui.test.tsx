// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => <a href={href} {...rest}>{children}</a> }));
vi.mock("@/lib/api/client", async (original) => ({ ...(await original<object>()), apiFetch: vi.fn() }));
vi.mock("@/components/ui/sheet", () => ({
  Sheet: ({ open, label, children }: { open: boolean; label: string; children: ReactNode }) => (open ? <div role="dialog" aria-label={label}>{children}</div> : null),
}));

import { LessonQuestions } from "@/components/academy/lesson/lesson-questions";
import { TestResultView } from "@/components/academy/test/test-result";
import { TestRunner } from "@/components/academy/test/test-runner";
import type { Attempt, TestInfo, TestResult } from "@/lib/academy/test";
import { apiFetch } from "@/lib/api/client";
import { LocaleProvider } from "@/lib/i18n";

let host: HTMLDivElement;
let root: Root;

async function flush(ms = 20) {
  await act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
}

beforeEach(() => {
  localStorage.clear();
  vi.mocked(apiFetch).mockReset();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("multi_choice learner UI", () => {
  it("toggles multiple options in LessonQuestions, submits string[], and supports retry", async () => {
    const submitted: unknown[] = [];
    vi.mocked(apiFetch).mockImplementation((async (_path: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as { question_id: string; answer: string[] };
      submitted.push(body);
      const exact = body.answer.length === 2 && body.answer.includes("a") && body.answer.includes("c");
      return { question_id: body.question_id, answer: body.answer, correct: exact, correct_answer: null, explanation: null };
    }) as never);

    await act(async () => {
      root.render(
        <LocaleProvider>
          <LessonQuestions
            lessonId="l-2-2"
            questions={[
              {
                id: "q-mc",
                type: "multi_choice",
                prompt: "Chọn các thành phần của Solana",
                options: [
                  { id: "a", text: "Ed25519" },
                  { id: "b", text: "SHA-1" },
                  { id: "c", text: "PDA" },
                ],
              },
            ]}
            initialAnswers={[]}
          />
        </LocaleProvider>,
      );
    });

    const buttons = () => [...host.querySelectorAll("button")];
    const checkBtn = () => buttons().find((b) => b.textContent?.trim() === "Kiểm tra")!;
    expect(checkBtn().disabled).toBe(true);

    // Partial selection -> wrong
    await act(async () => buttons().find((b) => b.textContent?.includes("Ed25519"))!.click());
    expect(checkBtn().disabled).toBe(false);
    await act(async () => checkBtn().click());
    await flush();
    expect(submitted[0]).toEqual({ question_id: "q-mc", answer: ["a"] });
    expect(host.textContent).toContain("Chưa đúng.");

    // Retry and select both in reverse order -> right
    await act(async () => buttons().find((b) => b.textContent?.trim() === "Làm lại")!.click());
    await act(async () => buttons().find((b) => b.textContent?.includes("PDA"))!.click());
    await act(async () => buttons().find((b) => b.textContent?.includes("Ed25519"))!.click());
    await act(async () => checkBtn().click());
    await flush();
    expect(submitted[1]).toEqual({ question_id: "q-mc", answer: ["c", "a"] });
    expect(host.textContent).toContain("Đúng.");
  });

  it("toggles multi_choice checkboxes in TestRunner via click and keyboard 1-9 and renders TestResultView", async () => {
    vi.mocked(apiFetch).mockResolvedValue({ saved_at: new Date().toISOString() } as never);
    const info: TestInfo = {
      id: "t-1",
      course_slug: "rust-anchor-co-ban",
      course_title: "Rust & Anchor",
      chapter: { number: 2, title: "Token & CPI" },
      title: "Bài test chương 2",
      description: null,
      question_count: 1,
      time_limit_minutes: 15,
      pass_percent: 70,
      max_attempts: 3,
      attempts_used: 0,
      cooldown_minutes: 30,
      next_attempt_at: null,
      passed: false,
      is_final: false,
      open_attempt_id: "att-1",
      last_result: null,
    };
    const attempt: Attempt = {
      id: "att-1",
      test_id: "t-1",
      attempt_number: 1,
      started_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
      questions: [
        {
          id: "q-mc",
          type: "multi_choice",
          prompt: "Chọn các lệnh CLI hợp lệ",
          options: [
            { id: "a", text: "spl-token create-token" },
            { id: "b", text: "solana airdrop 1" },
            { id: "c", text: "anchor mint" },
          ],
        },
      ],
      answers: {},
      flagged: [],
      saved_at: null,
    };

    await act(async () => {
      root.render(
        <LocaleProvider>
          <TestRunner info={info} attempt={attempt} onExit={vi.fn()} onSubmit={vi.fn(async () => {})} />
        </LocaleProvider>,
      );
    });

    const checkboxes = () => [...document.body.querySelectorAll('[role="checkbox"]')] as HTMLButtonElement[];
    expect(checkboxes()).toHaveLength(3);
    expect(checkboxes()[0].getAttribute("aria-checked")).toBe("false");

    // Click option 1
    await act(async () => checkboxes()[0].click());
    expect(checkboxes()[0].getAttribute("aria-checked")).toBe("true");

    // Keyboard "2" toggles option 2 on, then "1" toggles option 1 off
    await act(async () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "2" })));
    expect(checkboxes()[1].getAttribute("aria-checked")).toBe("true");
    await act(async () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "1" })));
    expect(checkboxes()[0].getAttribute("aria-checked")).toBe("false");
    expect(checkboxes()[1].getAttribute("aria-checked")).toBe("true");

    // Render TestResultView with array your_answer
    const result: TestResult = {
      attempt_id: "att-1",
      score: 0,
      total: 1,
      percent: 0,
      passed: false,
      pass_percent: 70,
      duration_seconds: 60,
      attempt_number: 1,
      max_attempts: 3,
      attempts_left: 2,
      next_attempt_at: null,
      submitted_at: new Date().toISOString(),
      auto_submitted: false,
      review: [
        {
          question_id: "q-mc",
          number: 1,
          prompt: "Chọn các lệnh CLI hợp lệ",
          correct: false,
          your_answer: ["solana airdrop 1", "anchor mint"],
          correct_answer: null,
          explanation: null,
          lesson: null,
        },
      ],
      unlocked: null,
    };
    await act(async () => {
      root.render(
        <LocaleProvider>
          <TestResultView info={info} result={result} now={Date.now()} onRetry={vi.fn()} busy={false} />
        </LocaleProvider>,
      );
    });
    expect(host.textContent).toContain("solana airdrop 1, anchor mint");
  });
});
