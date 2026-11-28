import { createPool } from '@agentverse/db';
import { createDirectDevnetVerifier } from '@agentverse/provider-kit';
import { assertDevnet, createDevnetRpc } from '@agentverse/solana';
import { z } from 'zod';
import { createEchoApp } from './app.js';

const env = z.object({
  APP_MODE: z.enum(['fixture', 'live']).default('fixture'),
  ECHO_PORT: z.coerce.number().int().min(1).max(65535).default(4022),
  DATABASE_URL: z.string().startsWith('postgres'),
  INTERNAL_SERVICE_TOKEN: z.string().min(32),
  /** Audio source: fixture (no audio) or ElevenLabs. Payment mode is APP_MODE. */
  ECHO_MODE: z.enum(['fixture', 'live']).default('fixture'),
  ELEVENLABS_API_KEY: z.string().min(1).optional(),
  ELEVENLABS_VOICE_ID: z.string().min(1).optional(),
  ELEVENLABS_MODEL_ID: z.string().min(1).optional(),
  SUPABASE_URL: z.url().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),
  /**
   * Live payments: direct devnet transfers to this wallet in this mint.
   */
  ECHO_PAY_TO: z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/).optional(),
  SOLANA_RPC_URL: z.url().default('https://api.devnet.solana.com'),
  SOLANA_TEST_MINT: z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/).optional(),
  SOLANA_TEST_MINT_DECIMALS: z.coerce.number().int().min(0).max(18).optional(),
}).parse(Object.fromEntries(Object.entries(process.env).filter(([, value]) => value !== '')));

const pool = createPool(env.DATABASE_URL, 5);
let verifyPayment;
if (env.APP_MODE === 'live') {
  if (!env.ECHO_PAY_TO || !env.SOLANA_TEST_MINT || env.SOLANA_TEST_MINT_DECIMALS === undefined) {
    throw new Error('Live payments need ECHO_PAY_TO, SOLANA_TEST_MINT and SOLANA_TEST_MINT_DECIMALS');
  }
  const rpc = createDevnetRpc(env.SOLANA_RPC_URL);
  await assertDevnet(rpc);
  verifyPayment = createDirectDevnetVerifier({
    pool, rpc, providerId: 'echo', capability: 'audio', payTo: env.ECHO_PAY_TO,
    mint: env.SOLANA_TEST_MINT, decimals: env.SOLANA_TEST_MINT_DECIMALS,
  });
}
const app = createEchoApp({
  pool, internalToken: env.INTERNAL_SERVICE_TOKEN, mode: env.APP_MODE, verifyPayment, contentMode: env.ECHO_MODE,
  voice: env.ELEVENLABS_API_KEY && env.ELEVENLABS_VOICE_ID
    ? { apiKey: env.ELEVENLABS_API_KEY, voiceId: env.ELEVENLABS_VOICE_ID, modelId: env.ELEVENLABS_MODEL_ID } : undefined,
  storage: env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY
    ? { supabaseUrl: env.SUPABASE_URL, serviceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY } : undefined,
});
const server = app.listen(env.ECHO_PORT, () => {
  process.stdout.write(`ECHO provider listening on :${env.ECHO_PORT} (payments: ${env.APP_MODE}, audio: ${env.ECHO_MODE})\n`);
});
const shutdown = () => server.close(() => void pool.end().finally(() => process.exit(0)));
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
