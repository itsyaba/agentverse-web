/** Exact decimal <-> integer base-unit conversion. Never uses floating point. */

const decimalPattern = /^(0|[1-9]\d{0,17})(?:\.(\d{1,18}))?$/;

export function parseDecimalAmount(value: string, decimals: number): bigint {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 18) throw new Error('Invalid decimals');
  const match = decimalPattern.exec(value.trim());
  if (!match) throw new Error('Invalid decimal amount');
  const whole = match[1]!;
  const fraction = match[2] ?? '';
  if (fraction.length > decimals) throw new Error(`Amount has more than ${decimals} decimal places`);
  return BigInt(whole + fraction.padEnd(decimals, '0'));
}

export function formatBaseUnits(baseUnits: string | bigint, decimals: number): string {
  const value = BigInt(baseUnits);
  if (value < 0n) throw new Error('Negative amount');
  if (decimals === 0) return value.toString();
  const text = value.toString().padStart(decimals + 1, '0');
  const whole = text.slice(0, -decimals);
  const fraction = text.slice(-decimals).replace(/0+$/, '');
  return fraction ? `${whole}.${fraction}` : whole;
}
