import { describe, expect, it } from 'vitest';
import { planTemplateMission, rankOffers } from './index.js';

const asset = { network: 'solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1', mint: 'devnet-test-mint', decimals: 6 } as const;
const offer = (id: string, price: string, successfulJobs = 0, completedJobs = 0) => ({
  id, agentId: `agent-${id}`, capability: 'research', endpoint: 'https://provider.example/v1/research',
  recipient: '11111111111111111111111111111111', price: { ...asset, baseUnits: price },
  enabled: true, health: 'healthy', successfulJobs, completedJobs,
});

describe('template planning', () => {
  it('creates a bounded dependency route and labels its origin', () => {
    const plan = planTemplateMission('Research the coffee market in Addis Ababa.');
    expect(plan.planner).toBe('template');
    expect(plan.tasks.map((task) => task.id)).toEqual(['research', 'analysis', 'audio']);
    expect(plan.tasks[2]?.dependsOn).toEqual(['analysis']);
  });
});

describe('provider ranking', () => {
  it('filters policy-ineligible offers, then ranks price and recorded success', () => {
    const offers = [
      offer('b', '100000', 8, 10),
      offer('a', '100000', 9, 10),
      offer('cheap', '90000', 1, 10),
      { ...offer('other-mint', '1000'), price: { ...asset, mint: 'other-mint', baseUnits: '1000' } },
      { ...offer('disabled', '1000'), enabled: false },
      { ...offer('degraded', '1000'), health: 'degraded' },
    ];
    expect(rankOffers({ offers, capability: 'research', asset, maxPriceBaseUnits: '100000' }).map((item) => item.id)).toEqual(['cheap', 'a', 'b']);
  });

  it('returns no provider when the budget cannot cover one', () => {
    expect(rankOffers({ offers: [offer('a', '100000')], capability: 'research', asset, maxPriceBaseUnits: '99999' })).toEqual([]);
  });
});
