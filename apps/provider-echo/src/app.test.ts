import { describe, expect, it } from 'vitest';
import { audioResultSchema } from '@agentverse/contracts';
import { fixtureAudio } from './app.js';

describe('fixture audio', () => {
  it('never pretends to have generated audio', () => {
    const result = audioResultSchema.parse(fixtureAudio('A short narration script for the founder.'));
    expect(result).toMatchObject({ mode: 'fixture', audio: null });
    expect(result.note).toMatch(/no audio was generated/);
  });
});
