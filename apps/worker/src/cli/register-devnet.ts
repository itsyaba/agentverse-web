/**
 * Registry update for live devnet payments (pnpm devnet:register). Sets SCOUT and
 * ECHO recipient wallets from SCOUT_PAY_TO / ECHO_PAY_TO and adds offers priced in
 * SOLANA_TEST_MINT. Writes only public metadata; no keys are read.
 */
import { createPool } from '@agentverse/db';
import { z } from 'zod';

const base58 = z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/);
const env = z.object({
  DATABASE_URL: z.string().startsWith('postgres'),
  SCOUT_PAY_TO: base58,
  ECHO_PAY_TO: base58,
  SOLANA_TEST_MINT: base58,
  SOLANA_TEST_MINT_DECIMALS: z.coerce.number().int().min(0).max(18),
}).parse(process.env);

const pool = createPool(env.DATABASE_URL, 1);
for (const [slug, wallet, capability, path] of [
  ['scout', env.SCOUT_PAY_TO, 'research', '/v1/research'],
  ['echo', env.ECHO_PAY_TO, 'audio', '/v1/audio'],
] as const) {
  const agent = await pool.query<{ id: string }>('update public.agents set wallet_address = $2 where slug = $1 returning id', [slug, wallet]);
  if (!agent.rows[0]) throw new Error(`Agent ${slug} not found; run pnpm db:reset first`);
  await pool.query(
    `insert into public.service_offers (agent_id, capability, price_base_units, mint, decimals, network, endpoint_path, enabled)
     select $1, $2, 100000, $3, $4, 'solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1', $5, true
     where not exists (select 1 from public.service_offers where agent_id = $1 and capability = $2 and mint = $3)`,
    [agent.rows[0].id, capability, env.SOLANA_TEST_MINT, env.SOLANA_TEST_MINT_DECIMALS, path]);
  console.log(`${slug}: wallet ${wallet}, offer 100000 base units of ${env.SOLANA_TEST_MINT}`);
}
await pool.end();
