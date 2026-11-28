import type { Pool } from '@agentverse/db';
import type { WorkerConfig } from './config.js';
import { RetryLater, runMission, type ExecutorContext } from './executor.js';

type JobRow = { id: string; mission_id: string; kind: string; attempts: number; max_attempts: number };

function log(fields: Record<string, unknown>): void {
  process.stdout.write(`${JSON.stringify({ time: new Date().toISOString(), ...fields })}\n`);
}

/**
 * Claim and process at most one job. Returns false when nothing was claimable.
 * Delivery is at-least-once: every step in the executor is safe to repeat.
 */
export async function runOnce(ctx: ExecutorContext, options: { missionId?: string } = {}): Promise<boolean> {
  const { pool, config } = ctx;
  const claimed = await pool.query<JobRow>('select * from public.claim_job($1, $2, $3)',
    [config.workerId, config.leaseSeconds, options.missionId ?? null]);
  const job = claimed.rows[0];
  if (!job) return false;

  // Keep the lease while long provider calls run.
  const heartbeat = setInterval(() => {
    void pool.query(`update public.jobs set lease_until = now() + make_interval(secs => $3), updated_at = now()
                     where id = $1 and lease_owner = $2 and status = 'running'`, [job.id, config.workerId, config.leaseSeconds])
      .catch(() => undefined);
  }, Math.max(1000, (config.leaseSeconds * 1000) / 3));

  const started = Date.now();
  try {
    if (job.kind !== 'run_mission') throw new Error(`Unsupported job kind ${job.kind}`);
    const result = await runMission(ctx, job.mission_id);
    if (result.outcome === 'done') {
      await finishJob(pool, job, 'succeeded');
    } else {
      // Waiting for a founder is not a failed attempt.
      await requeue(pool, job, result.retryInMs, { countAttempt: false });
    }
    log({ level: 'info', event: 'job.processed', jobId: job.id, missionId: job.mission_id, outcome: result.outcome, ms: Date.now() - started });
  } catch (error) {
    const code = error instanceof RetryLater ? error.code : error instanceof Error ? error.message.slice(0, 200) : 'UNKNOWN';
    if (job.attempts < job.max_attempts) {
      const backoff = Math.min(30_000, 1000 * 2 ** job.attempts);
      await requeue(pool, job, backoff, { countAttempt: true, lastError: code });
      log({ level: 'warn', event: 'job.retry', jobId: job.id, missionId: job.mission_id, code, backoffMs: backoff });
    } else {
      await finishJob(pool, job, 'failed', code);
      await failMissionAfterWorkerError(pool, job.mission_id);
      log({ level: 'error', event: 'job.failed', jobId: job.id, missionId: job.mission_id, code });
    }
  } finally {
    clearInterval(heartbeat);
  }
  return true;
}

async function finishJob(pool: Pool, job: JobRow, status: 'succeeded' | 'failed', lastError?: string): Promise<void> {
  await pool.query(`update public.jobs set status = $2, last_error = $3, lease_owner = null, lease_until = null, updated_at = now()
                    where id = $1`, [job.id, status, lastError ?? null]);
}

async function requeue(pool: Pool, job: JobRow, delayMs: number, options: { countAttempt: boolean; lastError?: string }): Promise<void> {
  await pool.query(
    `update public.jobs set status = 'queued', available_at = now() + make_interval(secs => $2::double precision / 1000),
       attempts = case when $3 then attempts else greatest(attempts - 1, 0) end,
       last_error = coalesce($4, last_error), lease_owner = null, lease_until = null, updated_at = now()
     where id = $1`, [job.id, delayMs, options.countAttempt, options.lastError ?? null]);
}

async function failMissionAfterWorkerError(pool: Pool, missionId: string): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('begin');
    const { rows } = await client.query<{ status: string }>('select status from public.missions where id = $1 for update', [missionId]);
    if (rows[0] && !['completed', 'failed', 'cancelled'].includes(rows[0].status)) {
      const open = await client.query<{ id: string }>(`select id from public.payment_intents where mission_id = $1
        and status in ('proposed', 'reserved', 'awaiting_approval', 'authorized')`, [missionId]);
      for (const intent of open.rows) await client.query(`select public.fail_payment($1, 'WORKER_ERROR')`, [intent.id]);
      await client.query(`update public.missions set status = 'failed', failure_code = 'WORKER_ERROR', completed_at = now() where id = $1`, [missionId]);
      await client.query(`select public.append_mission_event($1, 'mission.failed', '{"reasonCode":"WORKER_ERROR"}')`, [missionId]);
    }
    await client.query('commit');
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    client.release();
  }
}

export async function runForever(ctx: ExecutorContext, signal: AbortSignal, config: WorkerConfig): Promise<void> {
  log({ level: 'info', event: 'worker.started', workerId: config.workerId, mode: config.appMode, providers: [...config.providerOrigins] });
  while (!signal.aborted) {
    let worked = false;
    try {
      worked = await runOnce(ctx);
    } catch (error) {
      log({ level: 'error', event: 'worker.loop_error', error: error instanceof Error ? error.message : String(error) });
    }
    if (!worked) await new Promise((resolve) => setTimeout(resolve, config.pollMs));
  }
}
