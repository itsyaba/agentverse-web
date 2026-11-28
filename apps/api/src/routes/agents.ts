import { Router } from 'express';
import { capabilitySchema } from '@agentverse/contracts';
import type { Pool } from '@agentverse/db';
import { z } from 'zod';

const querySchema = z.object({ capability: capabilitySchema.optional() });

export function agentsRouter(pool: Pool): Router {
  const router = Router();
  // Public names for agents that appear in mission events (including ATLAS, which sells nothing).
  router.get('/directory', async (_request, response) => {
    const { rows } = await pool.query<{ id: string; slug: string; name: string; role: string }>(
      'select id, slug, name, role from public.agents order by name limit 200');
    response.json({ agents: rows });
  });

  router.get('/', async (request, response) => {
    const { capability } = querySchema.parse(request.query);
    const { rows } = await pool.query<{
      agent_id: string; slug: string; name: string; role: string; wallet_address: string | null;
      offer_id: string; capability: string; price_base_units: string; mint: string; decimals: number;
      network: string; endpoint_path: string; version: number;
    }>(
      `select a.id as agent_id, a.slug, a.name, a.role, a.wallet_address,
         o.id as offer_id, o.capability, o.price_base_units::text, o.mint, o.decimals, o.network, o.endpoint_path, o.version
       from public.agents a join public.service_offers o on o.agent_id = a.id
       where a.active and o.enabled and ($1::text is null or o.capability = $1)
       order by o.capability, o.price_base_units, a.slug
       limit 100`,
      [capability ?? null],
    );
    response.json({
      offers: rows.map((row) => ({
        offerId: row.offer_id,
        agent: { id: row.agent_id, slug: row.slug, name: row.name, role: row.role, walletAddress: row.wallet_address },
        capability: row.capability,
        price: { network: row.network, mint: row.mint, decimals: row.decimals, baseUnits: row.price_base_units },
        endpointPath: row.endpoint_path,
        version: row.version,
      })),
    });
  });
  return router;
}
