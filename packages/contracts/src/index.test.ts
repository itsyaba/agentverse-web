import { describe, expect, it } from 'vitest';
import {
  applyMissionEvent, assertReportCitations, initialMissionView, missionEventSchema, parseMissionPlan, paymentTotals, taskByKey,
} from './index.js';

const task = (id: string, dependsOn: string[] = []) => ({
  id, capability: 'research', input: {}, dependsOn,
});

describe('mission event projection', () => {
  const event = (sequence: string, type: 'mission.started' | 'mission.completed') => missionEventSchema.parse({
    id: '00000000-0000-4000-8000-000000000002',
    missionId: '00000000-0000-4000-8000-000000000001',
    sequence,
    occurredAt: '2026-11-25T00:00:00.000Z',
    schemaVersion: 1,
    type,
    payload: type === 'mission.started'
      ? { missionId: '00000000-0000-4000-8000-000000000001' }
      : { artifactIds: [] },
  });

  it('replays ordered events and ignores duplicate delivery', () => {
    const started = applyMissionEvent(initialMissionView, event('1', 'mission.started'));
    expect(started.status).toBe('planning');
    expect(applyMissionEvent(started, event('1', 'mission.started'))).toBe(started);
    expect(applyMissionEvent(started, event('2', 'mission.completed')).status).toBe('completed');
  });

  it('surfaces sequence gaps without inventing missing state', () => {
    const view = applyMissionEvent(initialMissionView, event('2', 'mission.completed'));
    expect(view.sequenceGap).toBe(true);
    expect(view.status).toBe('draft');
    expect(view.lastSequence).toBe('0');
  });

  it('tracks a full fixture mission and keeps simulated spend apart from confirmed spend', () => {
    const missionId = '00000000-0000-4000-8000-000000000001';
    const amount = { network: 'solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1', mint: 'mint', decimals: 6, baseUnits: '100000' } as const;
    const raw: Array<[string, Record<string, unknown>]> = [
      ['mission.started', { missionId }],
      ['mission.plan_created', { planner: 'template', tasks: [
        { taskId: 't1', key: 'research', capability: 'research', dependsOn: [] },
        { taskId: 't2', key: 'analysis', capability: 'analysis', dependsOn: ['t1'] },
      ] }],
      ['agent.discovered', { taskId: 't1', agentId: 'scout', offerId: 'o1' }],
      ['payment.proposed', { intentId: 'i1', taskId: 't1', toAgentId: 'scout', protocol: 'fixture', amount }],
      ['payment.simulated', { intentId: 'i1', amount }],
      ['task.started', { taskId: 't1', agentId: 'scout' }],
      ['artifact.created', { artifactId: 'a1', taskId: 't1', kind: 'research', mode: 'fixture' }],
      ['task.completed', { taskId: 't1', agentId: 'scout' }],
      ['task.failed', { taskId: 't2', agentId: null, reasonCode: 'ANALYSIS_FAILED' }],
      ['mission.failed', { reasonCode: 'TASK_FAILED' }],
    ];
    const events = raw.map(([type, payload], index) => missionEventSchema.parse({
      id: `00000000-0000-4000-8000-${String(index + 100).padStart(12, '0')}`,
      missionId, sequence: String(index + 1), occurredAt: '2026-11-28T00:00:00.000Z', schemaVersion: 1, type, payload,
    }));
    const view = events.reduce(applyMissionEvent, initialMissionView);
    expect(view.status).toBe('failed');
    expect(view.failureCode).toBe('TASK_FAILED');
    expect(taskByKey(view, 'research')?.status).toBe('completed');
    expect(taskByKey(view, 'analysis')).toMatchObject({ status: 'failed', reasonCode: 'ANALYSIS_FAILED' });
    expect(paymentTotals(view)).toEqual({ confirmed: 0n, simulated: 100000n, pending: 0n });
    expect(view.artifacts).toHaveLength(1);
    // Replaying the same events again from scratch reaches the identical state.
    expect(events.reduce(applyMissionEvent, initialMissionView)).toEqual(view);
  });

  it('rejects unknown event types and malformed payloads', () => {
    const base = { id: '00000000-0000-4000-8000-000000000009', missionId: '00000000-0000-4000-8000-000000000001',
      sequence: '1', occurredAt: '2026-11-28T00:00:00.000Z', schemaVersion: 1 };
    expect(() => missionEventSchema.parse({ ...base, type: 'payment.teleported', payload: {} })).toThrow();
    expect(() => missionEventSchema.parse({ ...base, type: 'payment.submitted', payload: { intentId: 'i', signature: 'not-base58!' } })).toThrow();
  });
});

describe('report citations', () => {
  const report = {
    mode: 'fixture' as const, executiveSummary: 'Summary', competitors: [], opportunities: [{ text: 'x', sourceIds: ['S1'] }],
    recommendations: [{ text: 'y', basis: 'suggestion' as const, sourceIds: [] }], limitations: [],
    sources: [{ id: 'S1', url: 'https://example.com/a', title: 'A' }], narrationScript: 'A narration script that is long enough.',
  };
  it('accepts citations that exist and labeled suggestions', () => {
    expect(assertReportCitations(report)).toBe(report);
  });
  it('rejects invented source IDs and uncited source claims', () => {
    expect(() => assertReportCitations({ ...report, opportunities: [{ text: 'x', sourceIds: ['S4'] }] })).toThrow('S4');
    expect(() => assertReportCitations({ ...report, recommendations: [{ text: 'y', basis: 'source', sourceIds: [] }] })).toThrow();
  });
});

describe('parseMissionPlan', () => {
  it('accepts a bounded dependency chain', () => {
    expect(parseMissionPlan({ tasks: [task('research'), task('analysis', ['research'])] }).tasks).toHaveLength(2);
  });

  it('rejects cycles and missing dependencies before execution', () => {
    expect(() => parseMissionPlan({ tasks: [task('a', ['b']), task('b', ['a'])] })).toThrow('Cyclic');
    expect(() => parseMissionPlan({ tasks: [task('a', ['missing'])] })).toThrow('Unknown');
  });

  it('enforces the plan size and depth limits', () => {
    expect(() => parseMissionPlan({ tasks: Array.from({ length: 7 }, (_, i) => task(String(i))) })).toThrow();
    expect(() => parseMissionPlan({ tasks: [task('a'), task('b', ['a']), task('c', ['b']), task('d', ['c'])] })).toThrow('depth');
  });
});
