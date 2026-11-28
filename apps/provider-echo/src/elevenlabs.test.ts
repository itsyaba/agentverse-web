import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { audioResultSchema } from '@agentverse/contracts';
import { AUDIO_BUCKET, synthesizeAudio } from './elevenlabs.js';

const mp3 = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(16_000, 1)]);
const voice = { apiKey: 'xi-test', voiceId: 'Voice1234' };
const script = 'Here is your sixty second briefing about coffee delivery in Addis Ababa.';

function fakeServices(tts: () => Response, storageStatus = 200) {
  const calls: Array<{ url: string; headers: Headers; body: unknown }> = [];
  const fetchImpl: typeof fetch = async (url, init) => {
    calls.push({ url: String(url), headers: new Headers(init?.headers), body: init?.body });
    if (String(url).includes('/v1/text-to-speech/')) return tts();
    return new Response('{}', { status: storageStatus });
  };
  return { fetchImpl, calls };
}

describe('synthesizeAudio (mocked HTTP)', () => {
  it('requests MP3 from ElevenLabs and uploads it privately under the purchase key', async () => {
    const { fetchImpl, calls } = fakeServices(() => new Response(mp3, { headers: { 'content-type': 'audio/mpeg' } }));
    const result = audioResultSchema.parse(await synthesizeAudio({
      script, purchaseKey: 'ABC-123-def', voice, storage: { supabaseUrl: 'http://sb.test', serviceRoleKey: 'srk' }, fetchImpl,
    }));
    expect(calls[0]!.url).toBe('https://api.elevenlabs.io/v1/text-to-speech/Voice1234?output_format=mp3_44100_128');
    expect(calls[0]!.headers.get('xi-api-key')).toBe('xi-test');
    expect(calls[1]!.url).toBe(`http://sb.test/storage/v1/object/${AUDIO_BUCKET}/echo/abc-123-def.mp3`);
    expect(result).toMatchObject({ mode: 'live', characters: script.length, audio: { mimeType: 'audio/mpeg', bytes: mp3.length, storagePath: 'echo/abc-123-def.mp3' } });
    expect(result.audio!.durationSeconds).toBe(1);
  });

  it('refuses non-MP3 bodies, upstream errors and storage failures without faking audio', async () => {
    const storage = { supabaseUrl: 'http://sb.test', serviceRoleKey: 'srk' };
    await expect(synthesizeAudio({ script, purchaseKey: 'k1234567', voice, storage, fetchImpl: fakeServices(() => Response.json({ detail: 'x' })).fetchImpl }))
      .rejects.toMatchObject({ code: 'AUDIO_BAD_RESPONSE' });
    await expect(synthesizeAudio({ script, purchaseKey: 'k1234567', voice, storage, fetchImpl: fakeServices(() => new Response('', { status: 401 })).fetchImpl }))
      .rejects.toMatchObject({ code: 'AUDIO_UNAVAILABLE' });
    await expect(synthesizeAudio({ script, purchaseKey: 'k1234567', voice, storage, fetchImpl: fakeServices(() => new Response(mp3), 500).fetchImpl }))
      .rejects.toMatchObject({ code: 'AUDIO_STORAGE_FAILED' });
    await expect(synthesizeAudio({ script: 'x'.repeat(2501), purchaseKey: 'k1234567', voice, storage }))
      .rejects.toMatchObject({ code: 'AUDIO_SCRIPT_TOO_LONG' });
  });
});

const env = process.env;
describe.skipIf(!(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY))('synthesizeAudio (local Supabase Storage)', () => {
  it('stores the MP3 in the private bucket: readable with the service key, not anonymously', async () => {
    const purchaseKey = randomUUID();
    const ttsOnly: typeof fetch = async (url, init) =>
      String(url).includes('elevenlabs') ? new Response(mp3) : fetch(url, init);
    const result = await synthesizeAudio({
      script, purchaseKey, voice, storage: { supabaseUrl: env.SUPABASE_URL!, serviceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY! }, fetchImpl: ttsOnly,
    });
    const objectUrl = `${env.SUPABASE_URL}/storage/v1/object/${AUDIO_BUCKET}/${result.audio!.storagePath}`;
    const asService = await fetch(objectUrl, { headers: { authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, apikey: env.SUPABASE_SERVICE_ROLE_KEY! } });
    expect(asService.status).toBe(200);
    expect(Buffer.from(await asService.arrayBuffer()).equals(mp3)).toBe(true);
    const publicUrl = `${env.SUPABASE_URL}/storage/v1/object/public/${AUDIO_BUCKET}/${result.audio!.storagePath}`;
    expect((await fetch(publicUrl)).ok).toBe(false);
    const anon = await fetch(objectUrl, { headers: { authorization: `Bearer ${env.SUPABASE_ANON_KEY}`, apikey: env.SUPABASE_ANON_KEY! } });
    expect(anon.ok).toBe(false);
  });
});
