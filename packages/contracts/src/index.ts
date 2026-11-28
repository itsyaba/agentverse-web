import { z } from 'zod';

export * from './primitives.ts';
import { missionPlanSchema } from './primitives.ts';

export { applyMissionEvent, initialMissionView, paymentTotals, taskByKey } from './replay.ts';
export * from './events.ts';
export * from './services.ts';
export * from './money.ts';
export * from './api.ts';
export type { MissionView, TaskView, PaymentView } from './replay.ts';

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
