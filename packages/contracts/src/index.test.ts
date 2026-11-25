import { describe, expect, it } from 'vitest';
import { parseMissionPlan } from './index.js';

const task = (id: string, dependsOn: string[] = []) => ({
  id, capability: 'research', input: {}, dependsOn,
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
