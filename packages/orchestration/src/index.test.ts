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

describe('ready tasks', () => {
  it('releases a task only after every dependency completes', async () => {
    const { readyTasks } = await import('./index.js');
    const tasks = [
      { id: 'r', status: 'completed', dependsOn: [] },
      { id: 'a', status: 'waiting_dependencies', dependsOn: ['r'] },
      { id: 'b', status: 'waiting_dependencies', dependsOn: ['r', 'a'] },
      { id: 'x', status: 'running', dependsOn: [] },
    ];
    expect(readyTasks(tasks).map((task) => task.id)).toEqual(['a']);
  });
});

describe('fixture report', () => {
  it('cites only returned sources and labels itself as fixture', async () => {
    const { buildFixtureReport } = await import('./index.js');
    const report = buildFixtureReport('Coffee delivery in Addis Ababa', {
      mode: 'fixture', summary: 's', limitations: [],
      sources: [{ id: 'S1', url: 'https://example.com/a', title: 'A', excerpt: 'e', retrievedAt: '2026-11-28T00:00:00.000Z' }],
    });
    expect(report.mode).toBe('fixture');
    expect(report.opportunities[0]?.sourceIds).toEqual(['S1']);
    expect(report.limitations[0]).toMatch(/Fixture mode/);
  });
});
