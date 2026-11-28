import { z } from 'zod';

const DEVNET_USDC = '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU';

const environmentSchema = z.object({
  APP_MODE: z.enum(['fixture', 'live']).default('fixture'),
  PAYMENT_MODE: z.enum(['fixture', 'x402', 'direct-devnet']).default('fixture'),
  APP_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  WEB_ORIGIN: z.string().default('http://localhost:3000')
    .transform((value) => value.split(',').map((origin) => origin.trim()).filter(Boolean))
    .pipe(z.array(z.url()).min(1)),
  SOLANA_NETWORK: z.literal('devnet').default('devnet'),
  DATABASE_URL: z.string().startsWith('postgres').optional(),
  SUPABASE_URL: z.url().optional(),
  /** Server only: used to stream private audio artifacts from Storage. */
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),
  SOLANA_TEST_MINT: z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/).optional(),
  SOLANA_TEST_MINT_DECIMALS: z.coerce.number().int().min(0).max(18).optional(),
  RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(10).max(10000).default(300),
});

export type AppConfig = Omit<z.infer<typeof environmentSchema>, 'SOLANA_TEST_MINT' | 'SOLANA_TEST_MINT_DECIMALS'> & {
  missionAsset: { network: 'solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1'; mint: string; decimals: number };
};

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = environmentSchema.parse(
    Object.fromEntries(Object.entries(env).filter(([, value]) => value !== '')),
  );
  if (parsed.APP_MODE === 'live' && parsed.PAYMENT_MODE === 'fixture') {
    throw new Error('Live mode cannot use fixture payments');
  }
  if (parsed.APP_MODE === 'live' && (!parsed.SOLANA_TEST_MINT || parsed.SOLANA_TEST_MINT_DECIMALS === undefined)) {
    throw new Error('Live mode requires SOLANA_TEST_MINT and SOLANA_TEST_MINT_DECIMALS');
  }
  const { SOLANA_TEST_MINT, SOLANA_TEST_MINT_DECIMALS, ...rest } = parsed;
  return {
    ...rest,
    missionAsset: {
      network: 'solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1',
      mint: SOLANA_TEST_MINT ?? DEVNET_USDC,
      decimals: SOLANA_TEST_MINT_DECIMALS ?? 6,
    },
  };
}
