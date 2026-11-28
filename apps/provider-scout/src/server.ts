import { createPool } from '@agentverse/db';
import { createDirectDevnetVerifier } from '@agentverse/provider-kit';
import { assertDevnet, createDevnetRpc } from '@agentverse/solana';
import { z } from 'zod';
import { createScoutApp } from './app.js';

const env = z.object({
  APP_MODE: z.enum(['fixture', 'live']).default('fixture'),
  SCOUT_PORT: z.coerce.number().int().min(1).max(65535).default(4021),
  DATABASE_URL: z.string().startsWith('postgres'),
  INTERNAL_SERVICE_TOKEN: z.string().min(32),
  /** Research source: fixture placeholders or Firecrawl. Payment mode is APP_MODE. */
  SCOUT_MODE: z.enum(['fixture', 'live']).default('fixture'),
  FIRECRAWL_API_KEY: z.string().min(1).optional(),
  /**
   * Live payments: direct devnet transfers to this wallet in this mint.
   */
  SCOUT_PAY_TO: z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/).optional(),
  SOLANA_RPC_URL: z.url().default('https://api.devnet.solana.com'),
  SOLANA_TEST_MINT: z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/).optional(),
  SOLANA_TEST_MINT_DECIMALS: z.coerce.number().int().min(0).max(18).optional(),
}).parse(Object.fromEntries(Object.entries(process.env).filter(([, value]) => value !== '')));

const pool = createPool(env.DATABASE_URL, 5);
let verifyPayment;
if (env.APP_MODE === 'live') {
  if (!env.SCOUT_PAY_TO || !env.SOLANA_TEST_MINT || env.SOLANA_TEST_MINT_DECIMALS === undefined) {
    throw new Error('Live payments need SCOUT_PAY_TO, SOLANA_TEST_MINT and SOLANA_TEST_MINT_DECIMALS');
  }
  const rpc = createDevnetRpc(env.SOLANA_RPC_URL);
  await assertDevnet(rpc);
  verifyPayment = createDirectDevnetVerifier({
    pool, rpc, providerId: 'scout', capability: 'research', payTo: env.SCOUT_PAY_TO,
    mint: env.SOLANA_TEST_MINT, decimals: env.SOLANA_TEST_MINT_DECIMALS,
  });
}
const app = createScoutApp({
  pool, internalToken: env.INTERNAL_SERVICE_TOKEN, mode: env.APP_MODE, verifyPayment, contentMode: env.SCOUT_MODE,
  firecrawl: env.FIRECRAWL_API_KEY ? { apiKey: env.FIRECRAWL_API_KEY } : undefined,
});
const server = app.listen(env.SCOUT_PORT, () => {
  process.stdout.write(`SCOUT provider listening on :${env.SCOUT_PORT} (payments: ${env.APP_MODE}, research: ${env.SCOUT_MODE})\n`);
});
const shutdown = () => server.close(() => void pool.end().finally(() => process.exit(0)));
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
