import { describe, expect, it } from 'vitest';
import { missionEventSchema, type MissionEvent } from '@agentverse/contracts';
import { applyMissionEvent, initialMissionView } from '@agentverse/contracts/replay';
import { buildCityModel } from './model';
import { viewAt } from './replay';

const missionId = '11111111-1111-4111-8111-111111111111';
const ids = { atlas: 'agent-atlas', scout: 'agent-scout', echo: 'agent-echo' };
const slugs = new Map(Object.entries(ids).map(([slug, id]) => [id, slug]));
const usdc = { network: 'solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1' as const, mint: '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU', decimals: 6, baseUnits: '100000' };
const sig = '5'.repeat(88);

type Draft = { type: MissionEvent['type']; payload: Record<string, unknown> };
function build(drafts: Draft[]): MissionEvent[] {
  return drafts.map((draft, index) => missionEventSchema.parse({
    id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
    missionId, sequence: String(index + 1), occurredAt: new Date(Date.UTC(2026, 10, 28, 0, 0, index)).toISOString(), schemaVersion: 1, ...draft,
  }));
}

const golden: Draft[] = [
  { type: 'mission.started', payload: { missionId } },
  { type: 'mission.plan_created', payload: { planner: 'template', tasks: [
    { taskId: 't-research', key: 'research', capability: 'research', dependsOn: [] },
    { taskId: 't-analysis', key: 'analysis', capability: 'analysis', dependsOn: ['t-research'] },
    { taskId: 't-audio', key: 'audio', capability: 'audio', dependsOn: ['t-analysis'] },
  ] } },
  { type: 'agent.discovered', payload: { taskId: 't-research', agentId: ids.scout, offerId: 'o1' } },
  { type: 'task.assigned', payload: { taskId: 't-research', agentId: ids.scout } },
  { type: 'payment.proposed', payload: { intentId: 'i1', taskId: 't-research', toAgentId: ids.scout, protocol: 'direct-devnet', amount: usdc } },
  { type: 'approval.requested', payload: { approvalId: 'a1', intentId: 'i1' } },
  { type: 'approval.decided', payload: { approvalId: 'a1', intentId: 'i1', decision: 'approved' } },
  { type: 'payment.submitted', payload: { intentId: 'i1', signature: sig } },
  { type: 'payment.confirmed', payload: { intentId: 'i1', receiptId: 'r1', signature: sig, amount: usdc } },
  { type: 'task.started', payload: { taskId: 't-research', agentId: ids.scout } },
  { type: 'task.completed', payload: { taskId: 't-research', agentId: ids.scout } },
  { type: 'artifact.created', payload: { artifactId: 'art-research', taskId: 't-research', kind: 'research', mode: 'live' } },
  { type: 'task.started', payload: { taskId: 't-analysis', agentId: ids.atlas } },
  { type: 'task.completed', payload: { taskId: 't-analysis', agentId: ids.atlas } },
  { type: 'artifact.created', payload: { artifactId: 'art-report', taskId: 't-analysis', kind: 'report', mode: 'live' } },
  { type: 'agent.discovered', payload: { taskId: 't-audio', agentId: ids.echo, offerId: 'o2' } },
  { type: 'task.assigned', payload: { taskId: 't-audio', agentId: ids.echo } },
  { type: 'payment.proposed', payload: { intentId: 'i2', taskId: 't-audio', toAgentId: ids.echo, protocol: 'fixture', amount: usdc } },
  { type: 'payment.simulated', payload: { intentId: 'i2', amount: usdc } },
  { type: 'task.started', payload: { taskId: 't-audio', agentId: ids.echo } },
  { type: 'task.completed', payload: { taskId: 't-audio', agentId: ids.echo } },
  { type: 'artifact.created', payload: { artifactId: 'art-audio', taskId: 't-audio', kind: 'audio', mode: 'fixture' } },
  { type: 'mission.completed', payload: { artifactIds: ['art-research', 'art-report', 'art-audio'] } },
];

describe('city replay', () => {
  const events = build(golden);

  it('replay reaches the same final state as live delivery with duplicates and reordering', () => {
    // Live: a duplicate and an early event arrive; the early one is held, then catch-up re-delivers in order.
    let live = initialMissionView;
    const delivered = [events[0]!, events[0]!, events[2]!, ...events.slice(1)];
    for (const event of delivered) live = applyMissionEvent(live, event);
    expect(live.sequenceGap).toBe(false);
    expect(viewAt(events, events.length)).toEqual(live);
    expect(buildCityModel(viewAt(events, events.length), slugs)).toEqual(buildCityModel(live, slugs));
  });

  it('is pure: replaying twice or clamping the cursor gives identical results', () => {
    expect(viewAt(events, 10)).toEqual(viewAt(events, 10));
    expect(viewAt(events, 999)).toEqual(viewAt(events, events.length));
    expect(viewAt(events, -3)).toEqual(initialMissionView);
  });

  it('shows the approval beacon and a pending payment while waiting for the founder', () => {
    const model = buildCityModel(viewAt(events, 6), slugs, events[5]);
    expect(model.approvalPending).toBe(true);
    expect(model.payments).toEqual([expect.objectContaining({ intentId: 'i1', to: 'scout', state: 'approval' })]);
    expect(model.buildings.scout.state).toBe('awaiting_payment');
    expect(model.buildings.treasury.state).toBe('active');
    expect(model.focus).toBe('treasury');
  });

  it('keeps confirmed and simulated payments distinct and routes packets to HQ', () => {
    const model = buildCityModel(viewAt(events, events.length), slugs, events.at(-1));
    expect(model.missionStatus).toBe('completed');
    expect(model.buildings.atlas.state).toBe('done');
    expect(model.buildings.scout.state).toBe('done');
    expect(model.payments.map((p) => [p.intentId, p.state])).toEqual([['i1', 'confirmed'], ['i2', 'simulated']]);
    expect(model.packets.map((p) => [p.from, p.kind, p.mode])).toEqual([['scout', 'research', 'live'], ['echo', 'audio', 'fixture']]);
    expect(model.links).toEqual([{ from: 'scout', to: 'atlas' }, { from: 'atlas', to: 'echo' }]);
    expect(model.approvalPending).toBe(false);
    expect(model.focus).toBe('atlas');
  });

  it('shows failure without inventing success', () => {
    const failed = build([
      ...golden.slice(0, 4),
      { type: 'task.failed', payload: { taskId: 't-research', agentId: ids.scout, reasonCode: 'RESEARCH_UNAVAILABLE' } },
      { type: 'mission.failed', payload: { reasonCode: 'RESEARCH_UNAVAILABLE' } },
    ]);
    const model = buildCityModel(viewAt(failed, failed.length), slugs);
    expect(model.buildings.scout.state).toBe('failed');
    expect(model.buildings.atlas.state).toBe('failed');
    expect(model.failureCode).toBe('RESEARCH_UNAVAILABLE');
    expect(model.packets).toEqual([]);
  });

  it('surfaces a sequence gap instead of applying later events', () => {
    let view = initialMissionView;
    for (const event of [events[0]!, events[3]!]) view = applyMissionEvent(view, event);
    const model = buildCityModel(view, slugs);
    expect(model.sequenceGap).toBe(true);
    expect(model.buildings.scout.state).toBe('idle');
  });
});
