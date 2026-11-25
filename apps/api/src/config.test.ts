import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';

describe('loadConfig', () => {
  it('defaults to devnet fixture mode without paid credentials', () => {
    expect(loadConfig({})).toMatchObject({
      APP_MODE: 'fixture', PAYMENT_MODE: 'fixture', SOLANA_NETWORK: 'devnet',
    });
  });

  it('refuses mainnet and live mode with fixture payments', () => {
    expect(() => loadConfig({ SOLANA_NETWORK: 'mainnet' })).toThrow();
    expect(() => loadConfig({ APP_MODE: 'live', PAYMENT_MODE: 'fixture' })).toThrow('Live mode');
  });
});
