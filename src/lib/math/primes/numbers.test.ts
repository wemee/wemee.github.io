import { describe, expect, it } from 'vitest';
import { END, factors, isPrime, lampBefore, primesUpTo, spell } from './numbers';

describe('路上的數', () => {
  it('1 不是質數，門牌上的都對', () => {
    expect([1, 2, 91, 561, 65537].map(isPrime)).toEqual([false, true, false, false, true]);
    expect(spell(91)).toBe('7 × 13');
    expect(factors(1)).toEqual([]);
  });
  it('整條路 6,556 盞；100 以內 25 盞', () => {
    expect(primesUpTo(END)).toBe(6556);
    expect(primesUpTo(100)).toBe(25);
  });
  it('拆開乘回去是自己，而且每一塊都是質數', () => {
    for (let n = 2; n < 3000; n++) {
      const f = factors(n);
      expect(f.reduce((a, b) => a * b)).toBe(n);
      expect(f.every(isPrime)).toBe(true);
      expect(isPrime(n)).toBe(f.length === 1);
    }
  });
  it('最近的一盞', () => expect([1, 2, 91, 126].map(lampBefore)).toEqual([1, 2, 89, 113]));
  it('走出路外要講，不要亂答', () => expect(() => isPrime(10 ** 6)).toThrow());
});
