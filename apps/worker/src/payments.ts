import {
  assertDevnet, broadcast, createDevnetRpc, loadKeypairSigner, signatureState, signTokenTransfer, verifyTransferOnChain,
  type SignatureState, type SignedTransfer, type TransferVerification,
} from '@agentverse/solana';

export type TransferTerms = { intentId: string; mint: string; decimals: number; recipient: string; amount: bigint };

/**
 * The only component that can sign. It receives stored intent terms after DB policy
 * checks; the model, providers and clients never reach it.
 */
export interface PaymentAdapter {
  readonly protocol: 'direct-devnet';
  readonly payer: string;
  sign(terms: TransferTerms): Promise<SignedTransfer>;
  broadcast(transfer: SignedTransfer): Promise<void>;
  status(signature: string, lastValidBlockHeight: bigint | null): Promise<SignatureState>;
  verify(signature: string, terms: TransferTerms): Promise<TransferVerification>;
}

export async function createDirectDevnetAdapter(input: { rpcUrl: string; keypairPath: string }): Promise<PaymentAdapter> {
  const rpc = createDevnetRpc(input.rpcUrl);
  await assertDevnet(rpc);
  const signer = await loadKeypairSigner(input.keypairPath);
  return {
    protocol: 'direct-devnet',
    payer: signer.address,
    sign: (terms) => signTokenTransfer({
      rpc, payer: signer, mint: terms.mint, decimals: terms.decimals, recipientOwner: terms.recipient, amount: terms.amount, purchaseKey: terms.intentId,
    }),
    broadcast: (transfer) => broadcast(rpc, transfer),
    status: (signature, lastValidBlockHeight) => signatureState(rpc, signature, lastValidBlockHeight),
    verify: (signature, terms) => verifyTransferOnChain(rpc, signature, {
      mint: terms.mint, decimals: terms.decimals, recipientOwner: terms.recipient, amount: terms.amount, purchaseKey: terms.intentId, payer: signer.address,
    }),
  };
}
