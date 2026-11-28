import pg from 'pg';

export type Pool = pg.Pool;
export type PoolClient = pg.PoolClient;
export type Queryable = Pick<pg.Pool | pg.PoolClient, 'query'>;

/** Server-only Postgres pool. Never import this from browser or mobile bundles. */
export function createPool(connectionString: string, max = 10): pg.Pool {
  return new pg.Pool({ connectionString, max, application_name: 'agentverse' });
}

/** Run `work` inside one transaction; roll back on any thrown error. */
export async function withTransaction<T>(pool: pg.Pool, work: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('begin');
    const result = await work(client);
    await client.query('commit');
    return result;
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Database functions raise stable upper-snake-case codes (e.g. BUDGET_EXCEEDED).
 * Constraint violations map to generic codes. Anything else is unexpected.
 */
export class DbPolicyError extends Error {
  constructor(public readonly code: string, cause?: unknown) {
    super(code, { cause });
    this.name = 'DbPolicyError';
  }
}

const codePattern = /^[A-Z][A-Z0-9_]{1,63}$/;

export function toDbPolicyError(error: unknown): DbPolicyError | undefined {
  if (!(error instanceof Error) || !('code' in error)) return undefined;
  const sqlState = (error as { code?: unknown }).code;
  if (sqlState === 'P0001' && codePattern.test(error.message)) return new DbPolicyError(error.message, error);
  if (sqlState === '23505') return new DbPolicyError('UNIQUE_VIOLATION', error);
  if (sqlState === '23514') return new DbPolicyError('CHECK_VIOLATION', error);
  if (sqlState === '23503') return new DbPolicyError('FOREIGN_KEY_VIOLATION', error);
  return undefined;
}

/** Re-throw database policy failures as DbPolicyError; leave others untouched. */
export async function mapDbErrors<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    throw toDbPolicyError(error) ?? error;
  }
}

/**
 * Cancel a non-terminal mission inside the caller's transaction (mission row already locked).
 * Releases only reservations that never reached a chain; submitted/unknown payments stay
 * reserved until reconciliation settles them.
 */
export async function cancelMission(client: Queryable, missionId: string, reasonCode = 'FOUNDER_CANCELLED'): Promise<void> {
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
  await client.query(`update public.missions set status = 'cancelled', failure_code = $2,
                        completed_at = now() where id = $1`, [missionId, reasonCode]);
  await client.query(`select public.append_mission_event($1, 'mission.cancelled', $2)`,
    [missionId, JSON.stringify({ reasonCode })]);
}
