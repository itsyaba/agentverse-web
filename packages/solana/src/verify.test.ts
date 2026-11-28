import { describe, expect, it } from 'vitest';
import { verifyParsedTransfer, type ExpectedTransfer } from './verify.js';

const expected: ExpectedTransfer = {
  mint: 'Mint1111111111111111111111111111111111111111',
  decimals: 6,
  recipientOwner: 'Owner111111111111111111111111111111111111111',
  recipientTokenAccount: 'RecipAta11111111111111111111111111111111111',
  amount: 100000n,
  purchaseKey: '8d3c2a8e-1111-4c4c-8888-222222222222',
  payer: 'Payer111111111111111111111111111111111111111',
};

/** Shape of getTransaction(..., { encoding: 'jsonParsed' }) for memo + transferChecked. */
function tx(overrides: { err?: unknown; memo?: string; amount?: string; mint?: string; destination?: string; authority?: string; post?: string } = {}) {
  return {
    slot: 123n,
    meta: {
      err: overrides.err ?? null,
      preTokenBalances: [{ accountIndex: 2, mint: expected.mint, owner: expected.recipientOwner, uiTokenAmount: { amount: '5', decimals: 6 } }],
      postTokenBalances: [{ accountIndex: 2, mint: expected.mint, owner: expected.recipientOwner, uiTokenAmount: { amount: overrides.post ?? '100005', decimals: 6 } }],
    },
    transaction: {
      message: {
        accountKeys: [
          { pubkey: expected.payer, signer: true },
          { pubkey: 'PayerAta11111111111111111111111111111111111', signer: false },
          { pubkey: expected.recipientTokenAccount, signer: false },
        ],
        instructions: [
          { program: 'spl-memo', programId: 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr', parsed: overrides.memo ?? `agentverse:${expected.purchaseKey}` },
          {
            program: 'spl-token', programId: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
            parsed: { type: 'transferChecked', info: {
              source: 'PayerAta11111111111111111111111111111111111', mint: overrides.mint ?? expected.mint,
              destination: overrides.destination ?? expected.recipientTokenAccount, authority: overrides.authority ?? expected.payer,
              tokenAmount: { amount: overrides.amount ?? '100000', decimals: 6 },
            } },
          },
        ],
      },
    },
  };
}

describe('verifyParsedTransfer', () => {
  it('accepts a confirmed transfer whose memo, mint, recipient, amount, payer and balance delta all match', () => {
    expect(verifyParsedTransfer(tx(), expected)).toEqual({ ok: true, slot: 123n });
  });

  it.each([
    ['missing transaction', null, 'TX_NOT_FOUND'],
    ['failed transaction', tx({ err: { InstructionError: [1, 'Custom'] } }), 'TX_FAILED'],
    ['memo for another purchase', tx({ memo: 'agentverse:someone-else' }), 'MEMO_MISMATCH'],
    ['wrong amount', tx({ amount: '99999', post: '100004' }), 'TRANSFER_MISMATCH'],
    ['wrong mint', tx({ mint: 'Other11111111111111111111111111111111111111' }), 'TRANSFER_MISMATCH'],
    ['wrong recipient', tx({ destination: 'Elsewhere1111111111111111111111111111111111' }), 'TRANSFER_MISMATCH'],
    ['balance did not move by the amount', tx({ post: '5' }), 'TRANSFER_MISMATCH'],
    ['different payer', tx({ authority: 'Mallory111111111111111111111111111111111111' }), 'PAYER_MISMATCH'],
    ['garbage', { slot: 'x' }, 'TX_UNPARSEABLE'],
  ])('rejects %s', (_label, raw, code) => {
    expect(verifyParsedTransfer(raw, expected)).toEqual({ ok: false, code });
  });
});
