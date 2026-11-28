import {
  appendTransactionMessageInstructions, createTransactionMessage, getBase64EncodedWireTransaction, getSignatureFromTransaction,
  pipe, setTransactionMessageFeePayerSigner, setTransactionMessageLifetimeUsingBlockhash, signTransactionMessageWithSigners,
  type Instruction, type KeyPairSigner,
} from '@solana/kit';
import type { DevnetRpc } from '../devnet.js';
import { signatureState } from '../transfer.js';

/** Setup helper: sign, send and wait for confirmation. Not used for mission payments. */
export async function sendAndWait(rpc: DevnetRpc, payer: KeyPairSigner, instructions: Instruction[]): Promise<string> {
  const { value: blockhash } = await rpc.getLatestBlockhash({ commitment: 'confirmed' }).send();
  const signed = await signTransactionMessageWithSigners(pipe(
    createTransactionMessage({ version: 0 }),
    (tx) => setTransactionMessageFeePayerSigner(payer, tx),
    (tx) => setTransactionMessageLifetimeUsingBlockhash(blockhash, tx),
    (tx) => appendTransactionMessageInstructions(instructions, tx),
  ));
  const signature = getSignatureFromTransaction(signed);
  await rpc.sendTransaction(getBase64EncodedWireTransaction(signed), { encoding: 'base64', preflightCommitment: 'confirmed' }).send();
  for (let i = 0; i < 60; i += 1) {
    const state = await signatureState(rpc, signature, blockhash.lastValidBlockHeight);
    if (state.state === 'confirmed') return signature;
    if (state.state === 'failed' || state.state === 'expired') throw new Error(`Transaction ${signature} ${state.state}`);
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(`Transaction ${signature} not confirmed in time`);
}
