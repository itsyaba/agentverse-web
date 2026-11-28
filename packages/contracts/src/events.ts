import { z } from 'zod';
import { moneySchema } from './primitives.js';

const id = z.string().min(1).max(80);
const reasonCode = z.string().regex(/^[A-Z][A-Z0-9_]{1,63}$/);
const signature = z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{64,90}$/);

const eventBase = {
  id: z.uuid(),
  missionId: z.uuid(),
  sequence: z.string().regex(/^[1-9]\d*$/),
  occurredAt: z.iso.datetime(),
  schemaVersion: z.literal(1),
};

const event = <T extends string, P extends z.ZodRawShape>(type: T, payload: P) =>
  z.object({ ...eventBase, type: z.literal(type), payload: z.object(payload) });

/** Every persisted mission event. Payloads are safe summaries: no prompts, secrets or scraped text. */
export const missionEventSchema = z.discriminatedUnion('type', [
  event('mission.started', { missionId: z.uuid() }),
  event('mission.plan_created', {
    planner: z.enum(['template', 'model']),
    tasks: z.array(z.object({ taskId: id, key: id, capability: z.string(), dependsOn: z.array(id) })).max(6),
  }),
  event('agent.discovered', { taskId: id, agentId: id, offerId: id }),
  event('task.assigned', { taskId: id, agentId: id }),
  event('task.started', { taskId: id, agentId: id }),
  event('task.completed', { taskId: id, agentId: id }),
  event('task.failed', { taskId: id, agentId: id.nullable(), reasonCode }),
  event('payment.proposed', { intentId: id, taskId: id, toAgentId: id, protocol: z.enum(['fixture', 'x402', 'direct-devnet']), amount: moneySchema }),
  event('approval.requested', { approvalId: id, intentId: id }),
  event('approval.decided', { approvalId: id, intentId: id, decision: z.enum(['approved', 'rejected', 'expired']) }),
  event('payment.simulated', { intentId: id, amount: moneySchema }),
  event('payment.submitted', { intentId: id, signature }),
  event('payment.unknown', { intentId: id, signature: signature.nullable() }),
  event('payment.confirmed', { intentId: id, receiptId: id, signature, amount: moneySchema }),
  event('payment.rejected', { intentId: id, reasonCode }),
  event('payment.failed', { intentId: id, reasonCode }),
  event('artifact.created', { artifactId: id, taskId: id, kind: z.enum(['research', 'report', 'narration_script', 'audio']), mode: z.enum(['fixture', 'live']) }),
  event('mission.completed', { artifactIds: z.array(id) }),
  event('mission.failed', { reasonCode }),
  event('mission.cancelled', { reasonCode }),
]);

export type MissionEvent = z.infer<typeof missionEventSchema>;
export type MissionEventType = MissionEvent['type'];
