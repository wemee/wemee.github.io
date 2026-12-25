import { describe, expect, it } from 'vitest';
import { PAUSE, divide, faro, fresh, isFresh, order, period, seconds, type Mode } from './faro';
import { isPrime } from '../../numbers/prime';

/** 真的一次一次洗到回來 */
function count(n: number, mode: Mode): number {
  let deck = faro(fresh(n), mode), k = 1;
  for (; !isFresh(deck); k++) deck = faro(deck, mode);
  return k;
}

describe('洗牌', () => {
  it('外洗頂牌不動，內洗頂牌換到第二張', () => {
    expect(faro(fresh(6), 'out')).toEqual([0, 3, 1, 4, 2, 5]);
    expect(faro(fresh(6), 'in')).toEqual([3, 0, 4, 1, 5, 2]);
  });

  it('52 張：外洗 8 次，內洗 52 次', () => {
    expect(count(52, 'out')).toBe(8);
    expect(count(52, 'in')).toBe(52);
  });

  it('內洗各種張數', () => {
    for (const [n, k] of [[50, 8], [52, 52], [54, 20], [58, 58], [60, 60], [30, 5], [28, 28], [36, 36], [62, 6]] as const) expect(count(n, 'in')).toBe(k);
  });

  it('公式和真的洗一樣；洗滿 n 次的，n + 1 一定是質數', () => {
    for (let n = 2; n <= 62; n += 2) {
      expect(period(n, 'in')).toBe(count(n, 'in'));
      expect(period(n, 'out')).toBe(count(n, 'out'));
      if (period(n, 'in') === n) expect(isPrime(BigInt(n + 1))).toBe('sure');
    }
    expect(period(30, 'in')).toBeLessThan(30);
    expect(isPrime(31n)).toBe('sure');
  });

  it('內洗時頂牌的位置每次乘 2（除以 53 取餘數），第 26 次整副倒過來', () => {
    let deck = fresh(52);
    const seen = [1];
    for (let k = 1; k <= 26; k++) {
      deck = faro(deck, 'in');
      seen.push(deck.indexOf(0) + 1);
      if (k === 26) expect(deck).toEqual(fresh(52).reverse());
    }
    expect(seen.slice(0, 10)).toEqual([1, 2, 4, 8, 16, 32, 11, 22, 44, 35]);
  });

  it('連洗 52 次全程 8 秒內', () => {
    let total = PAUSE;
    for (let k = 1; k <= 52; k++) total += seconds(k, 52);
    expect(total).toBeLessThanOrEqual(8);
  });
});

describe('1 ÷ p', () => {
  it('1/7 和它的倍數是同六個數字轉圈', () => {
    const word = (k: number) => divide(k, 7).digits.join('');
    expect([1, 2, 3, 4, 5, 6].map(word)).toEqual(['142857', '285714', '428571', '571428', '714285', '857142']);
    expect(142857 * 7).toBe(999999);
  });

  it('各個質數繞幾格', () => {
    for (const [p, k] of [[7, 6], [11, 2], [13, 6], [17, 16], [19, 18], [23, 22], [29, 28], [37, 3], [41, 5], [53, 13]] as const) {
      expect(divide(1, p).digits.length).toBe(k);
      expect(order(10, p)).toBe(k);
    }
  });
});
