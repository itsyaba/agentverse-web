import { describe, expect, it } from 'vitest';
import { researchResultSchema } from '@agentverse/contracts';
import { fixtureResearch } from './app.js';

describe('fixture research', () => {
  it('is schema-valid and clearly labeled as simulated', () => {
    const result = researchResultSchema.parse(fixtureResearch('Coffee delivery in Addis Ababa', 5));
    expect(result.mode).toBe('fixture');
    expect(result.sources.length).toBeLessThanOrEqual(3);
    for (const source of result.sources) {
      expect(new URL(source.url).hostname).toBe('example.com');
      expect(source.title).toMatch(/fixture/);
    }
    expect(result.limitations.join(' ')).toMatch(/not evidence/);
  });
});
