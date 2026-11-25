import { z } from 'zod';

export const moneySchema = z.object({
  network: z.literal('solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1'),
  mint: z.string().min(1),
  decimals: z.number().int().min(0).max(18),
  baseUnits: z.string().regex(/^(0|[1-9]\d*)$/),
});

export const missionStatusSchema = z.enum([
  'draft', 'planning', 'running', 'awaiting_approval',
  'completed', 'failed', 'cancelled',
]);

export const taskStatusSchema = z.enum([
  'queued', 'waiting_dependencies', 'discovering', 'awaiting_payment',
  'running', 'validating', 'completed', 'failed', 'cancelled',
]);

export const paymentStatusSchema = z.enum([
  'proposed', 'reserved', 'awaiting_approval', 'authorized', 'submitted',
  'confirmed', 'rejected', 'failed', 'unknown',
]);

export const capabilitySchema = z.enum(['research', 'analysis', 'audio', 'review']);

export const taskPlanSchema = z.object({
  id: z.string().min(1),
  capability: capabilitySchema,
  input: z.record(z.string(), z.unknown()),
  dependsOn: z.array(z.string()),
});

export const missionPlanSchema = z.object({
  tasks: z.array(taskPlanSchema).min(1).max(6),
});

export type Money = z.infer<typeof moneySchema>;
export type MissionStatus = z.infer<typeof missionStatusSchema>;
export type TaskStatus = z.infer<typeof taskStatusSchema>;
export type PaymentStatus = z.infer<typeof paymentStatusSchema>;
export type TaskPlan = z.infer<typeof taskPlanSchema>;

/** Reject missing dependencies, duplicate IDs and cycles before any external effect. */
export function parseMissionPlan(input: unknown): z.infer<typeof missionPlanSchema> {
  const plan = missionPlanSchema.parse(input);
  const ids = new Set(plan.tasks.map((task) => task.id));
  if (ids.size !== plan.tasks.length) throw new Error('Duplicate task ID');

  const byId = new Map(plan.tasks.map((task) => [task.id, task]));
  const depth = new Map<string, number>();
  const visiting = new Set<string>();
  function visit(id: string): number {
    if (visiting.has(id)) throw new Error('Cyclic task dependency');
    const cached = depth.get(id);
    if (cached !== undefined) return cached;
    const task = byId.get(id);
    if (!task) throw new Error(`Unknown task dependency: ${id}`);
    visiting.add(id);
    const level = 1 + Math.max(0, ...task.dependsOn.map(visit));
    visiting.delete(id);
    if (level > 3) throw new Error('Task plan exceeds depth limit');
    depth.set(id, level);
    return level;
  }
  for (const task of plan.tasks) visit(task.id);
  return plan;
}
