import { createHash } from 'node:crypto';
import type { AudioResult } from '@agentverse/contracts';

/**
 * Live narration: ElevenLabs text-to-speech (`POST /v1/text-to-speech/{voice_id}`,
 * `xi-api-key` header) to a 128 kbps MP3, stored in a private Supabase Storage
 * bucket. Clients never receive a public URL; the API streams it after a tenant check.
 */
export type ElevenLabsConfig = { apiKey: string; voiceId: string; modelId?: string; baseUrl?: string; timeoutMs?: number };
export type StorageConfig = { supabaseUrl: string; serviceRoleKey: string; bucket?: string };

export const AUDIO_BUCKET = 'mission-audio';
const MAX_SCRIPT_CHARS = 2500;
const MAX_AUDIO_BYTES = 10 * 1024 * 1024;
const BITRATE = 128_000;

export class AudioError extends Error {
  constructor(public readonly code: 'AUDIO_UNAVAILABLE' | 'AUDIO_BAD_RESPONSE' | 'AUDIO_STORAGE_FAILED' | 'AUDIO_SCRIPT_TOO_LONG', message: string) {
    super(message);
    this.name = 'AudioError';
  }
}

export async function synthesizeAudio(input: {
  script: string; purchaseKey: string; voice: ElevenLabsConfig; storage: StorageConfig; fetchImpl?: typeof fetch;
}): Promise<AudioResult> {
  const doFetch = input.fetchImpl ?? fetch;
  if (input.script.length > MAX_SCRIPT_CHARS) throw new AudioError('AUDIO_SCRIPT_TOO_LONG', 'Script exceeds the character limit');
  if (!/^[A-Za-z0-9]{8,64}$/.test(input.voice.voiceId)) throw new AudioError('AUDIO_UNAVAILABLE', 'Invalid voice ID');
  const base = (input.voice.baseUrl ?? 'https://api.elevenlabs.io').replace(/\/+$/, '');

  let response: Response;
  try {
    response = await doFetch(`${base}/v1/text-to-speech/${input.voice.voiceId}?output_format=mp3_44100_128`, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(input.voice.timeoutMs ?? 90_000),
      headers: { 'content-type': 'application/json', accept: 'audio/mpeg', 'xi-api-key': input.voice.apiKey },
      body: JSON.stringify({ text: input.script, model_id: input.voice.modelId ?? 'eleven_multilingual_v2' }),
    });
  } catch (error) {
    throw new AudioError('AUDIO_UNAVAILABLE', error instanceof Error ? error.message : 'request failed');
  }
  if (!response.ok) throw new AudioError('AUDIO_UNAVAILABLE', `ElevenLabs HTTP ${response.status}`);
  const declared = Number(response.headers.get('content-length') ?? 0);
  if (declared > MAX_AUDIO_BYTES) throw new AudioError('AUDIO_BAD_RESPONSE', 'Audio too large');
  const audio = Buffer.from(await response.arrayBuffer());
  // An MP3 starts with an ID3 tag or an MPEG frame sync; reject anything else (e.g. a JSON error body).
  const isMp3 = audio.length > 3 && (audio.subarray(0, 3).toString('latin1') === 'ID3' || (audio[0] === 0xff && (audio[1]! & 0xe0) === 0xe0));
  if (!isMp3 || audio.length > MAX_AUDIO_BYTES) throw new AudioError('AUDIO_BAD_RESPONSE', 'Response is not a valid MP3');

  const bucket = input.storage.bucket ?? AUDIO_BUCKET;
  const storagePath = `echo/${input.purchaseKey.toLowerCase().replace(/[^a-z0-9_.-]/g, '-')}.mp3`;
  let upload: Response;
  try {
    upload = await doFetch(`${input.storage.supabaseUrl.replace(/\/+$/, '')}/storage/v1/object/${bucket}/${storagePath}`, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(30_000),
      headers: {
        authorization: `Bearer ${input.storage.serviceRoleKey}`,
        apikey: input.storage.serviceRoleKey,
        'content-type': 'audio/mpeg',
        // Same purchase key → same object; a retry overwrites identical content.
        'x-upsert': 'true',
      },
      body: audio,
    });
  } catch (error) {
    throw new AudioError('AUDIO_STORAGE_FAILED', error instanceof Error ? error.message : 'upload failed');
  }
  if (!upload.ok) throw new AudioError('AUDIO_STORAGE_FAILED', `Storage HTTP ${upload.status}`);

  return {
    mode: 'live',
    characters: input.script.length,
    audio: {
      storagePath,
      mimeType: 'audio/mpeg',
      bytes: audio.length,
      sha256: createHash('sha256').update(audio).digest('hex'),
      // Constant 128 kbps output, so size gives the duration.
      durationSeconds: Math.round((audio.length * 8 * 10) / BITRATE) / 10,
    },
  };
}
