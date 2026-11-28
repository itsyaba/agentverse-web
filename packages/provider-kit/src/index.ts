import { createHash, timingSafeEqual } from 'node:crypto';
import express, { type Express, type Request } from 'express';
import type { Pool } from '@agentverse/db';
import { z } from 'zod';

export type ProviderOptions<Req extends z.ZodType, Res extends z.ZodType> = {
  /** Agent slug in the registry, e.g. "scout". */
  providerId: string;
  capability: string;
  path: `/v1/${string}`;
  /** Payment verification mode. 'fixture' accepts only simulated intents recorded in the database. */
  mode: 'fixture' | 'live';
  /** Where results come from: labeled placeholders or the real upstream API. Independent of payment mode. */
  contentMode?: 'fixture' | 'live';
  pool: Pool;
  internalToken: string;
  requestSchema: Req;
  resultSchema: Res;
  fulfill: (input: z.infer<Req>, context: { purchaseKey: string }) => Promise<z.infer<Res>>;
  timeoutMs?: number;
};

const purchaseKeySchema = z.string().regex(/^[A-Za-z0-9:._-]{8,200}$/);
/** A purchase stuck in "paid" longer than this is treated as crashed and re-run. */
const STALE_MS = 120_000;

function sameSecret(a: string, b: string): boolean {
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(a), digest(b));
}

function bearer(request: Request): string | undefined {
  const header = request.header('authorization');
  return header?.startsWith('Bearer ') ? header.slice(7) : undefined;
}

/**
 * Express app for one paid capability. It authenticates the caller, requires a
 * verified payment for the purchase key, and records every purchase durably so a
 * repeated request returns the stored result instead of doing (or charging) twice.
 */
export function createProviderApp<Req extends z.ZodType, Res extends z.ZodType>(options: ProviderOptions<Req, Res>): Express {
  if (options.internalToken.length < 32) throw new Error('INTERNAL_SERVICE_TOKEN must be at least 32 characters');
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '32kb' }));
  const fail = (status: number, code: string, message: string, extra: Record<string, unknown> = {}) =>
    ({ status, body: { code, message, providerId: options.providerId, ...extra } });

  app.get('/health', (_request, response) => {
    response.json({
      status: 'ok', providerId: options.providerId, capability: options.capability,
      mode: options.mode, contentMode: options.contentMode ?? 'fixture',
    });
  });

  app.post(options.path, async (request, response) => {
    const send = ({ status, body }: { status: number; body: unknown }) => response.status(status).json(body);
    const token = bearer(request);
    if (!token || !sameSecret(token, options.internalToken)) return send(fail(401, 'UNAUTHENTICATED', 'Invalid service token'));

    const key = purchaseKeySchema.safeParse(request.header('idempotency-key'));
    if (!key.success) return send(fail(400, 'PURCHASE_KEY_REQUIRED', 'Send the payment intent ID as Idempotency-Key'));
    const purchaseKey = key.data;
    const parsed = options.requestSchema.safeParse(request.body);
    if (!parsed.success) return send(fail(400, 'VALIDATION_FAILED', 'Invalid request body'));
    const requestHash = createHash('sha256').update(JSON.stringify(parsed.data)).digest('hex');

    // Payment verification. Fixture mode accepts only a simulated intent that the
    // AgentVerse database recorded for this provider; live x402 arrives in M6.
    const paymentReference = request.header('x-fixture-payment');
    if (options.mode !== 'fixture') return send(fail(501, 'LIVE_PAYMENT_NOT_IMPLEMENTED', 'Live payment verification is not available yet'));
    if (paymentReference !== purchaseKey) {
      return send(fail(402, 'PAYMENT_REQUIRED', 'A simulated payment for this purchase key is required', {
        accepts: [{ scheme: 'fixture', providerId: options.providerId, capability: options.capability }],
      }));
    }
    const paid = await options.pool.query(
      `select 1 from public.payment_intents i join public.agents a on a.id = i.agent_id
       where i.id::text = $1 and a.slug = $2 and i.protocol = 'fixture' and i.status = 'simulated'`,
      [purchaseKey, options.providerId],
    );
    if (paid.rowCount === 0) return send(fail(402, 'PAYMENT_NOT_VERIFIED', 'No settled simulated payment matches this purchase'));

    await options.pool.query(
      `insert into public.provider_purchases (provider_id, purchase_key, request_hash, status, payment_reference)
       values ($1, $2, $3, 'paid', $4) on conflict do nothing`,
      [options.providerId, purchaseKey, requestHash, `fixture:${purchaseKey}`],
    );
    // Claim the purchase for fulfillment. Only a fresh, failed or stale purchase is (re)run.
    const claim = await options.pool.query<{ request_hash: string; status: string; result: unknown; error_code: string | null; claimed: boolean }>(
      `with current as (
         select * from public.provider_purchases where provider_id = $1 and purchase_key = $2 for update
       ), updated as (
         update public.provider_purchases p set status = 'paid', updated_at = now(), error_code = null
         from current c
         where p.provider_id = c.provider_id and p.purchase_key = c.purchase_key and c.request_hash = $3
           and (c.status = 'failed' or (c.status = 'paid' and (c.updated_at < now() - make_interval(secs => $4) or c.created_at = c.updated_at)))
         returning true as claimed
       )
       select c.request_hash, c.status, c.result, c.error_code, coalesce((select claimed from updated), false) as claimed from current c`,
      [options.providerId, purchaseKey, requestHash, STALE_MS / 1000],
    );
    const record = claim.rows[0]!;
    if (record.request_hash !== requestHash) return send(fail(409, 'PURCHASE_KEY_REUSED', 'This purchase key was used for a different request'));
    if (record.status === 'fulfilled') {
      response.setHeader('purchase-replayed', 'true');
      return send({ status: 200, body: { purchaseKey, result: record.result } });
    }
    if (!record.claimed) return send(fail(409, 'PURCHASE_IN_PROGRESS', 'This purchase is already being fulfilled'));

    try {
      const raw = await Promise.race([
        options.fulfill(parsed.data, { purchaseKey }),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('PROVIDER_TIMEOUT')), options.timeoutMs ?? 60_000)),
      ]);
      const result = options.resultSchema.parse(raw);
      await options.pool.query(
        `update public.provider_purchases set status = 'fulfilled', result = $3, updated_at = now()
         where provider_id = $1 and purchase_key = $2`,
        [options.providerId, purchaseKey, JSON.stringify(result)],
      );
      return send({ status: 200, body: { purchaseKey, result } });
    } catch (error) {
      // Typed upstream errors keep their code (e.g. RESEARCH_UNAVAILABLE); anything else is generic.
      const typed = (error as { code?: unknown }).code;
      const code = error instanceof Error && error.message === 'PROVIDER_TIMEOUT' ? 'PROVIDER_TIMEOUT'
        : typeof typed === 'string' && /^[A-Z][A-Z_]{2,39}$/.test(typed) ? typed : 'PROVIDER_FAILED';
      await options.pool.query(
        `update public.provider_purchases set status = 'failed', error_code = $3, updated_at = now()
         where provider_id = $1 and purchase_key = $2`,
        [options.providerId, purchaseKey, code],
      );
      process.stderr.write(`${JSON.stringify({ level: 'error', providerId: options.providerId, purchaseKey, code, error: error instanceof Error ? error.message : String(error) })}\n`);
      return send(fail(502, code, 'The provider could not fulfil this purchase'));
    }
  });

  return app;
}
