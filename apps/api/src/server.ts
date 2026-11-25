import express from 'express';
import { loadConfig } from './config.js';

const config = loadConfig();
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '64kb' }));

app.get('/health', (_request, response) => {
  response.json({ status: 'ok' });
});

app.get('/ready', (_request, response) => {
  response.status(503).json({
    status: 'not-ready',
    mode: config.APP_MODE,
    paymentMode: config.PAYMENT_MODE,
    network: config.SOLANA_NETWORK,
    integrations: {
      database: 'not-configured',
      research: 'not-configured',
      audio: 'not-configured',
      payment: config.PAYMENT_MODE === 'fixture' ? 'simulated-only' : 'not-verified',
    },
  });
});

app.listen(config.APP_PORT, () => {
  process.stdout.write(`AgentVerse API listening on :${config.APP_PORT} (${config.APP_MODE})\n`);
});
