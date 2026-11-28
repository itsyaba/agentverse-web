import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';

describe('loadConfig', () => {
  it('defaults to devnet fixture mode without paid credentials', () => {
    expect(loadConfig({})).toMatchObject({
      APP_MODE: 'fixture', PAYMENT_MODE: 'fixture', SOLANA_NETWORK: 'devnet',
      WEB_ORIGIN: ['http://localhost:3000'],
      missionAsset: { decimals: 6 },
    });
  });

  it('treats empty variables as unset', () => {
    expect(loadConfig({ DATABASE_URL: '', SUPABASE_URL: '' }).DATABASE_URL).toBeUndefined();
  });

  it('refuses mainnet, live mode with fixture payments, and live mode without an explicit asset', () => {
    expect(() => loadConfig({ SOLANA_NETWORK: 'mainnet' })).toThrow();
    expect(() => loadConfig({ APP_MODE: 'live', PAYMENT_MODE: 'fixture' })).toThrow('Live mode');
    expect(() => loadConfig({ APP_MODE: 'live', PAYMENT_MODE: 'x402' })).toThrow('SOLANA_TEST_MINT');
  });
});
