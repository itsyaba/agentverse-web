import { hostname } from 'node:os';
import { z } from 'zod';

const schema = z.object({
  APP_MODE: z.enum(['fixture', 'live']).default('fixture'),
  PAYMENT_MODE: z.enum(['fixture', 'x402', 'direct-devnet']).default('fixture'),
  DATABASE_URL: z.string().startsWith('postgres'),
  INTERNAL_SERVICE_TOKEN: z.string().min(32),
  WORKER_ID: z.string().min(1).max(80).default(`${hostname()}-${process.pid}`),
  WORKER_POLL_MS: z.coerce.number().int().min(100).max(60_000).default(1000),
  WORKER_LEASE_SECONDS: z.coerce.number().int().min(10).max(600).default(60),
  /** Comma-separated origins the worker may call as providers (SSRF guard). */
  PROVIDER_ALLOWLIST: z.string().default('http://localhost:4021,http://localhost:4022'),
  SCOUT_SERVICE_URL: z.url().optional(),
  ECHO_SERVICE_URL: z.url().optional(),
  /** ATLAS planning/analysis: fixture (deterministic, labeled) or live (OpenAI-compatible model). */
  ATLAS_MODE: z.enum(['fixture', 'live']).default('fixture'),
  LLM_API_KEY: z.string().min(1).optional(),
  LLM_BASE_URL: z.url().optional(),
  LLM_MODEL: z.string().min(1).optional(),
  SOLANA_RPC_URL: z.url().default('https://api.devnet.solana.com'),
  AGENT_BUYER_KEYPAIR_PATH: z.string().min(1).optional(),
  /** Seconds to wait for confirmation before recording a payment as unknown. */
  PAYMENT_CONFIRM_SECONDS: z.coerce.number().int().min(5).max(120).default(45),
});

export type WorkerConfig = {
  appMode: 'fixture' | 'live';
  paymentMode: 'fixture' | 'x402' | 'direct-devnet';
  databaseUrl: string;
  internalToken: string;
  workerId: string;
  pollMs: number;
  leaseSeconds: number;
  providerOrigins: Set<string>;
  /** Delay before re-checking a mission that waits for founder approval. */
  approvalPollMs: number;
  atlasMode: 'fixture' | 'live';
  /** Present only when ATLAS_MODE=live; never passed to clients or logged. */
  llm: { apiKey: string; baseUrl: string; model: string } | null;
  solanaRpcUrl: string;
  buyerKeypairPath: string | null;
  paymentConfirmMs: number;
  paymentPollMs: number;
};

export function loadWorkerConfig(env: NodeJS.ProcessEnv = process.env): WorkerConfig {
  const parsed = schema.parse(Object.fromEntries(Object.entries(env).filter(([, value]) => value !== '')));
  if (parsed.APP_MODE === 'live' && parsed.PAYMENT_MODE === 'fixture') throw new Error('Live mode cannot use fixture payments');
  if (parsed.ATLAS_MODE === 'live' && !(parsed.LLM_API_KEY && parsed.LLM_BASE_URL && parsed.LLM_MODEL)) {
    throw new Error('ATLAS_MODE=live needs LLM_API_KEY, LLM_BASE_URL and LLM_MODEL');
  }
  if (parsed.PAYMENT_MODE === 'x402') {
    // Not enabled until a facilitator's /supported response is verified for x402 v2 exact on devnet.
    throw new Error('PAYMENT_MODE=x402 is not available yet; use direct-devnet (verified transfer, not x402)');
  }
  if (parsed.PAYMENT_MODE === 'direct-devnet' && !parsed.AGENT_BUYER_KEYPAIR_PATH) {
    throw new Error('PAYMENT_MODE=direct-devnet needs AGENT_BUYER_KEYPAIR_PATH');
  }
  const origins = [
    ...parsed.PROVIDER_ALLOWLIST.split(','),
    parsed.SCOUT_SERVICE_URL, parsed.ECHO_SERVICE_URL,
  ].filter((value): value is string => Boolean(value?.trim())).map((value) => new URL(value.trim()).origin);
  return {
    appMode: parsed.APP_MODE,
    paymentMode: parsed.PAYMENT_MODE,
    databaseUrl: parsed.DATABASE_URL,
    internalToken: parsed.INTERNAL_SERVICE_TOKEN,
    workerId: parsed.WORKER_ID,
    pollMs: parsed.WORKER_POLL_MS,
    leaseSeconds: parsed.WORKER_LEASE_SECONDS,
    providerOrigins: new Set(origins),
    approvalPollMs: 3000,
    atlasMode: parsed.ATLAS_MODE,
    solanaRpcUrl: parsed.SOLANA_RPC_URL,
    buyerKeypairPath: parsed.AGENT_BUYER_KEYPAIR_PATH ?? null,
    paymentConfirmMs: parsed.PAYMENT_CONFIRM_SECONDS * 1000,
    paymentPollMs: 1500,
    llm: parsed.ATLAS_MODE === 'live' ? { apiKey: parsed.LLM_API_KEY!, baseUrl: parsed.LLM_BASE_URL!, model: parsed.LLM_MODEL! } : null,
  };
}
