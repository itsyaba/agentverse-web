import { formatBaseUnits } from '@agentverse/contracts/money';

export function money(baseUnits: string | bigint, decimals: number): string {
  return formatBaseUnits(baseUnits, decimals);
}

export function shortSig(value: string): string {
  return value.length > 16 ? `${value.slice(0, 6)}…${value.slice(-6)}` : value;
}

export function time(value: string | null): string {
  if (!value) return '—';
  return new Date(value).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

/** Only http(s) links are rendered as anchors; anything else is shown as text. */
export function safeHref(value: string): string | null {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch {
    return null;
  }
}

/** Short asset label. The configured devnet USDC mint reads as USDC; anything else as a test token. */
export function assetLabel(mint: string): string {
  if (mint === '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU') return 'devnet USDC';
  if (mint === 'fixture-credit') return 'fixture credits';
  return 'devnet test token';
}
