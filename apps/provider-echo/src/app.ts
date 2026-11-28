import { audioRequestSchema, audioResultSchema, type AudioResult } from '@agentverse/contracts';
import type { Pool } from '@agentverse/db';
import { createProviderApp, type PaymentCheck } from '@agentverse/provider-kit';
import { synthesizeAudio, type ElevenLabsConfig, type StorageConfig } from './elevenlabs.js';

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
export function createEchoApp(options: {
  pool: Pool; internalToken: string; mode: 'fixture' | 'live'; providerId?: string;
  contentMode?: 'fixture' | 'live';
  verifyPayment?: (input: { purchaseKey: string; signature: string }) => Promise<PaymentCheck>; voice?: ElevenLabsConfig; storage?: StorageConfig; fetchImpl?: typeof fetch;
}) {
  const contentMode = options.contentMode ?? 'fixture';
  if (contentMode === 'live' && (!options.voice?.apiKey || !options.voice.voiceId || !options.storage?.serviceRoleKey)) {
    throw new Error('Live ECHO needs ELEVENLABS_API_KEY, ELEVENLABS_VOICE_ID, SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY');
  }
  return createProviderApp({
    contentMode,
    verifyPayment: options.verifyPayment,
    timeoutMs: 120_000,
    providerId: options.providerId ?? 'echo',
    capability: 'audio',
    path: '/v1/audio',
    mode: options.mode,
    pool: options.pool,
    internalToken: options.internalToken,
    requestSchema: audioRequestSchema,
    resultSchema: audioResultSchema,
    fulfill: async (input, { purchaseKey }) => {
      if (contentMode === 'fixture') return fixtureAudio(input.script);
      return synthesizeAudio({ script: input.script, purchaseKey, voice: options.voice!, storage: options.storage!, fetchImpl: options.fetchImpl });
    },
  });
}
