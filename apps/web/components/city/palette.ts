import type { BuildingState, PaymentVisualState, Plot } from '../../lib/city/model';

/** Identity accent per building, so state colors never have to identify the agent. */
export const IDENTITY_COLOR: Record<Plot, string> = { atlas: '#9945ff', scout: '#38bdf8', echo: '#f472b6', treasury: '#fbbf24' };

/** Scene colors follow the app tokens: cyan information, amber payments, mint success, rose failure. */
export const BUILDING_COLOR: Record<BuildingState, string> = {
  idle: '#3a4660', discovered: '#38bdf8', awaiting_payment: '#fbbf24', active: '#9945ff', done: '#14f195', failed: '#fb7185',
};
export const PAYMENT_COLOR: Record<PaymentVisualState, string> = {
  pending: '#fbbf24', approval: '#fbbf24', simulated: '#94a3b8', confirmed: '#ffd166', unknown: '#fb923c', failed: '#fb7185',
};
export const STATE_TEXT: Record<BuildingState, string> = {
  idle: 'idle', discovered: 'discovered', awaiting_payment: 'awaiting payment', active: 'working', done: 'done', failed: 'failed',
};
export const PAYMENT_TEXT: Record<PaymentVisualState, string> = {
  pending: 'pending', approval: 'needs approval', simulated: 'simulated', confirmed: 'confirmed', unknown: 'unknown', failed: 'failed',
};
