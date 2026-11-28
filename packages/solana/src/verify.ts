import { signature as toSignature } from '@solana/kit';
import { z } from 'zod';
import { associatedTokenAddress, type DevnetRpc } from './devnet.js';
import { purchaseMemo } from './transfer.js';

const tokenBalance = z.object({
  accountIndex: z.number(),
  mint: z.string(),
  owner: z.string().optional(),
  uiTokenAmount: z.object({ amount: z.string(), decimals: z.number() }),
});

const parsedTxSchema = z.object({
  slot: z.union([z.bigint(), z.number()]),
  meta: z.object({
    err: z.unknown().nullable(),
    preTokenBalances: z.array(tokenBalance).nullish(),
    postTokenBalances: z.array(tokenBalance).nullish(),
  }),
  transaction: z.object({
    message: z.object({
      accountKeys: z.array(z.object({ pubkey: z.string(), signer: z.boolean() })),
      instructions: z.array(z.object({ program: z.string().optional(), parsed: z.unknown().optional() }).loose()),
    }).loose(),
  }).loose(),
}).loose();

export type ExpectedTransfer = {
  mint: string; decimals: number; recipientOwner: string; recipientTokenAccount: string; amount: bigint; purchaseKey: string; payer?: string;
};

export type TransferVerification =
  | { ok: true; slot: bigint }
  | { ok: false; code: 'TX_NOT_FOUND' | 'TX_FAILED' | 'MEMO_MISMATCH' | 'TRANSFER_MISMATCH' | 'PAYER_MISMATCH' | 'TX_UNPARSEABLE' };

/**
 * Pure check of a `getTransaction(..., { encoding: 'jsonParsed' })` result against
 * the stored purchase. Every field must match; partial matches are rejected.
 */
export function verifyParsedTransfer(raw: unknown, expected: ExpectedTransfer): TransferVerification {
  if (raw === null || raw === undefined) return { ok: false, code: 'TX_NOT_FOUND' };
  const parsed = parsedTxSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, code: 'TX_UNPARSEABLE' };
  const tx = parsed.data;
  if (tx.meta.err !== null && tx.meta.err !== undefined) return { ok: false, code: 'TX_FAILED' };

  const memos = tx.transaction.message.instructions.filter((ix) => ix.program === 'spl-memo');
  if (memos.length !== 1 || memos[0]!.parsed !== purchaseMemo(expected.purchaseKey)) return { ok: false, code: 'MEMO_MISMATCH' };

  const transfers = tx.transaction.message.instructions
    .filter((ix) => ix.program === 'spl-token')
    .map((ix) => ix.parsed as { type?: string; info?: Record<string, unknown> } | undefined)
    .filter((ix) => ix?.type === 'transferChecked');
  if (transfers.length !== 1) return { ok: false, code: 'TRANSFER_MISMATCH' };
  const info = transfers[0]!.info as { mint?: string; destination?: string; authority?: string; tokenAmount?: { amount?: string; decimals?: number } };
  if (info.mint !== expected.mint || info.destination !== expected.recipientTokenAccount ||
      info.tokenAmount?.amount !== expected.amount.toString() || info.tokenAmount?.decimals !== expected.decimals) {
    return { ok: false, code: 'TRANSFER_MISMATCH' };
  }
  if (expected.payer && info.authority !== expected.payer) return { ok: false, code: 'PAYER_MISMATCH' };

  // Independent check from balances: the recipient's token account gained exactly the amount.
  const keyIndex = tx.transaction.message.accountKeys.findIndex((key) => key.pubkey === expected.recipientTokenAccount);
  const balanceOf = (list: z.infer<typeof tokenBalance>[] | null | undefined) =>
    BigInt(list?.find((entry) => entry.accountIndex === keyIndex && entry.mint === expected.mint)?.uiTokenAmount.amount ?? '0');
  if (keyIndex < 0 || balanceOf(tx.meta.postTokenBalances) - balanceOf(tx.meta.preTokenBalances) !== expected.amount) {
    return { ok: false, code: 'TRANSFER_MISMATCH' };
  }
  return { ok: true, slot: BigInt(tx.slot) };
}

/** Fetch a confirmed transaction and verify it against the stored purchase. */
export async function verifyTransferOnChain(rpc: DevnetRpc, signature: string, expected: Omit<ExpectedTransfer, 'recipientTokenAccount'>): Promise<TransferVerification> {
  const recipientTokenAccount = await associatedTokenAddress(expected.recipientOwner, expected.mint);
  const tx = await rpc.getTransaction(toSignature(signature), {
    commitment: 'confirmed', encoding: 'jsonParsed', maxSupportedTransactionVersion: 0,
  }).send();
  return verifyParsedTransfer(tx, { ...expected, recipientTokenAccount });
}
