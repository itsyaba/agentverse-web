import { moneySchema, type Money } from '@agentverse/contracts';
import { z } from 'zod';

const identifier = z.string().min(1).max(120);

export const trustedOfferSchema = z.object({
  id: identifier,
  recipient: z.string().min(32).max(64),
  price: moneySchema,
  enabled: z.boolean(),
});

export const missionBudgetSchema = z.object({
  status: z.literal('running'),
  asset: moneySchema.omit({ baseUnits: true }),
  capBaseUnits: z.string().max(39).regex(/^(0|[1-9]\d*)$/),
  reservedBaseUnits: z.string().max(39).regex(/^(0|[1-9]\d*)$/),
  spentBaseUnits: z.string().max(39).regex(/^(0|[1-9]\d*)$/),
  autoPaymentLimitBaseUnits: z.string().max(39).regex(/^(0|[1-9]\d*)$/),
  remainingCalls: z.number().int().min(0),
  deadline: z.iso.datetime(),
});

export const providerTermsSchema = z.object({
  offerId: identifier,
  requestId: identifier,
  recipient: z.string().min(32).max(64),
  amount: moneySchema,
});

export type TrustedOffer = z.infer<typeof trustedOfferSchema>;
export type MissionBudget = z.infer<typeof missionBudgetSchema>;
export type ProviderTerms = z.infer<typeof providerTermsSchema>;

export type PreflightResult =
  | { kind: 'eligible_auto'; amountBaseUnits: string; offerId: string; requestId: string }
  | { kind: 'needs_approval'; amountBaseUnits: string; offerId: string; requestId: string };

export type PolicyCode =
  | 'OFFER_DISABLED' | 'REQUEST_MISMATCH' | 'TERMS_MISMATCH'
  | 'ASSET_MISMATCH' | 'ZERO_AMOUNT' | 'BUDGET_EXCEEDED'
  | 'CALL_LIMIT' | 'MISSION_EXPIRED';

export class PolicyError extends Error {
  constructor(public readonly code: PolicyCode) {
    super(code);
    this.name = 'PolicyError';
  }
}

function sameAsset(a: Pick<Money, 'network' | 'mint' | 'decimals'>, b: Pick<Money, 'network' | 'mint' | 'decimals'>): boolean {
  return a.network === b.network && a.mint === b.mint && a.decimals === b.decimals;
}

/**
 * Read-only policy check. It never reserves funds, signs or authorizes a payment.
 * The caller must recheck these terms inside the transaction that creates an
 * idempotent intent and atomically reserves its amount.
 */
export function preflightPurchase(input: {
  mission: unknown;
  offer: unknown;
  terms: unknown;
  expectedRequestId: string;
  now: Date;
}): PreflightResult {
  const mission = missionBudgetSchema.parse(input.mission);
  const offer = trustedOfferSchema.parse(input.offer);
  const terms = providerTermsSchema.parse(input.terms);

  if (!offer.enabled) throw new PolicyError('OFFER_DISABLED');
  if (terms.requestId !== input.expectedRequestId || terms.offerId !== offer.id) {
    throw new PolicyError('REQUEST_MISMATCH');
  }
  if (!sameAsset(terms.amount, offer.price) ||
      terms.amount.baseUnits !== offer.price.baseUnits ||
      terms.recipient !== offer.recipient) {
    throw new PolicyError('TERMS_MISMATCH');
  }
  if (!sameAsset(mission.asset, offer.price)) throw new PolicyError('ASSET_MISMATCH');
  const amount = BigInt(terms.amount.baseUnits);
  if (amount === BigInt(0)) throw new PolicyError('ZERO_AMOUNT');
  if (BigInt(mission.spentBaseUnits) + BigInt(mission.reservedBaseUnits) + amount > BigInt(mission.capBaseUnits)) {
    throw new PolicyError('BUDGET_EXCEEDED');
  }
  if (mission.remainingCalls === 0) throw new PolicyError('CALL_LIMIT');
  if (input.now.getTime() >= new Date(mission.deadline).getTime()) throw new PolicyError('MISSION_EXPIRED');

  return {
    kind: amount > BigInt(mission.autoPaymentLimitBaseUnits) ? 'needs_approval' : 'eligible_auto',
    amountBaseUnits: terms.amount.baseUnits,
    offerId: offer.id,
    requestId: terms.requestId,
  };
}
