import { MAX_AIRDROP_SOL } from "./chain";

// The Playground terminal understands a handful of commands; everything else gets a hint.

export type TerminalCommand =
  | { kind: "empty" }
  | { kind: "test" }
  | { kind: "start" }
  | { kind: "airdrop"; sol: number }
  | { kind: "balance" }
  | { kind: "address" }
  | { kind: "clear" }
  | { kind: "help" }
  | { kind: "error"; message: string };

export const HELP_LINES = [
  "Lệnh hỗ trợ:",
  "  npm test            chạy test trong tests/",
  "  npm start           chạy client/index.ts (hàm main)",
  `  solana airdrop <n>  xin n SOL devnet cho ví playground (tối đa ${MAX_AIRDROP_SOL})`,
  "  solana balance      số dư ví playground",
  "  solana address      địa chỉ ví playground",
  "  clear               xoá màn hình",
  "  help                danh sách lệnh",
];

export function parseCommand(line: string): TerminalCommand {
  const words = line.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return { kind: "empty" };
  const [cmd, sub, ...rest] = words.map((w) => w.toLowerCase());
  const unknown: TerminalCommand = {
    kind: "error",
    message: `Lệnh không hỗ trợ: ${line.trim()}. Gõ help để xem danh sách.`,
  };

  if (cmd === "help" && !sub) return { kind: "help" };
  if ((cmd === "clear" || cmd === "cls") && !sub) return { kind: "clear" };

  if (cmd === "npm" || cmd === "pnpm" || cmd === "yarn") {
    const script = sub === "run" ? rest[0] : sub;
    const extra = sub === "run" ? rest.slice(1) : rest;
    if (extra.length) return unknown;
    if (script === "test" || script === "t") return { kind: "test" };
    if (script === "start") return { kind: "start" };
    return unknown;
  }

  if (cmd === "solana") {
    if (sub === "balance" && rest.length === 0) return { kind: "balance" };
    if (sub === "address" && rest.length === 0) return { kind: "address" };
    if (sub === "airdrop") {
      if (rest.length > 1) return { kind: "error", message: "Playground chỉ airdrop cho ví playground: solana airdrop <số SOL>." };
      const sol = rest.length ? Number(rest[0].replace(",", ".")) : 1;
      if (!Number.isFinite(sol) || sol <= 0) return { kind: "error", message: "Số SOL không hợp lệ. Ví dụ: solana airdrop 1" };
      if (sol > MAX_AIRDROP_SOL) return { kind: "error", message: `Devnet cho tối đa ${MAX_AIRDROP_SOL} SOL mỗi lần.` };
      return { kind: "airdrop", sol };
    }
    return unknown;
  }

  return unknown;
}

/** The command line echoed into the terminal when a toolbar button runs it. */
export function commandLine(kind: "test" | "start" | "airdrop" | "balance", sol = 1): string {
  switch (kind) {
    case "test":
      return "npm test";
    case "start":
      return "npm start";
    case "airdrop":
      return `solana airdrop ${sol}`;
    case "balance":
      return "solana balance";
  }
}
