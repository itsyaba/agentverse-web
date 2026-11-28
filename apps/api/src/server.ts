import { createPool } from '@agentverse/db';
import { createApp } from './app.js';
import { createSupabaseTokenVerifier } from './auth.js';
import { loadConfig } from './config.js';

const config = loadConfig();
const pool = config.DATABASE_URL ? createPool(config.DATABASE_URL) : undefined;
const verifyToken = config.SUPABASE_URL ? createSupabaseTokenVerifier(config.SUPABASE_URL) : undefined;
const app = createApp({ config, pool, verifyToken });

const server = app.listen(config.APP_PORT, () => {
  process.stdout.write(`AgentVerse API listening on :${config.APP_PORT} (${config.APP_MODE})\n`);
});

function shutdown() {
  server.close(() => {
    void pool?.end().finally(() => process.exit(0));
  });
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
