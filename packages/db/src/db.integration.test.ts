import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPool, mapDbErrors, withTransaction, type Pool, type PoolClient } from './index.js';

/**
 * Runs against a real Postgres with the Supabase migrations applied
 * (`pnpm db:start && pnpm test:db`). Skipped when DATABASE_URL is unset.
 */
const databaseUrl = process.env.DATABASE_URL;
const NETWORK = 'solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1';
const MINT = '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU';
// Syntactically valid base58 placeholders for database-function tests only.
// They are never sent to a chain or shown as receipts.
const TEST_WALLET = 'TestRecipient1111111111111111111111111111111';
const TEST_PAYER = 'TestPayer11111111111111111111111111111111111';
const BASE58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
// Fresh per run: signatures are unique across intents and receipts.
const randomSignature = () => Array.from({ length: 88 }, () => BASE58[Math.floor(Math.random() * 58)]).join('');

describe.skipIf(!databaseUrl)('database (Postgres integration)', () => {
  let pool: Pool;

  beforeAll(() => {
    pool = createPool(databaseUrl!, 20);
  });
  afterAll(async () => {
    await pool.end();
  });

  async function createUser(): Promise<string> {
    const id = randomUUID();
    await pool.query(
      `insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
       values ($1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', $2, '{}'::jsonb, now(), now())`,
      [id, `test-${id}@agentverse.test`],
    );
    return id;
  }

  async function createCompany(ownerId: string): Promise<string> {
    const { rows } = await pool.query<{ id: string }>(
      `with c as (insert into public.companies (owner_id, name) values ($1, 'Test Co') returning id)
       insert into public.company_members (company_id, user_id, role) select id, $1, 'owner' from c returning company_id as id`,
      [ownerId],
    );
    return rows[0]!.id;
  }

  async function createOffer(options: { price: number; wallet: string | null; capability?: string }): Promise<string> {
    const slug = `t-${randomUUID().slice(0, 8)}`;
    const { rows } = await pool.query<{ id: string }>(
      `with a as (
         insert into public.agents (slug, name, role, capabilities, provider_url, wallet_address, active)
         values ($1, 'Test agent', 'test', '["research"]'::jsonb, 'http://localhost:4021', $2, true) returning id)
       insert into public.service_offers (agent_id, capability, price_base_units, mint, decimals, network, endpoint_path, enabled)
       select id, $3, $4, $5, 6, $6, '/v1/research', true from a returning id`,
      [slug, options.wallet, options.capability ?? 'research', options.price, MINT, NETWORK],
    );
    return rows[0]!.id;
  }

  async function createMission(options: {
    companyId: string; ownerId: string; mode?: 'fixture' | 'live';
    cap: number; autoLimit: number; maxCalls?: number;
  }): Promise<{ missionId: string; taskId: string }> {
    const { rows } = await pool.query<{ id: string }>(
      `insert into public.missions (company_id, created_by, objective, status, max_budget_base_units,
         mint, decimals, network, max_auto_payment_base_units, mode, max_paid_calls)
       values ($1, $2, 'Research coffee delivery in Addis Ababa', 'running', $3, $4, 6, $5, $6, $7, $8)
       returning id`,
      [options.companyId, options.ownerId, options.cap, MINT, NETWORK, options.autoLimit, options.mode ?? 'fixture', options.maxCalls ?? 10],
    );
    const missionId = rows[0]!.id;
    const task = await pool.query<{ id: string }>(
      `insert into public.tasks (mission_id, plan_key, capability) values ($1, 'research', 'research') returning id`,
      [missionId],
    );
    return { missionId, taskId: task.rows[0]!.id };
  }

  function reserve(client: Pick<Pool, 'query'>, input: {
    missionId: string; taskId: string; offerId: string; key?: string; protocol?: string; payer?: string | null;
  }) {
    return mapDbErrors(async () => {
      const { rows } = await client.query<{ intent_id: string; intent_status: string }>(
        'select * from public.reserve_payment($1, $2, $3, $4, $5, $6, $7)',
        [input.missionId, input.taskId, input.offerId, input.protocol ?? 'fixture', input.payer ?? null,
          input.key ?? `key-${randomUUID()}`, `req-${randomUUID()}`],
      );
      return rows[0]!;
    });
  }

  async function missionBudget(missionId: string) {
    const { rows } = await pool.query<{ reserved: string; spent: string; status: string }>(
      'select reserved_base_units::text as reserved, spent_base_units::text as spent, status from public.missions where id = $1',
      [missionId],
    );
    return rows[0]!;
  }

  /** Run a query as an authenticated Supabase user, so RLS applies. */
  async function asUser<T>(userId: string, work: (client: PoolClient) => Promise<T>): Promise<T> {
    return withTransaction(pool, async (client) => {
      await client.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: userId, role: 'authenticated' })]);
      await client.query('set local role authenticated');
      return work(client);
    });
  }

  it('creates a profile when an auth user signs up', async () => {
    const userId = await createUser();
    const { rows } = await pool.query('select display_name from public.profiles where id = $1', [userId]);
    expect(rows[0]?.display_name).toMatch(/^test-/);
  });

  it('isolates tenants: a second founder cannot read another company\'s data', async () => {
    const alice = await createUser();
    const bob = await createUser();
    const company = await createCompany(alice);
    const offerId = await createOffer({ price: 100000, wallet: null });
    const { missionId, taskId } = await createMission({ companyId: company, ownerId: alice, cap: 500000, autoLimit: 500000 });
    await reserve(pool, { missionId, taskId, offerId });

    const tables = ['companies', 'missions', 'tasks', 'mission_events', 'payment_intents'] as const;
    for (const table of tables) {
      const seenByBob = await asUser(bob, (c) => c.query(`select 1 from public.${table}`));
      const seenByAlice = await asUser(alice, (c) => c.query(`select 1 from public.${table}`));
      expect(seenByBob.rowCount, `bob reads ${table}`).toBe(0);
      expect(seenByAlice.rowCount, `alice reads ${table}`).toBeGreaterThan(0);
    }
  });

  it('denies client writes and privileged functions to authenticated users', async () => {
    const alice = await createUser();
    const company = await createCompany(alice);
    const { missionId } = await createMission({ companyId: company, ownerId: alice, cap: 1, autoLimit: 1 });

    await expect(asUser(alice, (c) => c.query(
      `insert into public.mission_events (mission_id, sequence, type, payload) values ($1, 99, 'mission.completed', '{}')`,
      [missionId],
    ))).rejects.toThrow(/permission denied/);
    await expect(asUser(alice, (c) => c.query(
      'update public.missions set spent_base_units = 0 where id = $1', [missionId],
    ))).rejects.toThrow(/permission denied/);
    await expect(asUser(alice, (c) => c.query(
      `select public.append_mission_event($1, 'mission.completed', '{}')`, [missionId],
    ))).rejects.toThrow(/permission denied/);
    await expect(asUser(alice, (c) => c.query('select 1 from public.jobs'))).rejects.toThrow(/permission denied/);
  });

  it('never reserves more than the cap under concurrent requests', async () => {
    const owner = await createUser();
    const company = await createCompany(owner);
    const offerId = await createOffer({ price: 100000, wallet: null });
    const { missionId, taskId } = await createMission({ companyId: company, ownerId: owner, cap: 250000, autoLimit: 250000 });

    const results = await Promise.allSettled(
      Array.from({ length: 6 }, () => reserve(pool, { missionId, taskId, offerId })),
    );
    const ok = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
    expect(ok).toHaveLength(2);
    expect(rejected.map((r) => (r.reason as { code: string }).code)).toEqual(Array(4).fill('BUDGET_EXCEEDED'));
    expect(await missionBudget(missionId)).toMatchObject({ reserved: '200000', spent: '0' });
  });

  it('returns the same intent for a repeated idempotency key and rejects a mismatched reuse', async () => {
    const owner = await createUser();
    const company = await createCompany(owner);
    const offerId = await createOffer({ price: 100000, wallet: null });
    const otherOffer = await createOffer({ price: 100000, wallet: null });
    const { missionId, taskId } = await createMission({ companyId: company, ownerId: owner, cap: 500000, autoLimit: 500000 });

    const first = await reserve(pool, { missionId, taskId, offerId, key: 'same-key-123' + missionId });
    const second = await reserve(pool, { missionId, taskId, offerId, key: 'same-key-123' + missionId });
    expect(second.intent_id).toBe(first.intent_id);
    expect(await missionBudget(missionId)).toMatchObject({ reserved: '100000' });
    await expect(reserve(pool, { missionId, taskId, offerId: otherOffer, key: 'same-key-123' + missionId }))
      .rejects.toMatchObject({ code: 'IDEMPOTENCY_CONFLICT' });
  });

  it('assigns gap-free, ordered event sequences under concurrency', async () => {
    const owner = await createUser();
    const company = await createCompany(owner);
    const { missionId } = await createMission({ companyId: company, ownerId: owner, cap: 1, autoLimit: 1 });
    await Promise.all(Array.from({ length: 20 }, (_, i) =>
      pool.query(`select public.append_mission_event($1, 'task.started', $2)`, [missionId, JSON.stringify({ n: i })])));
    const { rows } = await pool.query<{ sequence: string }>(
      'select e.sequence::text as sequence from public.mission_events e where e.mission_id = $1 order by e.sequence', [missionId]);
    expect(rows.map((r) => Number(r.sequence))).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
  });

  it('pauses above the auto-payment limit until the owner decides; rejection releases the reservation', async () => {
    const owner = await createUser();
    const stranger = await createUser();
    const company = await createCompany(owner);
    const offerId = await createOffer({ price: 100000, wallet: null });
    const { missionId, taskId } = await createMission({ companyId: company, ownerId: owner, cap: 500000, autoLimit: 50000 });

    const intent = await reserve(pool, { missionId, taskId, offerId });
    expect(intent.intent_status).toBe('awaiting_approval');
    expect((await missionBudget(missionId)).status).toBe('awaiting_approval');
    const { rows } = await pool.query<{ id: string }>('select id from public.approvals where intent_id = $1', [intent.intent_id]);
    const approvalId = rows[0]!.id;

    await expect(mapDbErrors(() => pool.query('select public.decide_approval($1, $2, true)', [approvalId, stranger])))
      .rejects.toMatchObject({ code: 'APPROVAL_NOT_FOUND' });
    // Settling without approval is refused.
    await expect(mapDbErrors(() => pool.query('select public.settle_simulated_payment($1)', [intent.intent_id])))
      .rejects.toMatchObject({ code: 'INTENT_NOT_AUTHORIZED' });

    const decision = await pool.query<{ d: string }>('select public.decide_approval($1, $2, false) as d', [approvalId, owner]);
    expect(decision.rows[0]!.d).toBe('rejected');
    expect(await missionBudget(missionId)).toMatchObject({ reserved: '0', spent: '0', status: 'running' });
    await expect(mapDbErrors(() => pool.query('select public.decide_approval($1, $2, true)', [approvalId, owner])))
      .rejects.toMatchObject({ code: 'APPROVAL_ALREADY_DECIDED' });
  });

  it('failing an intent that awaits approval cancels the approval and resumes the mission', async () => {
    const owner = await createUser();
    const company = await createCompany(owner);
    const offerId = await createOffer({ price: 100000, wallet: null });
    const { missionId, taskId } = await createMission({ companyId: company, ownerId: owner, cap: 500000, autoLimit: 0 });
    const intent = await reserve(pool, { missionId, taskId, offerId });
    await pool.query(`select public.fail_payment($1, 'MISSION_CANCELLED')`, [intent.intent_id]);
    const { rows } = await pool.query<{ status: string }>('select status from public.approvals where intent_id = $1', [intent.intent_id]);
    expect(rows[0]!.status).toBe('cancelled');
    expect(await missionBudget(missionId)).toMatchObject({ reserved: '0', status: 'running' });
  });

  it('settles fixture payments as simulated, never as confirmed', async () => {
    const owner = await createUser();
    const company = await createCompany(owner);
    const offerId = await createOffer({ price: 100000, wallet: null });
    const { missionId, taskId } = await createMission({ companyId: company, ownerId: owner, cap: 500000, autoLimit: 500000 });
    const intent = await reserve(pool, { missionId, taskId, offerId });

    await expect(mapDbErrors(() => pool.query('select public.confirm_payment($1, $2, 100000, $3, 1)',
      [intent.intent_id, randomSignature(), 'confirmed']))).rejects.toMatchObject({ code: 'FIXTURE_CANNOT_CONFIRM' });
    await pool.query('select public.settle_simulated_payment($1)', [intent.intent_id]);
    expect(await missionBudget(missionId)).toMatchObject({ reserved: '0', spent: '100000' });
    const receipts = await pool.query('select 1 from public.payment_receipts where intent_id = $1', [intent.intent_id]);
    expect(receipts.rowCount).toBe(0);
  });

  it('live payments: require a recipient, keep uncertain settlements reserved, confirm only matching amounts', async () => {
    const owner = await createUser();
    const company = await createCompany(owner);
    const noWallet = await createOffer({ price: 100000, wallet: null });
    const offerId = await createOffer({ price: 100000, wallet: TEST_WALLET });
    const { missionId, taskId } = await createMission({ companyId: company, ownerId: owner, mode: 'live', cap: 500000, autoLimit: 500000 });

    await expect(reserve(pool, { missionId, taskId, offerId, protocol: 'fixture' }))
      .rejects.toMatchObject({ code: 'PROTOCOL_MODE_MISMATCH' });
    await expect(reserve(pool, { missionId, taskId, offerId: noWallet, protocol: 'direct-devnet', payer: TEST_PAYER }))
      .rejects.toMatchObject({ code: 'RECIPIENT_UNCONFIGURED' });

    const intent = await reserve(pool, { missionId, taskId, offerId, protocol: 'direct-devnet', payer: TEST_PAYER });
    const TEST_SIGNATURE = randomSignature();
    await pool.query('select public.mark_payment_submitted($1, $2)', [intent.intent_id, TEST_SIGNATURE]);
    await pool.query('select public.mark_payment_unknown($1)', [intent.intent_id]);
    await expect(mapDbErrors(() => pool.query(`select public.fail_payment($1, 'RPC_TIMEOUT')`, [intent.intent_id])))
      .rejects.toMatchObject({ code: 'SETTLEMENT_UNCERTAIN' });
    expect(await missionBudget(missionId)).toMatchObject({ reserved: '100000', spent: '0' });

    await expect(mapDbErrors(() => pool.query('select public.confirm_payment($1, $2, 99999, $3, 1)',
      [intent.intent_id, TEST_SIGNATURE, 'confirmed']))).rejects.toMatchObject({ code: 'AMOUNT_MISMATCH' });
    const receipt = await pool.query<{ id: string }>('select public.confirm_payment($1, $2, 100000, $3, 1) as id',
      [intent.intent_id, TEST_SIGNATURE, 'confirmed']);
    const again = await pool.query<{ id: string }>('select public.confirm_payment($1, $2, 100000, $3, 1) as id',
      [intent.intent_id, TEST_SIGNATURE, 'confirmed']);
    expect(again.rows[0]!.id).toBe(receipt.rows[0]!.id);
    expect(await missionBudget(missionId)).toMatchObject({ reserved: '0', spent: '100000' });
  });

  it('hands a job to exactly one concurrent worker', async () => {
    const owner = await createUser();
    const company = await createCompany(owner);
    const { missionId } = await createMission({ companyId: company, ownerId: owner, cap: 1, autoLimit: 1 });
    // Oldest available_at, so it is the first candidate for every worker.
    const { rows } = await pool.query<{ id: string }>(
      `insert into public.jobs (mission_id, kind, idempotency_key, available_at)
       values ($1, 'run_mission', $2, '2000-01-01') returning id`,
      [missionId, `run-${missionId}`]);
    const jobId = rows[0]!.id;
    const claims = await Promise.all(Array.from({ length: 5 }, (_, i) =>
      pool.query<{ id: string }>('select * from public.claim_job($1, 30)', [`worker-${i}`])));
    const claimedOurs = claims.flatMap((r) => r.rows).filter((job) => job.id === jobId);
    expect(claimedOurs).toHaveLength(1);
    // Mark it done so later runs are not affected.
    await pool.query(`update public.jobs set status = 'succeeded' where id = $1`, [jobId]);
  });
});
