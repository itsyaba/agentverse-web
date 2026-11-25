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

const eventBase = {
  id: z.uuid(),
  missionId: z.uuid(),
  sequence: z.string().regex(/^[1-9]\d*$/),
  occurredAt: z.iso.datetime(),
  schemaVersion: z.literal(1),
};

export const missionEventSchema = z.discriminatedUnion('type', [
  z.object({ ...eventBase, type: z.literal('mission.started'), payload: z.object({ missionId: z.uuid() }) }),
  z.object({ ...eventBase, type: z.literal('task.started'), payload: z.object({ taskId: z.string(), agentId: z.string() }) }),
  z.object({ ...eventBase, type: z.literal('task.completed'), payload: z.object({ taskId: z.string(), agentId: z.string() }) }),
  z.object({ ...eventBase, type: z.literal('payment.proposed'), payload: z.object({ intentId: z.string(), amount: moneySchema }) }),
  z.object({ ...eventBase, type: z.literal('payment.simulated'), payload: z.object({ fixtureId: z.string(), amount: moneySchema }) }),
  z.object({ ...eventBase, type: z.literal('artifact.created'), payload: z.object({ artifactId: z.string(), taskId: z.string(), kind: z.string() }) }),
  z.object({ ...eventBase, type: z.literal('mission.completed'), payload: z.object({ artifactIds: z.array(z.string()) }) }),
]);

export type MissionEvent = z.infer<typeof missionEventSchema>;

export type MissionView = {
  status: 'draft' | 'running' | 'completed';
  lastSequence: string;
  taskStatus: Record<string, 'queued' | 'running' | 'completed'>;
  proposedPayments: string[];
  simulatedPayments: string[];
  artifactIds: string[];
  sequenceGap: boolean;
};

export const initialMissionView: MissionView = {
  status: 'draft',
  lastSequence: '0',
  taskStatus: {},
  proposedPayments: [],
  simulatedPayments: [],
  artifactIds: [],
  sequenceGap: false,
};

/** Pure projection shared by live catch-up and replay. Duplicate events are ignored. */
export function applyMissionEvent(view: MissionView, event: MissionEvent): MissionView {
  const current = BigInt(view.lastSequence);
  const incoming = BigInt(event.sequence);
  if (incoming <= current) return view;
  if (incoming !== current + BigInt(1)) return { ...view, sequenceGap: true };

  const next: MissionView = { ...view, lastSequence: event.sequence };
  switch (event.type) {
    case 'mission.started':
      return { ...next, status: 'running' };
    case 'task.started':
      return { ...next, taskStatus: { ...view.taskStatus, [event.payload.taskId]: 'running' } };
    case 'task.completed':
      return { ...next, taskStatus: { ...view.taskStatus, [event.payload.taskId]: 'completed' } };
    case 'payment.proposed':
      return { ...next, proposedPayments: [...view.proposedPayments, event.payload.intentId] };
    case 'payment.simulated':
      return { ...next, simulatedPayments: [...view.simulatedPayments, event.payload.fixtureId] };
    case 'artifact.created':
      return { ...next, artifactIds: [...view.artifactIds, event.payload.artifactId] };
    case 'mission.completed':
      return { ...next, status: 'completed' };
  }
}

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
