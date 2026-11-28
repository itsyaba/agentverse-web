import type { Pool } from '@agentverse/db';
import { verifyTransferOnChain, type DevnetRpc } from '@agentverse/solana';
import type { PaymentCheck } from './index.js';

/**
 * Provider-side check of a direct devnet transfer. The expected recipient is the
 * provider's own configured wallet and the amount is its own registry price; the
 * buyer cannot change either. The memo must bind the transfer to this purchase key.
 */
export function createDirectDevnetVerifier(options: {
  pool: Pool; rpc: DevnetRpc; providerId: string; capability: string; payTo: string; mint: string; decimals: number;
  verify?: typeof verifyTransferOnChain;
}): (input: { purchaseKey: string; signature: string }) => Promise<PaymentCheck> {
  const verify = options.verify ?? verifyTransferOnChain;
  return async ({ purchaseKey, signature }) => {
    const { rows } = await options.pool.query<{ price: string }>(
      `select o.price_base_units::text as price from public.service_offers o join public.agents a on a.id = o.agent_id
       where a.slug = $1 and o.capability = $2 and o.mint = $3 and o.decimals = $4 and o.enabled
       order by o.version desc limit 1`,
      [options.providerId, options.capability, options.mint, options.decimals]);
    if (!rows[0]) return { ok: false, code: 'NO_MATCHING_OFFER' };
    try {
      const result = await verify(options.rpc, signature, {
        mint: options.mint, decimals: options.decimals, recipientOwner: options.payTo, amount: BigInt(rows[0].price), purchaseKey,
      });
      return result.ok ? { ok: true, reference: `direct-devnet:${signature}` } : { ok: false, code: result.code };
    } catch {
      return { ok: false, code: 'RPC_UNAVAILABLE' };
    }
  };
}
