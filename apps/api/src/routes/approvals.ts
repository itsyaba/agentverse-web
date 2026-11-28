import { Router } from 'express';
import type { Pool } from '@agentverse/db';
import { z } from 'zod';
import { requireCompanyMember } from '../access.js';
import { userIdOf } from '../auth.js';
import { notFound } from '../http.js';

export function approvalsRouter(pool: Pool): Router {
  const router = Router();

  router.get('/', async (request, response) => {
    const userId = userIdOf(response.locals);
    const { companyId } = z.object({ companyId: z.string() }).parse(request.query);
    await requireCompanyMember(pool, userId, companyId);
    const { rows } = await pool.query<{
      id: string; mission_id: string; intent_id: string; status: string; requested_at: Date; expires_at: Date;
      amount_base_units: string; mint: string; decimals: number; network: string; agent_name: string; objective: string;
    }>(
      `select a.id, a.mission_id, a.intent_id, a.status, a.requested_at, a.expires_at,
         i.amount_base_units::text, i.mint, i.decimals, i.network, ag.name as agent_name, m.objective
       from public.approvals a
       join public.missions m on m.id = a.mission_id
       join public.payment_intents i on i.id = a.intent_id
       join public.agents ag on ag.id = i.agent_id
       where m.company_id = $1 and a.status = 'pending'
       order by a.requested_at limit 50`,
      [companyId],
    );
    response.json({
      approvals: rows.map((row) => ({
        id: row.id, missionId: row.mission_id, intentId: row.intent_id, status: row.status,
        requestedAt: row.requested_at.toISOString(), expiresAt: row.expires_at.toISOString(),
        amount: { network: row.network, mint: row.mint, decimals: row.decimals, baseUnits: row.amount_base_units },
        agentName: row.agent_name, missionObjective: row.objective,
      })),
    });
  });

  for (const [action, approve] of [['approve', true], ['reject', false]] as const) {
    router.post(`/:id/${action}`, async (request, response) => {
      const userId = userIdOf(response.locals);
      if (!z.uuid().safeParse(request.params.id).success) throw notFound('Approval');
      // decide_approval checks that the caller owns the mission's company and that the
      // stored intent is still awaiting this decision. Clients never send money fields.
      const { rows } = await pool.query<{ decision: string }>(
        'select public.decide_approval($1, $2, $3) as decision', [request.params.id, userId, approve]);
      response.json({ approvalId: request.params.id, decision: rows[0]!.decision });
    });
  }

  return router;
}
