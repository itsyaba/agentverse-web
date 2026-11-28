import { audioRequestSchema, audioResultSchema, type AudioResult } from '@agentverse/contracts';
import type { Pool } from '@agentverse/db';
import { createProviderApp } from '@agentverse/provider-kit';

/** Fixture audio: reports that no audio exists instead of returning a fake file. */
export function fixtureAudio(script: string): AudioResult {
  return {
    mode: 'fixture',
    characters: script.length,
    audio: null,
    note: 'Fixture mode: no audio was generated. Configure ElevenLabs for a playable briefing.',
  };
}

/** `providerId` defaults to the registry slug; tests may run a separate instance under another slug. */
export function createEchoApp(options: { pool: Pool; internalToken: string; mode: 'fixture' | 'live'; providerId?: string }) {
  return createProviderApp({
    providerId: options.providerId ?? 'echo',
    capability: 'audio',
    path: '/v1/audio',
    mode: options.mode,
    pool: options.pool,
    internalToken: options.internalToken,
    requestSchema: audioRequestSchema,
    resultSchema: audioResultSchema,
    fulfill: async (input) => {
      if (options.mode !== 'fixture') throw new Error('Live audio is not configured');
      return fixtureAudio(input.script);
    },
  });
}
