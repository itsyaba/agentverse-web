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
};

export function loadWorkerConfig(env: NodeJS.ProcessEnv = process.env): WorkerConfig {
  const parsed = schema.parse(Object.fromEntries(Object.entries(env).filter(([, value]) => value !== '')));
  if (parsed.APP_MODE === 'live' && parsed.PAYMENT_MODE === 'fixture') throw new Error('Live mode cannot use fixture payments');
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
  };
}
