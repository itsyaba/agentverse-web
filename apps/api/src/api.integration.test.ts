import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPool, type Pool } from '@agentverse/db';
import { createApp } from './app.js';
import { createSupabaseTokenVerifier } from './auth.js';
import { loadConfig } from './config.js';

/**
 * End-to-end API tests against local Supabase (real Auth tokens, real Postgres).
 * Run with `pnpm test:db`; skipped when the local stack settings are absent.
 */
const env = process.env;
const configured = Boolean(env.DATABASE_URL && env.SUPABASE_URL && env.SUPABASE_ANON_KEY && env.SUPABASE_SERVICE_ROLE_KEY);

describe.skipIf(!configured)('API (local Supabase integration)', () => {
  let pool: Pool;
  let app: ReturnType<typeof createApp>;
  let alice: string;
  let bob: string;

  async function signUp(): Promise<string> {
    const admin = createClient(env.SUPABASE_URL!, env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
    const email = `api-${randomUUID()}@agentverse.test`;
    const password = `pw-${randomUUID()}`;
    const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (created.error) throw created.error;
    const client = createClient(env.SUPABASE_URL!, env.SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
    const session = await client.auth.signInWithPassword({ email, password });
    if (session.error) throw session.error;
    return session.data.session.access_token;
  }

  const key = () => `test-${randomUUID()}`;
  const post = (path: string, token: string, body: unknown, idempotencyKey = key()) =>
    request(app).post(path).set('Authorization', `Bearer ${token}`).set('Idempotency-Key', idempotencyKey).send(body as object);
  const get = (path: string, token: string) => request(app).get(path).set('Authorization', `Bearer ${token}`);

  async function createMission(token: string, overrides: Record<string, unknown> = {}) {
    const company = await post('/v1/companies', token, { name: 'Addis Coffee Co' });
    expect(company.status).toBe(201);
    const mission = await post('/v1/missions', token, {
      companyId: company.body.company.id,
      objective: 'Research coffee delivery competitors in Addis Ababa',
      maxBudget: '5',
      maxAutoPayment: '0.5',
      ...overrides,
    });
    expect(mission.status).toBe(201);
    return { companyId: company.body.company.id as string, mission: mission.body.mission };
  }

  beforeAll(async () => {
    pool = createPool(env.DATABASE_URL!);
    const config = loadConfig({ DATABASE_URL: env.DATABASE_URL, SUPABASE_URL: env.SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: env.SUPABASE_SERVICE_ROLE_KEY });
    app = createApp({ config, pool, verifyToken: createSupabaseTokenVerifier(env.SUPABASE_URL!) });
    [alice, bob] = await Promise.all([signUp(), signUp()]);
  });
  afterAll(async () => {
    await pool.end();
  });

  it('reports readiness when the database and auth are configured', async () => {
    const response = await request(app).get('/ready');
    expect(response.status).toBe(200);
    expect(response.body.integrations).toMatchObject({ database: 'ok', auth: 'configured', payment: 'simulated-only' });
  });

  it('rejects missing and forged tokens with the error envelope', async () => {
    const missing = await request(app).get('/v1/companies');
    expect(missing.status).toBe(401);
    expect(missing.body).toMatchObject({ code: 'UNAUTHENTICATED', requestId: expect.any(String) });
    const forged = await request(app).get('/v1/companies').set('Authorization', 'Bearer not.a.jwt');
    expect(forged.status).toBe(401);
  });

  it('requires an Idempotency-Key on POST and replays the stored response for a repeat', async () => {
    const noKey = await request(app).post('/v1/companies').set('Authorization', `Bearer ${alice}`).send({ name: 'X' });
    expect(noKey.status).toBe(400);
    expect(noKey.body.code).toBe('IDEMPOTENCY_KEY_REQUIRED');

    const idempotencyKey = key();
    const first = await post('/v1/companies', alice, { name: 'Once Co' }, idempotencyKey);
    const second = await post('/v1/companies', alice, { name: 'Once Co' }, idempotencyKey);
    expect(second.status).toBe(201);
    expect(second.headers['idempotent-replayed']).toBe('true');
    expect(second.body.company.id).toBe(first.body.company.id);
    const changed = await post('/v1/companies', alice, { name: 'Different Co' }, idempotencyKey);
    expect(changed.status).toBe(409);
    expect(changed.body.code).toBe('IDEMPOTENCY_KEY_REUSED');
  });

  it('creates a draft mission with exact base-unit budget and validates amounts', async () => {
    const { companyId, mission } = await createMission(alice);
    expect(mission).toMatchObject({
      status: 'draft', mode: 'fixture',
      budget: { capBaseUnits: '5000000', autoPaymentLimitBaseUnits: '500000', reservedBaseUnits: '0', remainingBaseUnits: '5000000' },
    });
    const tooPrecise = await post('/v1/missions', alice, {
      companyId, objective: 'Valid objective text here', maxBudget: '0.0000001', maxAutoPayment: '0',
    });
    expect(tooPrecise.status).toBe(400);
    const limitAboveCap = await post('/v1/missions', alice, {
      companyId, objective: 'Valid objective text here', maxBudget: '1', maxAutoPayment: '2',
    });
    expect(limitAboveCap.status).toBe(400);
  });

  it('starts a mission once: queues one job and records an ordered event', async () => {
    const { mission } = await createMission(alice);
    const started = await post(`/v1/missions/${mission.id}/start`, alice, {});
    expect(started.status).toBe(202);
    expect(started.body.mission.status).toBe('planning');
    expect(started.body.mission.deadlineAt).toEqual(expect.any(String));

    const again = await post(`/v1/missions/${mission.id}/start`, alice, {});
    expect(again.status).toBe(409);
    expect(again.body.code).toBe('MISSION_NOT_DRAFT');

    const jobs = await pool.query('select kind, status from public.jobs where mission_id = $1', [mission.id]);
    expect(jobs.rows).toEqual([{ kind: 'run_mission', status: 'queued' }]);

    const events = await get(`/v1/missions/${mission.id}/events?after=0`, alice);
    expect(events.status).toBe(200);
    expect(events.body.events).toHaveLength(1);
    expect(events.body.events[0]).toMatchObject({ sequence: '1', type: 'mission.started', schemaVersion: 1 });
    const none = await get(`/v1/missions/${mission.id}/events?after=1`, alice);
    expect(none.body.events).toHaveLength(0);

    // Past nine events, ordering must stay numeric (10 after 9, not after 1).
    for (let i = 0; i < 11; i += 1) {
      await pool.query(`select public.append_mission_event($1, 'mission.started', $2)`, [mission.id, JSON.stringify({ missionId: mission.id })]);
    }
    const many = await get(`/v1/missions/${mission.id}/events?after=0`, alice);
    expect(many.body.events.map((event: { sequence: string }) => event.sequence)).toEqual(
      Array.from({ length: 12 }, (_, i) => String(i + 1)));
  });

  it('cancels a mission, stops queued work and refuses a second cancel', async () => {
    const { mission } = await createMission(alice);
    await post(`/v1/missions/${mission.id}/start`, alice, {});
    const cancelled = await post(`/v1/missions/${mission.id}/cancel`, alice, {});
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.mission).toMatchObject({ status: 'cancelled', failureCode: 'FOUNDER_CANCELLED' });
    const jobs = await pool.query('select status from public.jobs where mission_id = $1', [mission.id]);
    expect(jobs.rows).toEqual([{ status: 'cancelled' }]);
    const again = await post(`/v1/missions/${mission.id}/cancel`, alice, {});
    expect(again.body.code).toBe('MISSION_TERMINAL');
  });

  it('hides one founder\'s company and missions from another (404, not 403)', async () => {
    const { companyId, mission } = await createMission(alice);
    const checks: Array<[string, Promise<request.Response>]> = [
      ['company', get(`/v1/companies/${companyId}`, bob)],
      ['mission list', get(`/v1/missions?companyId=${companyId}`, bob)],
      ['mission', get(`/v1/missions/${mission.id}`, bob)],
      ['events', get(`/v1/missions/${mission.id}/events`, bob)],
      ['payments', get(`/v1/missions/${mission.id}/payments`, bob)],
      ['approvals', get(`/v1/approvals?companyId=${companyId}`, bob)],
      ['start', post(`/v1/missions/${mission.id}/start`, bob, {})],
      ['cancel', post(`/v1/missions/${mission.id}/cancel`, bob, {})],
      ['create in foreign company', post('/v1/missions', bob, { companyId, objective: 'Sneaky mission objective', maxBudget: '1', maxAutoPayment: '0' })],
    ];
    for (const [label, pending] of checks) {
      expect((await pending).status, label).toBe(404);
    }
    const bobsCompanies = await get('/v1/companies', bob);
    expect(bobsCompanies.body.companies.map((c: { id: string }) => c.id)).not.toContain(companyId);
    const stillDraft = await get(`/v1/missions/${mission.id}`, alice);
    expect(stillDraft.body.mission.status).toBe('draft');
  });

  it('lists enabled registry offers and lets only the owner decide an approval', async () => {
    const offers = await get('/v1/agents?capability=research', alice);
    expect(offers.status).toBe(200);
    const scout = offers.body.offers.find((o: { agent: { slug: string } }) => o.agent.slug === 'scout');
    expect(scout).toMatchObject({ capability: 'research', price: { baseUnits: '100000', decimals: 6 } });
    const directory = await get('/v1/agents/directory', alice);
    expect(directory.status).toBe(200);
    expect(directory.body.agents.map((a: { slug: string }) => a.slug)).toEqual(expect.arrayContaining(['atlas', 'scout', 'echo']));
    expect(Object.keys(directory.body.agents[0]).sort()).toEqual(['id', 'name', 'role', 'slug']);

    // Drive a reservation above the auto limit directly through the database function,
    // as the worker will in M4, then decide it through the API.
    const { companyId, mission } = await createMission(alice, { maxAutoPayment: '0' });
    await pool.query(`update public.missions set status = 'running' where id = $1`, [mission.id]);
    const task = await pool.query<{ id: string }>(
      `insert into public.tasks (mission_id, plan_key, capability) values ($1, 'research', 'research') returning id`, [mission.id]);
    await pool.query(`select * from public.reserve_payment($1, $2, $3, 'fixture', null, $4, 'req-1')`,
      [mission.id, task.rows[0]!.id, scout.offerId, `intent-${mission.id}`]);

    const pending = await get(`/v1/approvals?companyId=${companyId}`, alice);
    expect(pending.body.approvals).toHaveLength(1);
    const approvalId = pending.body.approvals[0].id;
    expect(pending.body.approvals[0]).toMatchObject({ agentName: 'SCOUT', amount: { baseUnits: '100000' } });

    const byBob = await post(`/v1/approvals/${approvalId}/approve`, bob, {});
    expect(byBob.status).toBe(404);
    const approved = await post(`/v1/approvals/${approvalId}/approve`, alice, {});
    expect(approved.status).toBe(200);
    expect(approved.body.decision).toBe('approved');

    const payments = await get(`/v1/missions/${mission.id}/payments`, alice);
    expect(payments.body.payments[0]).toMatchObject({ status: 'authorized', protocol: 'fixture', receipt: null });
  });

  it('lists artifacts and streams private audio only to mission members', async () => {
    const { mission } = await createMission(alice);
    const mp3 = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(2048, 3)]);
    const storagePath = `echo/${randomUUID()}.mp3`;
    const upload = await fetch(`${env.SUPABASE_URL}/storage/v1/object/mission-audio/${storagePath}`, {
      method: 'POST', body: mp3,
      headers: { authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, apikey: env.SUPABASE_SERVICE_ROLE_KEY!, 'content-type': 'audio/mpeg' },
    });
    expect(upload.ok).toBe(true);
    const content = { mode: 'live', characters: 40, audio: { storagePath, mimeType: 'audio/mpeg', bytes: mp3.length, sha256: '0'.repeat(64), durationSeconds: 0.1 } };
    const artifact = await pool.query<{ id: string }>(
      `insert into public.artifacts (mission_id, kind, mode, content, sha256) values ($1, 'audio', 'live', $2, $3) returning id`,
      [mission.id, JSON.stringify(content), '0'.repeat(64)]);
    const id = artifact.rows[0]!.id;

    const list = await get(`/v1/missions/${mission.id}/artifacts`, alice);
    expect(list.body.artifacts).toEqual([expect.objectContaining({ id, kind: 'audio', mode: 'live' })]);
    const audio = await get(`/v1/missions/${mission.id}/artifacts/${id}/audio`, alice).buffer(true);
    expect(audio.status).toBe(200);
    expect(audio.headers['content-type']).toBe('audio/mpeg');
    expect(Buffer.compare(audio.body as Buffer, mp3)).toBe(0);
    expect((await get(`/v1/missions/${mission.id}/artifacts/${id}/audio`, bob)).status).toBe(404);
    expect((await get(`/v1/missions/${mission.id}/artifacts`, bob)).status).toBe(404);
  });
});
