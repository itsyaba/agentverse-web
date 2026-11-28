import { capabilitySchema, moneySchema, parseMissionPlan, type TaskPlan } from '@agentverse/contracts';
export { readyTasks, type PlannedTask } from './ready.js';
export { buildFixtureReport } from './fixture-report.js';
import { z } from 'zod';

export const registryOfferSchema = z.object({
  id: z.string().min(1),
  agentId: z.string().min(1),
  capability: capabilitySchema,
  endpoint: z.url(),
  /** Null for fixture-only offers; live payments refuse an offer without a recipient. */
  recipient: z.string().min(32).max(64).nullable(),
  price: moneySchema,
  enabled: z.boolean(),
  health: z.enum(['healthy', 'degraded', 'unknown']),
  completedJobs: z.number().int().nonnegative(),
  successfulJobs: z.number().int().nonnegative(),
});

export type RegistryOffer = z.infer<typeof registryOfferSchema>;

/** Labeled fallback when a structured model planner is unavailable. */
export function planTemplateMission(objective: string): { planner: 'template'; tasks: TaskPlan[] } {
  const text = z.string().trim().min(10).max(4000).parse(objective);
  const tasks: TaskPlan[] = [
    { id: 'research', capability: 'research', input: { brief: text }, dependsOn: [] },
    { id: 'analysis', capability: 'analysis', input: { objective: text }, dependsOn: ['research'] },
    { id: 'audio', capability: 'audio', input: { objective: text }, dependsOn: ['analysis'] },
  ];
  return { planner: 'template', tasks: parseMissionPlan({ tasks }).tasks };
}

/** Rank trusted registry offers. A quote still needs exact policy checks later. */
export function rankOffers(input: {
  offers: unknown[];
  capability: z.infer<typeof capabilitySchema>;
  asset: Pick<z.infer<typeof moneySchema>, 'network' | 'mint' | 'decimals'>;
  maxPriceBaseUnits: string;
}): RegistryOffer[] {
  const maxPrice = BigInt(z.string().regex(/^(0|[1-9]\d*)$/).parse(input.maxPriceBaseUnits));
  const eligible = input.offers.map((offer) => registryOfferSchema.parse(offer)).filter((offer) =>
    offer.enabled && offer.health === 'healthy' &&
    offer.capability === input.capability &&
    offer.price.network === input.asset.network &&
    offer.price.mint === input.asset.mint &&
    offer.price.decimals === input.asset.decimals &&
    BigInt(offer.price.baseUnits) <= maxPrice &&
    offer.successfulJobs <= offer.completedJobs,
  );
  return eligible.sort((a, b) => {
    const priceA = BigInt(a.price.baseUnits);
    const priceB = BigInt(b.price.baseUnits);
    if (priceA !== priceB) return priceA < priceB ? -1 : 1;
    const successA = a.completedJobs ? a.successfulJobs / a.completedJobs : 0;
    const successB = b.completedJobs ? b.successfulJobs / b.completedJobs : 0;
    if (successA !== successB) return successB - successA;
    return a.id.localeCompare(b.id);
  });
}
