import { createPool } from '@agentverse/db';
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
}).parse(Object.fromEntries(Object.entries(process.env).filter(([, value]) => value !== '')));

const pool = createPool(env.DATABASE_URL, 5);
const app = createScoutApp({
  pool, internalToken: env.INTERNAL_SERVICE_TOKEN, mode: env.APP_MODE, contentMode: env.SCOUT_MODE,
  firecrawl: env.FIRECRAWL_API_KEY ? { apiKey: env.FIRECRAWL_API_KEY } : undefined,
});
const server = app.listen(env.SCOUT_PORT, () => {
  process.stdout.write(`SCOUT provider listening on :${env.SCOUT_PORT} (payments: ${env.APP_MODE}, research: ${env.SCOUT_MODE})\n`);
});
const shutdown = () => server.close(() => void pool.end().finally(() => process.exit(0)));
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
