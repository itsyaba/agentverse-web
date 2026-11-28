import { Router } from 'express';
import { createMissionRequestSchema, eventsQuerySchema, parseDecimalAmount } from '@agentverse/contracts';
import { withTransaction, type Pool, type Queryable } from '@agentverse/db';
import { z } from 'zod';
import type { AppConfig } from '../config.js';
import { requireCompanyMember, requireMissionMember } from '../access.js';
import { userIdOf } from '../auth.js';
import { ApiError, notFound } from '../http.js';

const TERMINAL = new Set(['completed', 'failed', 'cancelled']);
/** Upper bound for any single mission budget, in whole tokens. */
const MAX_BUDGET_TOKENS = 100n;

type MissionRow = {
  id: string; company_id: string; objective: string; status: string; mode: string;
  max_budget_base_units: string; reserved_base_units: string; spent_base_units: string;
  max_auto_payment_base_units: string; mint: string; decimals: number; network: string;
  max_paid_calls: number; paid_calls: number; deadline_minutes: number; deadline_at: Date | null;
  planner: string | null; failure_code: string | null; last_event_sequence: string;
  created_at: Date; started_at: Date | null; completed_at: Date | null;
};

const missionColumns = `id, company_id, objective, status, mode,
  max_budget_base_units::text, reserved_base_units::text, spent_base_units::text,
  max_auto_payment_base_units::text, mint, decimals, network, max_paid_calls, paid_calls,
  deadline_minutes, deadline_at, planner, failure_code, last_event_sequence::text,
  created_at, started_at, completed_at`;

const iso = (value: Date | null) => value?.toISOString() ?? null;

function toMission(row: MissionRow) {
  const cap = BigInt(row.max_budget_base_units);
  const committed = BigInt(row.reserved_base_units) + BigInt(row.spent_base_units);
  return {
    id: row.id, companyId: row.company_id, objective: row.objective, status: row.status, mode: row.mode,
    planner: row.planner, failureCode: row.failure_code, lastEventSequence: row.last_event_sequence,
    budget: {
      asset: { network: row.network, mint: row.mint, decimals: row.decimals },
      capBaseUnits: row.max_budget_base_units,
      reservedBaseUnits: row.reserved_base_units,
      spentBaseUnits: row.spent_base_units,
      remainingBaseUnits: (cap - committed).toString(),
      autoPaymentLimitBaseUnits: row.max_auto_payment_base_units,
      paidCalls: row.paid_calls,
      maxPaidCalls: row.max_paid_calls,
    },
    deadlineMinutes: row.deadline_minutes, deadlineAt: iso(row.deadline_at),
    createdAt: iso(row.created_at), startedAt: iso(row.started_at), completedAt: iso(row.completed_at),
  };
}

async function loadMission(db: Queryable, missionId: string) {
  const { rows } = await db.query<MissionRow>(`select ${missionColumns} from public.missions where id = $1`, [missionId]);
  return toMission(rows[0]!);
}

async function loadPayments(db: Queryable, missionId: string) {
  const { rows } = await db.query<{
    id: string; task_id: string; offer_id: string; agent_id: string; recipient: string | null;
    mint: string; decimals: number; network: string; amount_base_units: string; status: string; protocol: string;
    tx_signature: string | null; failure_code: string | null; created_at: Date; updated_at: Date;
    receipt_id: string | null; signature: string | null; confirmation: string | null; confirmed_at: Date | null;
    actual_amount_base_units: string | null; explorer_url: string | null; approval_id: string | null;
    approval_status: string | null; approval_expires_at: Date | null;
  }>(
    `select i.id, i.task_id, i.offer_id, i.agent_id, i.recipient, i.mint, i.decimals, i.network,
       i.amount_base_units::text, i.status, i.protocol, i.tx_signature, i.failure_code, i.created_at, i.updated_at,
       r.id as receipt_id, r.signature, r.confirmation, r.confirmed_at, r.actual_amount_base_units::text, r.explorer_url,
       a.id as approval_id, a.status as approval_status, a.expires_at as approval_expires_at
     from public.payment_intents i
     left join public.payment_receipts r on r.intent_id = i.id
     left join public.approvals a on a.intent_id = i.id
     where i.mission_id = $1 order by i.created_at`,
    [missionId],
  );
  return rows.map((row) => ({
    id: row.id, taskId: row.task_id, offerId: row.offer_id, agentId: row.agent_id, recipient: row.recipient,
    amount: { network: row.network, mint: row.mint, decimals: row.decimals, baseUnits: row.amount_base_units },
    status: row.status, protocol: row.protocol, signature: row.tx_signature, failureCode: row.failure_code,
    createdAt: iso(row.created_at), updatedAt: iso(row.updated_at),
    // A receipt exists only for a chain-confirmed payment; fixture payments never have one.
    receipt: row.receipt_id ? {
      id: row.receipt_id, signature: row.signature, confirmation: row.confirmation,
      confirmedAt: iso(row.confirmed_at), actualAmountBaseUnits: row.actual_amount_base_units, explorerUrl: row.explorer_url,
    } : null,
    approval: row.approval_id ? { id: row.approval_id, status: row.approval_status, expiresAt: iso(row.approval_expires_at) } : null,
  }));
}

export function missionsRouter(pool: Pool, config: AppConfig): Router {
  const router = Router();
  const { mint, decimals, network } = config.missionAsset;

  router.post('/', async (request, response) => {
    const userId = userIdOf(response.locals);
    const body = createMissionRequestSchema.parse(request.body);
    await requireCompanyMember(pool, userId, body.companyId);
    let cap: bigint;
    let autoLimit: bigint;
    try {
      cap = parseDecimalAmount(body.maxBudget, decimals);
      autoLimit = parseDecimalAmount(body.maxAutoPayment, decimals);
    } catch (error) {
      throw new ApiError(400, 'VALIDATION_FAILED', error instanceof Error ? error.message : 'Invalid amount');
    }
    if (cap <= 0n || cap > MAX_BUDGET_TOKENS * 10n ** BigInt(decimals)) {
      throw new ApiError(400, 'VALIDATION_FAILED', `maxBudget must be greater than 0 and at most ${MAX_BUDGET_TOKENS}`);
    }
    if (autoLimit > cap) throw new ApiError(400, 'VALIDATION_FAILED', 'maxAutoPayment cannot exceed maxBudget');

    const { rows } = await pool.query<{ id: string }>(
      `insert into public.missions (company_id, created_by, objective, max_budget_base_units, mint, decimals, network,
         max_auto_payment_base_units, mode, max_paid_calls, deadline_minutes)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) returning id`,
      [body.companyId, userId, body.objective, cap.toString(), mint, decimals, network,
        autoLimit.toString(), config.APP_MODE, body.maxPaidCalls, body.deadlineMinutes],
    );
    response.status(201).json({ mission: await loadMission(pool, rows[0]!.id) });
  });

  router.get('/', async (request, response) => {
    const userId = userIdOf(response.locals);
    const { companyId } = z.object({ companyId: z.string() }).parse(request.query);
    await requireCompanyMember(pool, userId, companyId);
    const { rows } = await pool.query<MissionRow>(
      `select ${missionColumns} from public.missions where company_id = $1 order by created_at desc limit 50`, [companyId]);
    response.json({ missions: rows.map(toMission) });
  });

  router.get('/:id', async (request, response) => {
    const userId = userIdOf(response.locals);
    const missionId = request.params.id;
    await requireMissionMember(pool, userId, missionId);
    const [mission, tasks, artifacts, payments] = await Promise.all([
      loadMission(pool, missionId),
      pool.query<{
        id: string; plan_key: string; capability: string; agent_id: string | null; offer_id: string | null;
        status: string; attempt: number; error_code: string | null; output_ref: string | null;
        depends_on: string[]; started_at: Date | null; completed_at: Date | null;
      }>(
        `select t.id, t.plan_key, t.capability, t.agent_id, t.offer_id, t.status, t.attempt, t.error_code, t.output_ref,
           coalesce(array_agg(d.depends_on_task_id) filter (where d.depends_on_task_id is not null), '{}') as depends_on,
           t.started_at, t.completed_at
         from public.tasks t left join public.task_dependencies d on d.task_id = t.id
         where t.mission_id = $1 group by t.id order by t.created_at, t.plan_key`,
        [missionId],
      ),
      pool.query<{ id: string; task_id: string | null; kind: string; mode: string; sha256: string; metadata: unknown; created_at: Date }>(
        `select id, task_id, kind, mode, sha256, metadata, created_at from public.artifacts
         where mission_id = $1 order by created_at`, [missionId]),
      loadPayments(pool, missionId),
    ]);
    response.json({
      mission,
      tasks: tasks.rows.map((t) => ({
        id: t.id, key: t.plan_key, capability: t.capability, agentId: t.agent_id, offerId: t.offer_id,
        status: t.status, attempt: t.attempt, errorCode: t.error_code, outputArtifactId: t.output_ref,
        dependsOn: t.depends_on, startedAt: iso(t.started_at), completedAt: iso(t.completed_at),
      })),
      artifacts: artifacts.rows.map((a) => ({
        id: a.id, taskId: a.task_id, kind: a.kind, mode: a.mode, sha256: a.sha256, metadata: a.metadata, createdAt: iso(a.created_at),
      })),
      payments,
    });
  });

  router.post('/:id/start', async (request, response) => {
    const userId = userIdOf(response.locals);
    const missionId = request.params.id;
    await withTransaction(pool, async (client) => {
      await requireMissionMember(client, userId, missionId, { lock: true });
      const { rows } = await client.query<{ status: string }>('select status from public.missions where id = $1', [missionId]);
      if (rows[0]!.status !== 'draft') throw new ApiError(409, 'MISSION_NOT_DRAFT', 'Only a draft mission can be started');
      await client.query(
        `update public.missions set status = 'planning', started_at = now(),
           deadline_at = now() + make_interval(mins => deadline_minutes)
         where id = $1`, [missionId]);
      await client.query(
        `insert into public.jobs (mission_id, kind, idempotency_key) values ($1, 'run_mission', $2)`,
        [missionId, `run_mission:${missionId}`]);
      await client.query(`select public.append_mission_event($1, 'mission.started', $2)`,
        [missionId, JSON.stringify({ missionId })]);
    });
    response.status(202).json({ mission: await loadMission(pool, missionId) });
  });

  router.post('/:id/cancel', async (request, response) => {
    const userId = userIdOf(response.locals);
    const missionId = request.params.id;
    await withTransaction(pool, async (client) => {
      await requireMissionMember(client, userId, missionId, { lock: true });
      const { rows } = await client.query<{ status: string }>('select status from public.missions where id = $1', [missionId]);
      if (TERMINAL.has(rows[0]!.status)) throw new ApiError(409, 'MISSION_TERMINAL', 'Mission has already finished');
      // Release only reservations that have not been submitted to a chain.
      // Submitted/unknown payments stay reserved until reconciliation settles them.
      const open = await client.query<{ id: string }>(
        `select id from public.payment_intents where mission_id = $1
           and status in ('proposed', 'reserved', 'awaiting_approval', 'authorized')`, [missionId]);
      for (const intent of open.rows) {
        await client.query(`select public.fail_payment($1, 'MISSION_CANCELLED')`, [intent.id]);
      }
      await client.query(`update public.jobs set status = 'cancelled', updated_at = now()
                          where mission_id = $1 and status = 'queued'`, [missionId]);
      await client.query(`update public.tasks set status = 'cancelled', completed_at = now()
                          where mission_id = $1 and status not in ('completed', 'failed', 'cancelled')`, [missionId]);
      await client.query(`update public.missions set status = 'cancelled', failure_code = 'FOUNDER_CANCELLED',
                            completed_at = now() where id = $1`, [missionId]);
      await client.query(`select public.append_mission_event($1, 'mission.cancelled', $2)`,
        [missionId, JSON.stringify({ reasonCode: 'FOUNDER_CANCELLED' })]);
    });
    response.json({ mission: await loadMission(pool, missionId) });
  });

  router.get('/:id/events', async (request, response) => {
    const userId = userIdOf(response.locals);
    const missionId = request.params.id;
    await requireMissionMember(pool, userId, missionId);
    const query = eventsQuerySchema.parse(request.query);
    const { rows } = await pool.query<{ id: string; sequence: string; type: string; payload: Record<string, unknown>; schema_version: number; created_at: Date }>(
      `select id, sequence::text, type, payload, schema_version, created_at from public.mission_events
       where mission_id = $1 and sequence > $2::bigint order by mission_events.sequence limit $3`,
      [missionId, query.after, query.limit],
    );
    const events = rows.map((row) => ({
      id: row.id, missionId, sequence: row.sequence, type: row.type,
      occurredAt: row.created_at.toISOString(), schemaVersion: row.schema_version, payload: row.payload,
    }));
    response.json({ events, nextAfter: events.at(-1)?.sequence ?? query.after, hasMore: events.length === query.limit });
  });

  router.get('/:id/payments', async (request, response) => {
    const userId = userIdOf(response.locals);
    await requireMissionMember(pool, userId, request.params.id);
    response.json({ payments: await loadPayments(pool, request.params.id) });
  });

  router.get('/:id/artifacts', async (request, response) => {
    const userId = userIdOf(response.locals);
    await requireMissionMember(pool, userId, request.params.id);
    const { rows } = await pool.query<{ id: string; task_id: string | null; kind: string; mode: string; content: unknown; created_at: Date }>(
      `select id, task_id, kind, mode, content, created_at from public.artifacts where mission_id = $1 order by created_at`, [request.params.id]);
    response.json({
      artifacts: rows.map((row) => ({
        id: row.id, taskId: row.task_id, kind: row.kind, mode: row.mode, content: row.content, createdAt: row.created_at.toISOString(),
      })),
    });
  });

  // Streams a private MP3 after the tenant check; the storage path never comes from the client.
  router.get('/:id/artifacts/:artifactId/audio', async (request, response) => {
    const userId = userIdOf(response.locals);
    await requireMissionMember(pool, userId, request.params.id);
    if (!z.uuid().safeParse(request.params.artifactId).success) throw notFound('Artifact');
    const { rows } = await pool.query<{ path: string | null }>(
      `select content #>> '{audio,storagePath}' as path from public.artifacts
       where id = $1 and mission_id = $2 and kind = 'audio' and mode = 'live'`, [request.params.artifactId, request.params.id]);
    const path = rows[0]?.path;
    if (!path || !/^echo\/[a-z0-9_.-]{1,200}\.mp3$/.test(path)) throw notFound('Audio');
    if (!config.SUPABASE_URL || !config.SUPABASE_SERVICE_ROLE_KEY) throw new ApiError(503, 'AUDIO_STORAGE_UNAVAILABLE', 'Audio storage is not configured');
    const upstream = await fetch(`${config.SUPABASE_URL}/storage/v1/object/mission-audio/${path}`, {
      headers: { authorization: `Bearer ${config.SUPABASE_SERVICE_ROLE_KEY}`, apikey: config.SUPABASE_SERVICE_ROLE_KEY },
      signal: AbortSignal.timeout(20_000),
    }).catch(() => null);
    if (!upstream?.ok) throw new ApiError(502, 'AUDIO_FETCH_FAILED', 'Audio could not be loaded');
    response.setHeader('content-type', 'audio/mpeg');
    response.setHeader('cache-control', 'private, max-age=300');
    response.send(Buffer.from(await upstream.arrayBuffer()));
  });

  return router;
}
