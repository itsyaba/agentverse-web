import { z } from 'zod';

export const moneySchema = z.object({
  network: z.literal('solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1'),
  mint: z.string().min(1),
  decimals: z.number().int().min(0).max(18),
  baseUnits: z.string().max(39).regex(/^(0|[1-9]\d*)$/),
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
  'confirmed', 'simulated', 'rejected', 'failed', 'unknown',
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
