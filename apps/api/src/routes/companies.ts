import { Router } from 'express';
import { createCompanyRequestSchema } from '@agentverse/contracts';
import { withTransaction, type Pool } from '@agentverse/db';
import { requireCompanyMember } from '../access.js';
import { userIdOf } from '../auth.js';

type CompanyRow = { id: string; name: string; role: string; created_at: Date; mission_count: string };
const toCompany = (row: CompanyRow) => ({
  id: row.id, name: row.name, role: row.role, createdAt: row.created_at.toISOString(), missionCount: Number(row.mission_count),
});

const companyQuery = `
  select c.id, c.name, cm.role, c.created_at,
    (select count(*) from public.missions m where m.company_id = c.id) as mission_count
  from public.companies c
  join public.company_members cm on cm.company_id = c.id and cm.user_id = $1`;

export function companiesRouter(pool: Pool): Router {
  const router = Router();

  router.post('/', async (request, response) => {
    const userId = userIdOf(response.locals);
    const body = createCompanyRequestSchema.parse(request.body);
    const company = await withTransaction(pool, async (client) => {
      const { rows } = await client.query<{ id: string }>(
        'insert into public.companies (owner_id, name) values ($1, $2) returning id', [userId, body.name]);
      const id = rows[0]!.id;
      await client.query(
        `insert into public.company_members (company_id, user_id, role) values ($1, $2, 'owner')`, [id, userId]);
      const created = await client.query<CompanyRow>(`${companyQuery} where c.id = $2`, [userId, id]);
      return toCompany(created.rows[0]!);
    });
    response.status(201).json({ company });
  });

  router.get('/', async (_request, response) => {
    const userId = userIdOf(response.locals);
    const { rows } = await pool.query<CompanyRow>(`${companyQuery} order by c.created_at desc limit 50`, [userId]);
    response.json({ companies: rows.map(toCompany) });
  });

  router.get('/:id', async (request, response) => {
    const userId = userIdOf(response.locals);
    await requireCompanyMember(pool, userId, request.params.id);
    const { rows } = await pool.query<CompanyRow>(`${companyQuery} where c.id = $2`, [userId, request.params.id]);
    response.json({ company: toCompany(rows[0]!) });
  });

  return router;
}
