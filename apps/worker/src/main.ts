import { createPool } from '@agentverse/db';
import { loadWorkerConfig } from './config.js';
import { createDirectDevnetAdapter } from './payments.js';
import { runForever } from './worker.js';

const config = loadWorkerConfig();
const pool = createPool(config.databaseUrl, 5);
const controller = new AbortController();
const stop = () => controller.abort();
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
// Only the direct devnet adapter can sign; it is created once and never exposed.
const payments = config.paymentMode === 'direct-devnet'
  ? await createDirectDevnetAdapter({ rpcUrl: config.solanaRpcUrl, keypairPath: config.buyerKeypairPath! })
  : undefined;
await runForever({ pool, config, payments }, controller.signal, config);
await pool.end();
