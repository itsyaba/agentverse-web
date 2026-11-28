import {
  address, appendTransactionMessageInstructions, createTransactionMessage, getBase64EncodedWireTransaction,
  getSignatureFromTransaction, pipe, setTransactionMessageFeePayerSigner, setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners, signature as toSignature, type KeyPairSigner,
} from '@solana/kit';
import { getAddMemoInstruction } from '@solana-program/memo';
import { getTransferCheckedInstruction } from '@solana-program/token';
import { associatedTokenAddress, type DevnetRpc } from './devnet.js';

export const purchaseMemo = (purchaseKey: string) => `agentverse:${purchaseKey}`;

export type SignedTransfer = { signature: string; wireTransaction: string; lastValidBlockHeight: bigint };

/**
 * Builds and signs exactly two instructions from stored intent data: a memo binding
 * the purchase key, and a TransferChecked of the exact amount to the recipient's
 * associated token account. Nothing in the transaction comes from a model or provider.
 */
export async function signTokenTransfer(input: {
  rpc: DevnetRpc; payer: KeyPairSigner; mint: string; decimals: number; recipientOwner: string; amount: bigint; purchaseKey: string;
}): Promise<SignedTransfer> {
  if (input.amount <= 0n) throw new Error('Amount must be positive');
  if (input.recipientOwner === input.payer.address) throw new Error('Payer cannot pay itself');
  const [source, destination] = await Promise.all([
    associatedTokenAddress(input.payer.address, input.mint),
    associatedTokenAddress(input.recipientOwner, input.mint),
  ]);
  const { value: blockhash } = await input.rpc.getLatestBlockhash({ commitment: 'confirmed' }).send();
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (tx) => setTransactionMessageFeePayerSigner(input.payer, tx),
    (tx) => setTransactionMessageLifetimeUsingBlockhash(blockhash, tx),
    (tx) => appendTransactionMessageInstructions([
      getAddMemoInstruction({ memo: purchaseMemo(input.purchaseKey) }),
      getTransferCheckedInstruction({
        source, mint: address(input.mint), destination, authority: input.payer, amount: input.amount, decimals: input.decimals,
      }),
    ], tx),
  );
  const signed = await signTransactionMessageWithSigners(message);
  return {
    signature: getSignatureFromTransaction(signed),
    wireTransaction: getBase64EncodedWireTransaction(signed),
    lastValidBlockHeight: blockhash.lastValidBlockHeight,
  };
}

/** Broadcast an already-signed transaction. The signature must be persisted before calling this. */
export async function broadcast(rpc: DevnetRpc, transfer: SignedTransfer): Promise<void> {
  await rpc.sendTransaction(transfer.wireTransaction as Parameters<DevnetRpc['sendTransaction']>[0], {
    encoding: 'base64', preflightCommitment: 'confirmed',
  }).send();
}

export type SignatureState =
  | { state: 'confirmed'; slot: bigint; confirmation: 'confirmed' | 'finalized' }
  | { state: 'failed'; reason: string }
  | { state: 'pending' }
  /** Not seen and its blockhash has expired: it can never land. */
  | { state: 'expired' };

export async function signatureState(rpc: DevnetRpc, signature: string, lastValidBlockHeight: bigint | null): Promise<SignatureState> {
  const { value } = await rpc.getSignatureStatuses([toSignature(signature)], { searchTransactionHistory: true }).send();
  const status = value[0];
  if (status) {
    if (status.err) return { state: 'failed', reason: JSON.stringify(status.err).slice(0, 200) };
    if (status.confirmationStatus === 'confirmed' || status.confirmationStatus === 'finalized') {
      return { state: 'confirmed', slot: status.slot, confirmation: status.confirmationStatus };
    }
    return { state: 'pending' };
  }
  if (lastValidBlockHeight === null) return { state: 'pending' };
  const height = await rpc.getBlockHeight({ commitment: 'finalized' }).send();
  return height > lastValidBlockHeight ? { state: 'expired' } : { state: 'pending' };
}
