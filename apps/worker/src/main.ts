import { createPool } from '@agentverse/db';
import { loadWorkerConfig } from './config.js';
import { runForever } from './worker.js';

const config = loadWorkerConfig();
const pool = createPool(config.databaseUrl, 5);
const controller = new AbortController();
const stop = () => controller.abort();
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
await runForever({ pool, config }, controller.signal, config);
await pool.end();
