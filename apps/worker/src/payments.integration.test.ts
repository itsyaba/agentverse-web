import { randomBytes, randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { applyMissionEvent, initialMissionView, missionEventSchema, paymentTotals } from '@agentverse/contracts';
import { createPool, type Pool } from '@agentverse/db';
import { createEchoApp } from '@agentverse/provider-echo';
import type { PaymentCheck } from '@agentverse/provider-kit';
import { createScoutApp } from '@agentverse/provider-scout';
import type { SignatureState } from '@agentverse/solana';
import { loadWorkerConfig } from './config.js';
import type { ExecutorContext } from './executor.js';
import type { PaymentAdapter, TransferTerms } from './payments.js';
import { runOnce } from './worker.js';

/**
 * Live (direct devnet) payment lifecycle against real Postgres and provider HTTP,
 * with an in-memory chain standing in for Solana RPC. Real devnet runs are separate
 * (`pnpm check:devnet`, then a live mission) because they need a funded wallet.
 */
const databaseUrl = process.env.DATABASE_URL;
const NETWORK = 'solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1';
const MINT = '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU';
const TOKEN = `test-internal-token-${randomUUID()}`;
const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const base58 = (length: number) => Array.from(randomBytes(length), (byte) => ALPHABET[byte % 58]).join('');
const PRICES = { research: 30_000n, audio: 35_000n };

type ChainTx = { terms: TransferTerms; payer: string; state: SignatureState['state']; broadcast: boolean };

/** In-memory devnet: records what was signed and lets tests decide what the chain reports. */
class FakeChain {
  txs = new Map<string, ChainTx>();
  signs = 0;
  nextState: SignatureState['state'] = 'confirmed';
  adapter(payer: string): PaymentAdapter {
    return {
      protocol: 'direct-devnet',
      payer,
      sign: async (terms) => {
        this.signs += 1;
        const signature = base58(88);
        this.txs.set(signature, { terms, payer, state: this.nextState, broadcast: false });
        return { signature, wireTransaction: 'AA==', lastValidBlockHeight: 1000n };
      },
      broadcast: async (transfer) => {
        this.txs.get(transfer.signature)!.broadcast = true;
      },
      status: async (signature) => {
        const tx = this.txs.get(signature);
        const state = tx?.broadcast ? tx.state : 'pending';
        return state === 'confirmed' ? { state, slot: 42n, confirmation: 'confirmed' } : state === 'failed' ? { state, reason: 'x' } : { state };
      },
      verify: async (signature, terms) => {
        const tx = this.txs.get(signature);
        const ok = tx && tx.terms.intentId === terms.intentId && tx.terms.amount === terms.amount && tx.terms.recipient === terms.recipient;
        return ok ? { ok: true, slot: 42n } : { ok: false, code: 'TRANSFER_MISMATCH' };
      },
    };
  }
  /** Provider-side check against its own wallet and price, like createDirectDevnetVerifier. */
  verifier(payTo: string, price: bigint) {
    return async ({ purchaseKey, signature }: { purchaseKey: string; signature: string }): Promise<PaymentCheck> => {
      const tx = this.txs.get(signature);
      if (!tx || tx.state !== 'confirmed' || !tx.broadcast) return { ok: false, code: 'TX_NOT_FOUND' };
      if (tx.terms.intentId !== purchaseKey) return { ok: false, code: 'MEMO_MISMATCH' };
      if (tx.terms.recipient !== payTo || tx.terms.amount !== price) return { ok: false, code: 'TRANSFER_MISMATCH' };
      return { ok: true, reference: `direct-devnet:${signature}` };
    };
  }
}

describe.skipIf(!databaseUrl)('worker live payments (Postgres + provider HTTP, fake chain)', () => {
  let pool: Pool;
  let ctx: ExecutorContext;
  const chain = new FakeChain();
  const servers: Server[] = [];
  const buyer = base58(44);
  const wallets = { scout: base58(44), echo: base58(44) };
  const slugs = { scout: `scout-pay-${randomUUID().slice(0, 6)}`, echo: `echo-pay-${randomUUID().slice(0, 6)}` };
  let scoutUrl = '';

  async function listen(app: ReturnType<typeof createScoutApp>): Promise<string> {
    const server = app.listen(0, '127.0.0.1');
    servers.push(server);
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }

  beforeAll(async () => {
    pool = createPool(databaseUrl!, 10);
    scoutUrl = await listen(createScoutApp({ pool, internalToken: TOKEN, mode: 'live', providerId: slugs.scout, verifyPayment: chain.verifier(wallets.scout, PRICES.research) }));
    const echoUrl = await listen(createEchoApp({ pool, internalToken: TOKEN, mode: 'live', providerId: slugs.echo, verifyPayment: chain.verifier(wallets.echo, PRICES.audio) }));
    for (const [slug, url, capability, path, price, wallet] of [
      [slugs.scout, scoutUrl, 'research', '/v1/research', PRICES.research, wallets.scout],
      [slugs.echo, echoUrl, 'audio', '/v1/audio', PRICES.audio, wallets.echo],
    ] as const) {
      await pool.query(
        `with a as (insert into public.agents (slug, name, role, capabilities, provider_url, wallet_address, active)
           values ($1, $1, 'test provider', $2::jsonb, $3, $4, true) returning id)
         insert into public.service_offers (agent_id, capability, price_base_units, mint, decimals, network, endpoint_path, enabled)
         select id, $5, $6, $7, 6, $8, $9, true from a`,
        [slug, JSON.stringify([capability]), url, wallet, capability, price.toString(), MINT, NETWORK, path]);
    }
    const config = loadWorkerConfig({
      DATABASE_URL: databaseUrl, INTERNAL_SERVICE_TOKEN: TOKEN, WORKER_ID: 'pay-test-worker', APP_MODE: 'live',
      PAYMENT_MODE: 'direct-devnet', AGENT_BUYER_KEYPAIR_PATH: '/unused-in-tests', PROVIDER_ALLOWLIST: `${scoutUrl},${echoUrl}`,
    });
    ctx = { pool, config: { ...config, approvalPollMs: 0, paymentConfirmMs: 50, paymentPollMs: 10 }, payments: chain.adapter(buyer) };
  });

  beforeEach(() => {
    chain.nextState = 'confirmed';
  });

  afterAll(async () => {
    await Promise.all(servers.map((server) => new Promise((resolve) => server.close(resolve))));
    await pool.query('update public.agents set active = false where slug = any($1)', [[slugs.scout, slugs.echo]]);
    await pool.end();
  });

  async function startMission(cap = 5_000_000): Promise<string> {
    const ownerId = randomUUID();
    await pool.query(
      `insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
       values ($1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', $2, '{}'::jsonb, now(), now())`,
      [ownerId, `pay-${ownerId}@agentverse.test`]);
    const company = await pool.query<{ id: string }>(
      `with c as (insert into public.companies (owner_id, name) values ($1, 'Pay Test Co') returning id)
       insert into public.company_members (company_id, user_id, role) select id, $1, 'owner' from c returning company_id as id`, [ownerId]);
    const mission = await pool.query<{ id: string }>(
      `insert into public.missions (company_id, created_by, objective, status, max_budget_base_units, mint, decimals, network,
         max_auto_payment_base_units, mode, started_at, deadline_at)
       values ($1, $2, 'Research coffee delivery in Addis Ababa', 'planning', $3, $4, 6, $5, 500000, 'live', now(), now() + interval '30 minutes')
       returning id`, [company.rows[0]!.id, ownerId, cap, MINT, NETWORK]);
    const missionId = mission.rows[0]!.id;
    await pool.query(`insert into public.jobs (mission_id, kind, idempotency_key) values ($1, 'run_mission', $2)`, [missionId, `run_mission:${missionId}`]);
    await pool.query(`select public.append_mission_event($1, 'mission.started', $2)`, [missionId, JSON.stringify({ missionId })]);
    return missionId;
  }

  async function drive(missionId: string, maxSteps = 30): Promise<string> {
    for (let i = 0; i < maxSteps; i += 1) {
      const worked = await runOnce(ctx, { missionId });
      const status = (await pool.query<{ status: string }>('select status from public.missions where id = $1', [missionId])).rows[0]!.status;
      if (['completed', 'failed', 'cancelled'].includes(status) && !worked) return status;
      if (!worked) await pool.query(`update public.jobs set available_at = now() where mission_id = $1 and status = 'queued'`, [missionId]);
    }
    return 'still-running';
  }

  const intents = async (missionId: string) => (await pool.query<{ id: string; status: string; tx_signature: string | null; failure_code: string | null; payer: string; recipient: string }>(
    'select id, status, tx_signature, failure_code, payer, recipient from public.payment_intents where mission_id = $1 order by created_at', [missionId])).rows;
  const budget = async (missionId: string) => (await pool.query<{ reserved: string; spent: string }>(
    'select reserved_base_units::text as reserved, spent_base_units::text as spent from public.missions where id = $1', [missionId])).rows[0]!;

  it('pays each provider with a verified transfer, stores receipts and replays to confirmed totals', async () => {
    const signsBefore = chain.signs;
    const missionId = await startMission();
    expect(await drive(missionId)).toBe('completed');
    const rows = await intents(missionId);
    expect(rows.map((row) => [row.status, row.payer, row.recipient])).toEqual([
      ['confirmed', buyer, wallets.scout], ['confirmed', buyer, wallets.echo],
    ]);
    expect(chain.signs - signsBefore).toBe(2);
    const receipts = await pool.query<{ signature: string; explorer_url: string; actual_amount_base_units: string }>(
      'select signature, explorer_url, actual_amount_base_units::text from public.payment_receipts where mission_id = $1 order by confirmed_at', [missionId]);
    expect(receipts.rows.map((row) => row.explorer_url)).toEqual(rows.map((row) => `https://explorer.solana.com/tx/${row.tx_signature}?cluster=devnet`));
    expect(await budget(missionId)).toEqual({ reserved: '0', spent: String(PRICES.research + PRICES.audio) });
    const purchases = await pool.query<{ payment_reference: string }>(
      `select payment_reference from public.provider_purchases where purchase_key = any($1)`, [rows.map((row) => row.id)]);
    expect(purchases.rows.map((row) => row.payment_reference).sort()).toEqual(rows.map((row) => `direct-devnet:${row.tx_signature}`).sort());

    const events = (await pool.query<{ id: string; sequence: string; type: string; payload: unknown; created_at: Date }>(
      'select id, sequence::text, type, payload, created_at from public.mission_events where mission_id = $1 order by mission_events.sequence', [missionId])).rows
      .map((row) => missionEventSchema.parse({ id: row.id, missionId, sequence: row.sequence, type: row.type, payload: row.payload, occurredAt: row.created_at.toISOString(), schemaVersion: 1 }));
    const types = events.map((event) => event.type);
    expect(types.filter((type) => type === 'payment.submitted')).toHaveLength(2);
    expect(types.indexOf('payment.confirmed')).toBeLessThan(types.indexOf('artifact.created'));
    expect(paymentTotals(events.reduce(applyMissionEvent, initialMissionView))).toEqual({ confirmed: PRICES.research + PRICES.audio, simulated: 0n, pending: 0n });
  });

  it('records an RPC timeout as unknown, keeps the reservation, and reconciles later without signing again', async () => {
    chain.nextState = 'pending';
    const missionId = await startMission();
    await runOnce(ctx, { missionId });
    const [research] = await intents(missionId);
    expect(research).toMatchObject({ status: 'unknown' });
    expect(await budget(missionId)).toEqual({ reserved: String(PRICES.research), spent: '0' });
    const tasks = await pool.query(`select 1 from public.provider_purchases where purchase_key = $1`, [research!.id]);
    expect(tasks.rowCount).toBe(0); // Provider was not called with an unsettled payment.

    const signs = chain.signs;
    await runOnce(ctx, { missionId });
    expect(chain.signs).toBe(signs); // Still unknown: no new signature.
    chain.txs.get(research!.tx_signature!)!.state = 'confirmed';
    chain.nextState = 'confirmed';
    expect(await drive(missionId)).toBe('completed');
    expect(chain.signs).toBe(signs + 1); // Only ECHO's payment was signed after recovery.
    expect((await intents(missionId)).map((row) => row.status)).toEqual(['confirmed', 'confirmed']);
  });

  it('releases the reservation only when the transaction provably never landed', async () => {
    chain.nextState = 'expired';
    const missionId = await startMission();
    expect(await drive(missionId)).toBe('failed');
    const [research] = await intents(missionId);
    expect(research).toMatchObject({ status: 'failed', failure_code: 'TX_EXPIRED' });
    expect(await budget(missionId)).toEqual({ reserved: '0', spent: '0' });
    const task = await pool.query<{ error_code: string }>(`select error_code from public.tasks where mission_id = $1 and plan_key = 'research'`, [missionId]);
    expect(task.rows[0]!.error_code).toBe('TX_EXPIRED');
  });

  it('providers refuse an unpaid request, a payment for another purchase, and reuse of one payment', async () => {
    const missionId = await startMission();
    expect(await drive(missionId)).toBe('completed');
    const [research] = await intents(missionId);
    const call = (purchaseKey: string, signature?: string) => fetch(`${scoutUrl}/v1/research`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json', authorization: `Bearer ${TOKEN}`, 'idempotency-key': purchaseKey,
        ...(signature ? { 'x-payment-signature': signature } : {}),
      },
      body: JSON.stringify({ schemaVersion: 1, requestId: 'r1', brief: 'Another brief that was never paid for', maxSources: 3 }),
    });
    expect((await call(randomUUID())).status).toBe(402);
    const otherPurchase = await call(randomUUID(), research!.tx_signature!);
    expect(otherPurchase.status).toBe(402);
    expect(((await otherPurchase.json()) as { reason: string }).reason).toBe('MEMO_MISMATCH');
    // Same purchase key and signature but a different body: the purchase is bound to its request.
    expect((await call(research!.id, research!.tx_signature!)).status).toBe(409);
  });
});
