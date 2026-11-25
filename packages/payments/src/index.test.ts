import { describe, expect, it } from 'vitest';
import { PolicyError, preflightPurchase } from './index.js';

const asset = { network: 'solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1', mint: 'devnet-test-mint', decimals: 6 };
const recipient = '11111111111111111111111111111111';
const mission = {
  status: 'running', asset, capBaseUnits: '5000000', reservedBaseUnits: '0',
  spentBaseUnits: '0', autoPaymentLimitBaseUnits: '100000', remainingCalls: 2,
  deadline: '2026-11-28T00:00:00.000Z',
};
const offer = { id: 'research-v1', recipient, price: { ...asset, baseUnits: '100000' }, enabled: true };
const terms = { offerId: offer.id, requestId: 'request-1', recipient, amount: offer.price };
const now = new Date('2026-11-27T00:00:00.000Z');
const base = { mission, offer, terms, expectedRequestId: 'request-1', now };

function code(run: () => unknown): string | undefined {
  try { run(); } catch (error) { return error instanceof PolicyError ? error.code : undefined; }
  return undefined;
}

describe('preflightPurchase', () => {
  it('allows the exact quote within the auto limit', () => {
    expect(preflightPurchase(base).kind).toBe('eligible_auto');
  });

  it('routes an above-threshold exact quote to approval', () => {
    const largerOffer = { ...offer, price: { ...offer.price, baseUnits: '200000' } };
    const result = preflightPurchase({ ...base, offer: largerOffer, terms: { ...terms, amount: largerOffer.price } });
    expect(result.kind).toBe('needs_approval');
  });

  it('rejects altered request, recipient, amount and asset terms', () => {
    expect(code(() => preflightPurchase({ ...base, terms: { ...terms, requestId: 'other' } }))).toBe('REQUEST_MISMATCH');
    expect(code(() => preflightPurchase({ ...base, terms: { ...terms, recipient: '22222222222222222222222222222222' } }))).toBe('TERMS_MISMATCH');
    expect(code(() => preflightPurchase({ ...base, terms: { ...terms, amount: { ...terms.amount, baseUnits: '200000' } } }))).toBe('TERMS_MISMATCH');
    expect(code(() => preflightPurchase({ ...base, mission: { ...mission, asset: { ...asset, mint: 'another-mint' } } }))).toBe('ASSET_MISMATCH');
  });

  it('rejects overspend, call exhaustion and expiry', () => {
    expect(code(() => preflightPurchase({ ...base, mission: { ...mission, reservedBaseUnits: '4950000' } }))).toBe('BUDGET_EXCEEDED');
    expect(code(() => preflightPurchase({ ...base, mission: { ...mission, remainingCalls: 0 } }))).toBe('CALL_LIMIT');
    expect(code(() => preflightPurchase({ ...base, now: new Date(mission.deadline) }))).toBe('MISSION_EXPIRED');
  });
});
