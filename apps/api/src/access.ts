import type { Queryable } from '@agentverse/db';
import { z } from 'zod';
import { notFound } from './http.js';

const uuid = z.uuid();

/** Non-members get 404, so IDs of other tenants are not confirmed to exist. */
export async function requireCompanyMember(db: Queryable, userId: string, companyId: string): Promise<{ role: string }> {
  if (!uuid.safeParse(companyId).success) throw notFound('Company');
  const { rows } = await db.query<{ role: string }>(
    'select role from public.company_members where company_id = $1 and user_id = $2',
    [companyId, userId],
  );
  if (!rows[0]) throw notFound('Company');
  return rows[0];
}

export async function requireMissionMember(
  db: Queryable, userId: string, missionId: string, options: { lock?: boolean } = {},
): Promise<{ companyId: string; role: string }> {
  if (!uuid.safeParse(missionId).success) throw notFound('Mission');
  const { rows } = await db.query<{ company_id: string; role: string }>(
    `select m.company_id, cm.role
     from public.missions m
     join public.company_members cm on cm.company_id = m.company_id and cm.user_id = $2
     where m.id = $1 ${options.lock ? 'for update of m' : ''}`,
    [missionId, userId],
  );
  if (!rows[0]) throw notFound('Mission');
  return { companyId: rows[0].company_id, role: rows[0].role };
}
