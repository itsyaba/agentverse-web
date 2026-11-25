import { z } from 'zod';

const environmentSchema = z.object({
  APP_MODE: z.enum(['fixture', 'live']).default('fixture'),
  PAYMENT_MODE: z.enum(['fixture', 'x402', 'direct-devnet']).default('fixture'),
  APP_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  WEB_ORIGIN: z.url().default('http://localhost:3000'),
  SOLANA_NETWORK: z.literal('devnet').default('devnet'),
});

export type AppConfig = z.infer<typeof environmentSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const config = environmentSchema.parse(env);
  if (config.APP_MODE === 'live' && config.PAYMENT_MODE === 'fixture') {
    throw new Error('Live mode cannot use fixture payments');
  }
  return config;
}
