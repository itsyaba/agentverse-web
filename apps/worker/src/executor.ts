import { createHash } from 'node:crypto';
import {
  audioResultSchema, researchResultSchema, type MissionEvent, type MissionEventType,
} from '@agentverse/contracts';
import { DbPolicyError, mapDbErrors, withTransaction, type Pool, type Queryable } from '@agentverse/db';
import { analyzeResearch, LlmError, planMission as planWithModel } from '@agentverse/ai';
import { buildFixtureReport, rankOffers, readyTasks } from '@agentverse/orchestration';
import type { WorkerConfig } from './config.js';
import type { PaymentAdapter } from './payments.js';
import { allowedProviderUrl, callProvider, checkProviderHealth, ProviderCallError } from './providers.js';

export const ATLAS_AGENT_ID = 'a0000000-0000-4000-8000-000000000000';
const TERMINAL = new Set(['completed', 'failed', 'cancelled']);
const IN_PROGRESS = new Set(['discovering', 'awaiting_payment', 'running', 'validating']);

export type ExecutorContext = { pool: Pool; config: WorkerConfig; fetchImpl?: typeof fetch; payments?: PaymentAdapter };
export type MissionOutcome = { outcome: 'done' } | { outcome: 'paused'; retryInMs: number };

/** Transient failure: the job is retried later. Never used after an uncertain payment. */
export class RetryLater extends Error {
  constructor(public readonly code: string) {
    super(code);
    this.name = 'RetryLater';
  }
}

type Payload<T extends MissionEventType> = Extract<MissionEvent, { type: T }>['payload'];

async function emit<T extends MissionEventType>(db: Queryable, missionId: string, type: T, payload: Payload<T>): Promise<void> {
  await db.query('select public.append_mission_event($1, $2, $3)', [missionId, type, JSON.stringify(payload)]);
}

type MissionRow = {
  id: string; objective: string; status: string; mode: 'fixture' | 'live'; deadline_at: Date | null;
  mint: string; decimals: number; network: string;
  max_budget_base_units: string; reserved_base_units: string; spent_base_units: string;
};

type TaskRow = {
  id: string; plan_key: string; capability: string; status: string; agent_id: string | null; offer_id: string | null;
  attempt: number; max_attempts: number; input: Record<string, unknown>; depends_on: string[];
};

async function loadMission(db: Queryable, missionId: string): Promise<MissionRow> {
  const { rows } = await db.query<MissionRow>(
    `select id, objective, status, mode, deadline_at, mint, decimals, network,
       max_budget_base_units::text, reserved_base_units::text, spent_base_units::text
     from public.missions where id = $1`, [missionId]);
  if (!rows[0]) throw new Error('MISSION_NOT_FOUND');
  return rows[0];
}

async function loadTasks(db: Queryable, missionId: string): Promise<TaskRow[]> {
  const { rows } = await db.query<TaskRow>(
    `select t.id, t.plan_key, t.capability, t.status, t.agent_id, t.offer_id, t.attempt, t.max_attempts, t.input,
       coalesce(array_agg(d.depends_on_task_id::text) filter (where d.depends_on_task_id is not null), '{}') as depends_on
     from public.tasks t left join public.task_dependencies d on d.task_id = t.id
     where t.mission_id = $1 group by t.id order by t.created_at, t.plan_key`, [missionId]);
  return rows;
}

const sha256 = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

/**
 * Run task/artifact progress in a transaction that locks the mission row first (same order as
 * cancellation) and does nothing once the mission is terminal, so no progress event can follow
 * mission.cancelled/failed/completed. Payment reconciliation is deliberately not gated by this.
 */
async function withActiveMission(pool: Pool, missionId: string, work: (client: Queryable) => Promise<void>): Promise<boolean> {
  return withTransaction(pool, async (client) => {
    const { rows } = await client.query<{ status: string }>('select status from public.missions where id = $1 for update', [missionId]);
    if (!rows[0] || TERMINAL.has(rows[0].status)) return false;
    await work(client);
    return true;
  });
}

/** Store one artifact per task and kind; a retry returns the existing row instead of duplicating it. */
async function storeArtifact(db: Queryable, input: {
  missionId: string; taskId: string; kind: 'research' | 'report' | 'narration_script' | 'audio';
  mode: 'fixture' | 'live'; content: unknown; metadata?: Record<string, unknown>;
}): Promise<{ id: string; created: boolean }> {
  const inserted = await db.query<{ id: string }>(
    `insert into public.artifacts (mission_id, task_id, kind, mode, content, sha256, metadata)
     values ($1, $2, $3, $4, $5, $6, $7)
     on conflict (task_id, kind) where task_id is not null do nothing returning id`,
    [input.missionId, input.taskId, input.kind, input.mode, JSON.stringify(input.content), sha256(input.content),
      JSON.stringify(input.metadata ?? {})]);
  if (inserted.rows[0]) {
    await emit(db, input.missionId, 'artifact.created', { artifactId: inserted.rows[0].id, taskId: input.taskId, kind: input.kind, mode: input.mode });
    return { id: inserted.rows[0].id, created: true };
  }
  const existing = await db.query<{ id: string }>('select id from public.artifacts where task_id = $1 and kind = $2', [input.taskId, input.kind]);
  return { id: existing.rows[0]!.id, created: false };
}

async function failTask(ctx: ExecutorContext, missionId: string, task: TaskRow, code: string): Promise<void> {
  await withActiveMission(ctx.pool, missionId, async (client) => {
    const { rowCount } = await client.query(
      `update public.tasks set status = 'failed', error_code = $2, completed_at = now()
       where id = $1 and status not in ('completed', 'failed', 'cancelled')`, [task.id, code]);
    if (rowCount) await emit(client, missionId, 'task.failed', { taskId: task.id, agentId: task.agent_id, reasonCode: code });
  });
}

async function completeTask(db: Queryable, missionId: string, taskId: string, agentId: string, outputRef: string): Promise<void> {
  const { rowCount } = await db.query(
    `update public.tasks set status = 'completed', output_ref = $2, completed_at = now()
     where id = $1 and status <> 'completed'`, [taskId, outputRef]);
  if (rowCount) await emit(db, missionId, 'task.completed', { taskId, agentId });
}

async function startTask(db: Queryable, missionId: string, taskId: string, agentId: string): Promise<void> {
  const { rowCount } = await db.query(
    `update public.tasks set status = 'running', agent_id = $2, started_at = coalesce(started_at, now())
     where id = $1 and status <> 'running'`, [taskId, agentId]);
  if (rowCount) await emit(db, missionId, 'task.started', { taskId, agentId });
}

async function finishMission(ctx: ExecutorContext, missionId: string, result: { failed?: string }): Promise<void> {
  await withTransaction(ctx.pool, async (client) => {
    const { rows } = await client.query<{ status: string }>('select status from public.missions where id = $1 for update', [missionId]);
    if (TERMINAL.has(rows[0]!.status)) return;
    if (result.failed) {
      // Release reservations that never reached a chain. Submitted/unknown stay for reconciliation.
      const open = await client.query<{ id: string }>(
        `select id from public.payment_intents where mission_id = $1
           and status in ('proposed', 'reserved', 'awaiting_approval', 'authorized')`, [missionId]);
      for (const intent of open.rows) await client.query(`select public.fail_payment($1, 'MISSION_FAILED')`, [intent.id]);
      await client.query(`update public.tasks set status = 'cancelled', completed_at = now()
                          where mission_id = $1 and status not in ('completed', 'failed', 'cancelled')`, [missionId]);
      await client.query(`update public.missions set status = 'failed', failure_code = $2, completed_at = now() where id = $1`,
        [missionId, result.failed]);
      await emit(client, missionId, 'mission.failed', { reasonCode: result.failed });
    } else {
      const artifacts = await client.query<{ id: string }>('select id from public.artifacts where mission_id = $1 order by created_at', [missionId]);
      await client.query(`update public.missions set status = 'completed', completed_at = now() where id = $1`, [missionId]);
      await emit(client, missionId, 'mission.completed', { artifactIds: artifacts.rows.map((row) => row.id) });
    }
  });
}

/** Create the task DAG once. A replayed job finds the tasks already present. */
async function planMission(ctx: ExecutorContext, mission: MissionRow): Promise<void> {
  // Model call happens outside the transaction; a replay just plans again and the status check discards it.
  const plan = await planWithModel(mission.objective, ctx.config.llm, ctx.fetchImpl);
  if (plan.fallbackReason && ctx.config.llm) {
    process.stdout.write(`${JSON.stringify({ level: 'warn', event: 'planner.fallback', missionId: mission.id, reason: plan.fallbackReason })}\n`);
  }
  await withActiveMission(ctx.pool, mission.id, async (client) => {
    const { rows } = await client.query<{ status: string }>('select status from public.missions where id = $1 for update', [mission.id]);
    if (rows[0]!.status !== 'planning') return;
    const ids = new Map<string, string>();
    for (const task of plan.tasks) {
      const inserted = await client.query<{ id: string }>(
        `insert into public.tasks (mission_id, plan_key, capability, status, input)
         values ($1, $2, $3, $4, $5) returning id`,
        [mission.id, task.id, task.capability, task.dependsOn.length ? 'waiting_dependencies' : 'queued', JSON.stringify(task.input)]);
      ids.set(task.id, inserted.rows[0]!.id);
    }
    for (const task of plan.tasks) {
      for (const dependency of task.dependsOn) {
        await client.query('insert into public.task_dependencies (mission_id, task_id, depends_on_task_id) values ($1, $2, $3)',
          [mission.id, ids.get(task.id), ids.get(dependency)]);
      }
    }
    await client.query(`update public.missions set status = 'running', planner = $2 where id = $1`, [mission.id, plan.planner]);
    await emit(client, mission.id, 'mission.plan_created', {
      planner: plan.planner,
      tasks: plan.tasks.map((task) => ({
        taskId: ids.get(task.id)!, key: task.id, capability: task.capability,
        dependsOn: task.dependsOn.map((dependency) => ids.get(dependency)!),
      })),
    });
  });
}

type OfferRow = {
  offer_id: string; agent_id: string; slug: string; provider_url: string; wallet_address: string | null;
  capability: string; price_base_units: string; mint: string; decimals: number; network: string; endpoint_path: string;
  completed_jobs: string; successful_jobs: string;
};

/** Runtime discovery: registry offers, live health check, then deterministic ranking. */
async function discoverProvider(ctx: ExecutorContext, mission: MissionRow, task: TaskRow): Promise<OfferRow | null> {
  const { rows } = await ctx.pool.query<OfferRow>(
    `select o.id as offer_id, a.id as agent_id, a.slug, a.provider_url, a.wallet_address, o.capability,
       o.price_base_units::text, o.mint, o.decimals, o.network, o.endpoint_path,
       (select count(*) from public.tasks t where t.agent_id = a.id and t.status in ('completed', 'failed')) as completed_jobs,
       (select count(*) from public.tasks t where t.agent_id = a.id and t.status = 'completed') as successful_jobs
     from public.service_offers o join public.agents a on a.id = o.agent_id
     where o.enabled and a.active and o.capability = $1`, [task.capability]);
  const candidates = rows.filter((row) => allowedProviderUrl(row.provider_url, row.endpoint_path, ctx.config.providerOrigins));
  const health = await Promise.all(candidates.map((row) => checkProviderHealth({
    providerUrl: row.provider_url, slug: row.slug, mode: mission.mode, origins: ctx.config.providerOrigins, fetchImpl: ctx.fetchImpl,
  })));
  const remaining = BigInt(mission.max_budget_base_units) - BigInt(mission.reserved_base_units) - BigInt(mission.spent_base_units);
  const ranked = rankOffers({
    offers: candidates
      .map((row, index) => ({
        id: row.offer_id, agentId: row.agent_id, capability: row.capability,
        endpoint: new URL(row.endpoint_path, row.provider_url).toString(),
        recipient: row.wallet_address, enabled: true, health: health[index]!,
        price: { network: row.network, mint: row.mint, decimals: row.decimals, baseUnits: row.price_base_units },
        completedJobs: Number(row.completed_jobs), successfulJobs: Number(row.successful_jobs),
      }))
      // Live payments need a configured recipient wallet.
      .filter((offer) => mission.mode === 'fixture' || offer.recipient !== null),
    capability: task.capability as 'research' | 'audio',
    asset: { network: mission.network as 'solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1', mint: mission.mint, decimals: mission.decimals },
    maxPriceBaseUnits: (remaining > 0n ? remaining : 0n).toString(),
  });
  const best = ranked[0];
  return best ? rows.find((row) => row.offer_id === best.id)! : null;
}

async function dependencyArtifact(db: Queryable, task: TaskRow, kind: string): Promise<unknown> {
  const { rows } = await db.query<{ content: unknown }>(
    `select content from public.artifacts where task_id = any($1::uuid[]) and kind = $2 limit 1`, [task.depends_on, kind]);
  if (!rows[0]) throw new Error(`MISSING_${kind.toUpperCase()}_INPUT`);
  return rows[0].content;
}

async function runAnalysis(ctx: ExecutorContext, mission: MissionRow, task: TaskRow): Promise<void> {
  await withActiveMission(ctx.pool, mission.id, async (client) => {
    await client.query('update public.tasks set attempt = attempt + 1 where id = $1', [task.id]);
    await startTask(client, mission.id, task.id, ATLAS_AGENT_ID);
  });
  const research = researchResultSchema.parse(await dependencyArtifact(ctx.pool, task, 'research'));
  let report;
  if (ctx.config.llm) {
    try {
      report = await analyzeResearch({
        objective: mission.objective, focus: typeof task.input.focus === 'string' ? task.input.focus : undefined,
        research, llm: ctx.config.llm, fetchImpl: ctx.fetchImpl,
      });
    } catch (error) {
      // An unavailable model may recover; bad or uncited output is a definitive failure, never replaced by a fixture.
      if (error instanceof LlmError && error.code === 'LLM_UNAVAILABLE' && task.attempt + 1 < task.max_attempts) {
        throw new RetryLater('LLM_UNAVAILABLE');
      }
      return failTask(ctx, mission.id, { ...task, agent_id: ATLAS_AGENT_ID }, error instanceof LlmError ? error.code : 'ANALYSIS_INVALID');
    }
  } else {
    report = buildFixtureReport(mission.objective, research);
  }
  await withActiveMission(ctx.pool, mission.id, async (client) => {
    const stored = await storeArtifact(client, { missionId: mission.id, taskId: task.id, kind: 'report', mode: report.mode, content: report });
    await storeArtifact(client, {
      missionId: mission.id, taskId: task.id, kind: 'narration_script', mode: report.mode, content: { script: report.narrationScript },
    });
    await completeTask(client, mission.id, task.id, ATLAS_AGENT_ID, stored.id);
  });
}

/** Discover, pay (within policy) and call a paid provider for one task. */
async function runPaidTask(ctx: ExecutorContext, mission: MissionRow, task: TaskRow): Promise<'continue' | 'paused'> {
  let offerId = task.offer_id;
  let agentId = task.agent_id;
  if (!offerId) {
    await ctx.pool.query(`update public.tasks set status = 'discovering' where id = $1`, [task.id]);
    const offer = await discoverProvider(ctx, mission, task);
    if (!offer) {
      await failTask(ctx, mission.id, task, 'NO_ELIGIBLE_PROVIDER');
      return 'continue';
    }
    offerId = offer.offer_id;
    agentId = offer.agent_id;
    await withActiveMission(ctx.pool, mission.id, async (client) => {
      await client.query(`update public.tasks set agent_id = $2, offer_id = $3, status = 'awaiting_payment' where id = $1`,
        [task.id, offer.agent_id, offer.offer_id]);
      await emit(client, mission.id, 'agent.discovered', { taskId: task.id, agentId: offer.agent_id, offerId: offer.offer_id });
      await emit(client, mission.id, 'task.assigned', { taskId: task.id, agentId: offer.agent_id });
    });
  }

  const protocol = mission.mode === 'fixture' ? 'fixture' : ctx.config.paymentMode;
  let intent: { intent_id: string; intent_status: string };
  try {
    intent = await mapDbErrors(async () => (await ctx.pool.query<{ intent_id: string; intent_status: string }>(
      'select * from public.reserve_payment($1, $2, $3, $4, $5, $6, $7)',
      [mission.id, task.id, offerId, protocol, protocol === 'fixture' ? null : ctx.payments?.payer ?? null, `intent:${task.id}`, task.id])).rows[0]!);
  } catch (error) {
    if (error instanceof DbPolicyError) {
      await failTask(ctx, mission.id, { ...task, agent_id: agentId }, error.code);
      return 'continue';
    }
    throw error;
  }

  if (intent.intent_status === 'awaiting_approval') return 'paused';
  if (intent.intent_status === 'rejected' || intent.intent_status === 'failed') {
    await failTask(ctx, mission.id, { ...task, agent_id: agentId }, 'PAYMENT_NOT_AUTHORIZED');
    return 'continue';
  }
  let signature: string | null = null;
  if (intent.intent_status === 'authorized' && protocol === 'fixture') {
    await ctx.pool.query('select public.settle_simulated_payment($1)', [intent.intent_id]);
  } else if (['authorized', 'submitted', 'unknown', 'confirmed'].includes(intent.intent_status) && protocol !== 'fixture') {
    const settled = await settleLive(ctx, intent.intent_id);
    if (settled.state === 'pending') return 'paused';
    if (settled.state === 'failed') {
      await failTask(ctx, mission.id, { ...task, agent_id: agentId }, settled.code);
      return 'continue';
    }
    signature = settled.signature;
  } else if (intent.intent_status !== 'simulated') {
    return 'paused';
  }

  // Paid. Call the provider with the intent ID as purchase key; a retry replays the stored result.
  const offer = (await ctx.pool.query<{ provider_url: string; endpoint_path: string; slug: string }>(
    `select a.provider_url, o.endpoint_path, a.slug from public.service_offers o join public.agents a on a.id = o.agent_id where o.id = $1`,
    [offerId])).rows[0]!;
  const url = allowedProviderUrl(offer.provider_url, offer.endpoint_path, ctx.config.providerOrigins);
  if (!url) {
    await failTask(ctx, mission.id, { ...task, agent_id: agentId }, 'PROVIDER_NOT_ALLOWED');
    return 'continue';
  }
  await withActiveMission(ctx.pool, mission.id, async (client) => {
    await client.query('update public.tasks set attempt = attempt + 1 where id = $1', [task.id]);
    await startTask(client, mission.id, task.id, agentId!);
  });

  const body = task.capability === 'research'
    ? { schemaVersion: 1, requestId: task.id, brief: String(task.input.brief ?? mission.objective).slice(0, 2000), maxSources: 5 }
    : { schemaVersion: 1, requestId: task.id, script: (await dependencyArtifact(ctx.pool, task, 'narration_script') as { script: string }).script };
  const resultSchema = task.capability === 'research' ? researchResultSchema : audioResultSchema;
  try {
    const { result } = await callProvider({
      url, token: ctx.config.internalToken, purchaseKey: intent.intent_id,
      paymentHeaders: signature ? { 'x-payment-signature': signature } : { 'x-fixture-payment': intent.intent_id },
      body, resultSchema, timeoutMs: 90_000, fetchImpl: ctx.fetchImpl,
    });
    await withActiveMission(ctx.pool, mission.id, async (client) => {
      const stored = await storeArtifact(client, {
        missionId: mission.id, taskId: task.id, kind: task.capability === 'research' ? 'research' : 'audio',
        mode: result.mode, content: result, metadata: { providerSlug: offer.slug, purchaseKey: intent.intent_id },
      });
      await completeTask(client, mission.id, task.id, agentId!, stored.id);
    });
  } catch (error) {
    if (!(error instanceof ProviderCallError)) throw error;
    const attempts = task.attempt + 1;
    // Paid failure: the payment stands. Retries reuse the same purchase key, so no second charge.
    if (error.retriable && attempts < task.max_attempts) throw new RetryLater(error.code);
    await failTask(ctx, mission.id, { ...task, agent_id: agentId }, error.code);
  }
  return 'continue';
}

type LiveIntent = {
  status: string; payer: string | null; recipient: string | null; mint: string; decimals: number; amount: string;
  tx_signature: string | null; tx_last_valid_block_height: string | null;
};

type Settlement = { state: 'confirmed'; signature: string } | { state: 'pending' } | { state: 'failed'; code: string };

/**
 * Live settlement for one authorized intent. The signature is persisted before the
 * transaction is broadcast; a timeout records `unknown` and keeps the reservation.
 * A possibly-landed payment is never signed again: re-entry only reconciles.
 */
async function settleLive(ctx: ExecutorContext, intentId: string): Promise<Settlement> {
  const load = async () => (await ctx.pool.query<LiveIntent>(
    `select status, payer, recipient, mint, decimals, amount_base_units::text as amount, tx_signature, tx_last_valid_block_height::text
     from public.payment_intents where id = $1`, [intentId])).rows[0]!;
  let intent = await load();
  if (intent.status === 'confirmed') return { state: 'confirmed', signature: intent.tx_signature! };
  const adapter = ctx.payments;
  if (intent.status === 'authorized') {
    if (!adapter || intent.payer !== adapter.payer || !intent.recipient) {
      await ctx.pool.query(`select public.fail_payment($1, 'PAYMENT_ADAPTER_UNAVAILABLE')`, [intentId]);
      return { state: 'failed', code: 'PAYMENT_ADAPTER_UNAVAILABLE' };
    }
    let transfer;
    try {
      transfer = await adapter.sign(terms(intentId, intent));
    } catch {
      throw new RetryLater('RPC_UNAVAILABLE'); // Nothing was signed or sent.
    }
    await ctx.pool.query('select public.mark_payment_submitted($1, $2, $3)',
      [intentId, transfer.signature, transfer.lastValidBlockHeight.toString()]);
    try {
      await adapter.broadcast(transfer);
    } catch {
      // Ambiguous: the node may still have forwarded it. Reconciliation decides.
    }
    intent = await load();
  }
  if (!adapter || !intent.tx_signature) return { state: 'pending' };
  const signature = intent.tx_signature;
  const lastValid = intent.tx_last_valid_block_height === null ? null : BigInt(intent.tx_last_valid_block_height);
  const deadline = Date.now() + ctx.config.paymentConfirmMs;
  for (;;) {
    const state = await adapter.status(signature, lastValid).catch(() => ({ state: 'pending' as const }));
    if (state.state === 'confirmed') {
      const verified = await adapter.verify(signature, terms(intentId, intent)).catch(() => null);
      if (!verified) return { state: 'pending' };
      if (!verified.ok) {
        // Landed but not what we signed for: keep it reserved and unknown for manual reconciliation.
        if (intent.status === 'submitted') await ctx.pool.query('select public.mark_payment_unknown($1)', [intentId]);
        return { state: 'failed', code: 'PAYMENT_VERIFICATION_FAILED' };
      }
      await ctx.pool.query('select public.confirm_payment($1, $2, $3, $4, $5)',
        [intentId, signature, intent.amount, state.confirmation, state.slot.toString()]);
      return { state: 'confirmed', signature };
    }
    if (state.state === 'failed' || state.state === 'expired') {
      const code = state.state === 'failed' ? 'TX_FAILED' : 'TX_EXPIRED';
      await ctx.pool.query('select public.fail_payment($1, $2, true)', [intentId, code]);
      return { state: 'failed', code };
    }
    if (Date.now() >= deadline) {
      if (intent.status === 'submitted') await ctx.pool.query('select public.mark_payment_unknown($1)', [intentId]);
      return { state: 'pending' };
    }
    await new Promise((resolve) => setTimeout(resolve, ctx.config.paymentPollMs));
  }
}

function terms(intentId: string, intent: LiveIntent) {
  return { intentId, mint: intent.mint, decimals: intent.decimals, recipient: intent.recipient!, amount: BigInt(intent.amount) };
}

/** Expire a pending approval past its deadline; otherwise keep waiting. */
async function handleAwaitingApproval(ctx: ExecutorContext, missionId: string): Promise<'resume' | 'wait'> {
  const { rows } = await ctx.pool.query<{ intent_id: string; expired: boolean }>(
    `select intent_id, expires_at <= now() as expired from public.approvals
     where mission_id = $1 and status = 'pending' order by requested_at limit 1`, [missionId]);
  const pending = rows[0];
  if (!pending) return 'resume';
  if (!pending.expired) return 'wait';
  await ctx.pool.query(`select public.fail_payment($1, 'APPROVAL_EXPIRED')`, [pending.intent_id]);
  return 'resume';
}

/** Advance one mission as far as possible. Safe to call again after a crash at any point. */
export async function runMission(ctx: ExecutorContext, missionId: string): Promise<MissionOutcome> {
  for (let step = 0; step < 50; step += 1) {
    const mission = await loadMission(ctx.pool, missionId);
    if (TERMINAL.has(mission.status) || mission.status === 'draft') return { outcome: 'done' };
    if (mission.deadline_at && mission.deadline_at.getTime() <= Date.now()) {
      await finishMission(ctx, missionId, { failed: 'DEADLINE_EXCEEDED' });
      return { outcome: 'done' };
    }
    if (mission.status === 'planning') {
      await planMission(ctx, mission);
      continue;
    }
    if (mission.status === 'awaiting_approval') {
      if (await handleAwaitingApproval(ctx, missionId) === 'wait') return { outcome: 'paused', retryInMs: ctx.config.approvalPollMs };
      continue;
    }

    const tasks = await loadTasks(ctx.pool, missionId);
    if (tasks.some((task) => task.status === 'failed')) {
      await finishMission(ctx, missionId, { failed: 'TASK_FAILED' });
      return { outcome: 'done' };
    }
    if (tasks.length && tasks.every((task) => task.status === 'completed')) {
      await finishMission(ctx, missionId, {});
      return { outcome: 'done' };
    }
    const ready = new Set(readyTasks(tasks.map((task) => ({ id: task.id, status: task.status, dependsOn: task.depends_on }))).map((task) => task.id));
    const next = tasks.find((task) => IN_PROGRESS.has(task.status)) ?? tasks.find((task) => ready.has(task.id));
    if (!next) {
      await finishMission(ctx, missionId, { failed: 'PLAN_STALLED' });
      return { outcome: 'done' };
    }
    const result = next.capability === 'analysis'
      ? (await runAnalysis(ctx, mission, next), 'continue' as const)
      : await runPaidTask(ctx, mission, next);
    if (result === 'paused') return { outcome: 'paused', retryInMs: ctx.config.approvalPollMs };
  }
  throw new RetryLater('STEP_LIMIT');
}
