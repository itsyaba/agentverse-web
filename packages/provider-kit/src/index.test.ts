import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { Pool } from '@agentverse/db';
import { createProviderApp } from './index.js';

/** Gate checks that run before any purchase is recorded. Durable purchase flow is covered by the worker integration test. */
const TOKEN = 'unit-test-internal-token-0123456789abcdef';
const queries: string[] = [];
const pool = {
  query: async (sql: string) => {
    queries.push(sql);
    return { rowCount: 0, rows: [] };
  },
} as unknown as Pool;

describe('provider gate', () => {
  let base: string;
  let close: () => void;

  beforeAll(async () => {
    const app = createProviderApp({
      providerId: 'unit', capability: 'research', path: '/v1/test', mode: 'fixture', pool, internalToken: TOKEN,
      requestSchema: z.object({ brief: z.string().min(1) }), resultSchema: z.object({ ok: z.boolean() }),
      fulfill: async () => ({ ok: true }),
    });
    const server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    close = () => server.close();
  });
  afterAll(() => close());

  const call = (headers: Record<string, string>, body: unknown = { brief: 'x' }) =>
    fetch(`${base}/v1/test`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const auth = { authorization: `Bearer ${TOKEN}` };
  const key = { 'idempotency-key': 'intent-12345678' };

  it('refuses short tokens at construction', () => {
    expect(() => createProviderApp({
      providerId: 'unit', capability: 'research', path: '/v1/test', mode: 'fixture', pool, internalToken: 'short',
      requestSchema: z.object({}), resultSchema: z.object({}), fulfill: async () => ({}),
    })).toThrow(/32 characters/);
  });

  it('reports identity and mode on /health', async () => {
    const response = await fetch(`${base}/health`);
    expect(await response.json()).toEqual({ status: 'ok', providerId: 'unit', capability: 'research', mode: 'fixture', contentMode: 'fixture' });
  });

  it('rejects missing or wrong service tokens', async () => {
    expect((await call({ ...key })).status).toBe(401);
    expect((await call({ ...key, authorization: `Bearer ${TOKEN}x` })).status).toBe(401);
  });

  it('requires a purchase key and a valid body', async () => {
    expect((await call({ ...auth })).status).toBe(400);
    const bad = await call({ ...auth, ...key }, { brief: '' });
    expect(bad.status).toBe(400);
    expect(((await bad.json()) as { code: string }).code).toBe('VALIDATION_FAILED');
  });

  it('answers 402 until a matching simulated payment exists, and never fulfills unpaid', async () => {
    const unpaid = await call({ ...auth, ...key });
    expect(unpaid.status).toBe(402);
    expect(((await unpaid.json()) as { code: string }).code).toBe('PAYMENT_REQUIRED');
    const mismatched = await call({ ...auth, ...key, 'x-fixture-payment': 'intent-other000' });
    expect(mismatched.status).toBe(402);
    const unverified = await call({ ...auth, ...key, 'x-fixture-payment': key['idempotency-key'] });
    expect(unverified.status).toBe(402);
    expect(((await unverified.json()) as { code: string }).code).toBe('PAYMENT_NOT_VERIFIED');
    expect(queries.some((sql) => sql.includes('provider_purchases'))).toBe(false);
  });
});
