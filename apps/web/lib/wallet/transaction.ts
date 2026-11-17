import {
  address,
  appendTransactionMessageInstructions,
  compileTransaction,
  createNoopSigner,
  createTransactionMessage,
  getTransactionEncoder,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  type Blockhash,
  type Instruction,
} from "@solana/kit";
import { getTransferSolInstruction } from "@solana-program/system";
import {
  TOKEN_PROGRAM_ADDRESS,
  findAssociatedTokenPda,
  getCreateAssociatedTokenIdempotentInstruction,
  getTransferCheckedInstruction,
} from "@solana-program/token";
import { DECIMALS, USDC_MINT, type TokenSymbol } from "./constants";

export type LatestBlockhash = { blockhash: string; lastValidBlockHeight: bigint };

export type WithdrawRequest = {
  token: TokenSymbol;
  from: string;
  to: string;
  /** Base units. */
  amount: bigint;
  /** USDC only: add an idempotent "create associated token account" for the recipient (sender pays rent). */
  createRecipientAccount: boolean;
};

export async function usdcAccountOf(owner: string): Promise<string> {
  const [ata] = await findAssociatedTokenPda({
    owner: address(owner),
    mint: address(USDC_MINT),
    tokenProgram: TOKEN_PROGRAM_ADDRESS,
  });
  return ata;
}

/**
 * Instructions for one withdrawal. The sender is a no-op signer: the transaction is signed
 * later in the browser by the user's own embedded wallet.
 */
export async function withdrawInstructions(req: WithdrawRequest): Promise<Instruction[]> {
  const sender = createNoopSigner(address(req.from));
  if (req.token === "SOL") {
    return [getTransferSolInstruction({ source: sender, destination: address(req.to), amount: req.amount })];
  }

  const mint = address(USDC_MINT);
  const [source, destination] = await Promise.all([usdcAccountOf(req.from), usdcAccountOf(req.to)]);
  const instructions: Instruction[] = [];
  if (req.createRecipientAccount) {
    instructions.push(
      getCreateAssociatedTokenIdempotentInstruction({
        payer: sender,
        ata: address(destination),
        owner: address(req.to),
        mint,
      }),
    );
  }
  instructions.push(
    getTransferCheckedInstruction({
      source: address(source),
      mint,
      destination: address(destination),
      authority: sender,
      amount: req.amount,
      decimals: DECIMALS.USDC,
    }),
  );
  return instructions;
}

/** Unsigned wire-format transaction (v0), ready for the wallet to sign and send. */
export async function buildWithdrawTransaction(req: WithdrawRequest, latest: LatestBlockhash): Promise<Uint8Array> {
  const instructions = await withdrawInstructions(req);
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(createNoopSigner(address(req.from)), m),
    (m) =>
      setTransactionMessageLifetimeUsingBlockhash(
        { blockhash: latest.blockhash as Blockhash, lastValidBlockHeight: latest.lastValidBlockHeight },
        m,
      ),
    (m) => appendTransactionMessageInstructions(instructions, m),
  );
  return new Uint8Array(getTransactionEncoder().encode(compileTransaction(message)));
}
