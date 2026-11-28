import { z } from 'zod';

/** Request bodies shared by the API, web and mobile clients. */

const decimalAmount = z.string().trim().regex(/^(0|[1-9]\d{0,17})(\.\d{1,18})?$/, 'Use a decimal amount such as 5 or 0.10');

export const createCompanyRequestSchema = z.object({
  name: z.string().trim().min(1).max(100),
});

export const createMissionRequestSchema = z.object({
  companyId: z.uuid(),
  objective: z.string().trim().min(10).max(4000),
  maxBudget: decimalAmount,
  maxAutoPayment: decimalAmount,
  maxPaidCalls: z.number().int().min(1).max(10).default(4),
  deadlineMinutes: z.number().int().min(5).max(240).default(60),
});

export const eventsQuerySchema = z.object({
  after: z.string().regex(/^(0|[1-9]\d{0,18})$/).default('0'),
  limit: z.coerce.number().int().min(1).max(500).default(200),
});

export const apiErrorSchema = z.object({
  code: z.string(),
  message: z.string(),
  requestId: z.string(),
});

export type CreateCompanyRequest = z.infer<typeof createCompanyRequestSchema>;
export type CreateMissionRequest = z.input<typeof createMissionRequestSchema>;
export type ApiError = z.infer<typeof apiErrorSchema>;
