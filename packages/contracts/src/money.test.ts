import { describe, expect, it } from 'vitest';
import { formatBaseUnits, parseDecimalAmount } from './money.js';

describe('money', () => {
  it('converts decimals to base units exactly', () => {
    expect(parseDecimalAmount('0.10', 6)).toBe(100000n);
    expect(parseDecimalAmount('5', 6)).toBe(5000000n);
    expect(parseDecimalAmount('0.000001', 6)).toBe(1n);
    expect(parseDecimalAmount('1', 0)).toBe(1n);
  });

  it('rejects malformed or over-precise amounts', () => {
    for (const bad of ['', '-1', '01', '1.', '.5', '1e3', '0.0000001', 'NaN']) {
      expect(() => parseDecimalAmount(bad, 6), bad).toThrow();
    }
  });

  it('formats base units without trailing zeros', () => {
    expect(formatBaseUnits('100000', 6)).toBe('0.1');
    expect(formatBaseUnits(5000000n, 6)).toBe('5');
    expect(formatBaseUnits('1', 6)).toBe('0.000001');
    expect(formatBaseUnits('0', 6)).toBe('0');
  });
});
