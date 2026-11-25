import { describe, expect, it } from 'vitest';
import { applyMissionEvent, initialMissionView, missionEventSchema, parseMissionPlan } from './index.js';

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
    expect(started.status).toBe('running');
    expect(applyMissionEvent(started, event('1', 'mission.started'))).toBe(started);
    expect(applyMissionEvent(started, event('2', 'mission.completed')).status).toBe('completed');
  });

  it('surfaces sequence gaps without inventing missing state', () => {
    const view = applyMissionEvent(initialMissionView, event('2', 'mission.completed'));
    expect(view.sequenceGap).toBe(true);
    expect(view.status).toBe('draft');
    expect(view.lastSequence).toBe('0');
  });

  it('keeps simulated purchases separate from real payment proposals', () => {
    const simulated = missionEventSchema.parse({
      id: '00000000-0000-4000-8000-000000000003',
      missionId: '00000000-0000-4000-8000-000000000001',
      sequence: '1',
      occurredAt: '2026-11-25T00:00:00.000Z',
      schemaVersion: 1,
      type: 'payment.simulated',
      payload: {
        fixtureId: 'sample',
        amount: {
          network: 'solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1',
          mint: 'fixture-credit',
          decimals: 2,
          baseUnits: '10',
        },
      },
    });
    const view = applyMissionEvent(initialMissionView, simulated);
    expect(view.simulatedPayments).toEqual(['sample']);
    expect(view.proposedPayments).toEqual([]);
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
