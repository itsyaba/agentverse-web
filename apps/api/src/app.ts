import cors from 'cors';
import express, { type Express } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { Pool } from '@agentverse/db';
import type { AppConfig } from './config.js';
import { requireUser, type VerifyToken } from './auth.js';
import { ApiError, errorHandler, requestId } from './http.js';
import { idempotency } from './idempotency.js';
import { agentsRouter } from './routes/agents.js';
import { approvalsRouter } from './routes/approvals.js';
import { companiesRouter } from './routes/companies.js';
import { missionsRouter } from './routes/missions.js';

export type AppDependencies = {
  config: AppConfig;
  /** Absent when DATABASE_URL / SUPABASE_URL are not configured; /v1 then returns 503. */
  pool?: Pool;
  verifyToken?: VerifyToken;
};

export function createApp({ config, pool, verifyToken }: AppDependencies): Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 'loopback');
  app.use(requestId);
  app.use(cors({
    origin: config.WEB_ORIGIN,
    allowedHeaders: ['Authorization', 'Content-Type', 'Idempotency-Key', 'X-Request-Id'],
    exposedHeaders: ['X-Request-Id', 'Idempotent-Replayed'],
    methods: ['GET', 'POST'],
    maxAge: 600,
  }));
  app.use(express.json({ limit: '64kb' }));

  app.get('/health', (_request, response) => {
    response.json({ status: 'ok' });
  });

  app.get('/ready', async (_request, response) => {
    let database: 'ok' | 'unreachable' | 'not-configured' = 'not-configured';
    if (pool) {
      database = await pool.query('select 1').then(() => 'ok' as const, () => 'unreachable' as const);
    }
    const auth = verifyToken ? 'configured' : 'not-configured';
    const ready = database === 'ok' && auth === 'configured';
    response.status(ready ? 200 : 503).json({
      status: ready ? 'ready' : 'not-ready',
      mode: config.APP_MODE,
      paymentMode: config.PAYMENT_MODE,
      network: config.SOLANA_NETWORK,
      integrations: {
        database,
        auth,
        // Content and payment modes are owned by the worker and providers; their /health and the
        // per-artifact `mode` are authoritative. This reports what the API was configured for.
        payment: config.PAYMENT_MODE === 'fixture' ? 'simulated-only'
          : config.PAYMENT_MODE === 'direct-devnet' ? 'direct-devnet-transfer (not x402)' : 'not-verified',
      },
    });
  });

  const v1 = express.Router();
  v1.use(rateLimit({
    windowMs: 60_000,
    limit: config.RATE_LIMIT_PER_MINUTE,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_request, _response, next) => next(new ApiError(429, 'RATE_LIMITED', 'Too many requests')),
  }));
  if (pool && verifyToken) {
    v1.use(requireUser(verifyToken));
    v1.use(idempotency(pool));
    v1.use('/companies', companiesRouter(pool));
    v1.use('/agents', agentsRouter(pool));
    v1.use('/missions', missionsRouter(pool, config));
    v1.use('/approvals', approvalsRouter(pool));
  } else {
    v1.use((_request, _response, next) =>
      next(new ApiError(503, 'NOT_CONFIGURED', 'Database and auth are not configured')));
  }
  app.use('/v1', v1);

  app.use((_request, _response, next) => next(new ApiError(404, 'NOT_FOUND', 'Route not found')));
  app.use(errorHandler);
  return app;
}
