import { describe, expect, it } from 'vitest';
import { countDivisors, divisors, euclid, gcd, gcdAll, ladder, lcm, lcmAll, shares } from './arith';
import { factor } from './prime';

/** 照定義一個一個試，拿來對答案 */
const slowGcd = (ns: number[]) => {
  for (let d = Math.min(...ns); ; d--) if (ns.every((n) => n % d === 0)) return d;
};
const slowLcm = (ns: number[]) => {
  for (let m = Math.max(...ns); ; m += Math.max(...ns)) if (ns.every((n) => m % n === 0)) return m;
};

describe('最大公因數、最小公倍數', () => {
  it('1～60 的每一對都和照定義找的一樣', () => {
    for (let a = 1; a <= 60; a++)
      for (let b = a; b <= 60; b++) {
        expect(Number(gcd(BigInt(a), BigInt(b)))).toBe(slowGcd([a, b]));
        expect(Number(lcm(BigInt(a), BigInt(b)))).toBe(slowLcm([a, b]));
      }
  });
  it('三個數', () => {
    for (const ns of [[12, 18, 30], [4, 6, 8], [7, 11, 13], [6, 10, 15], [2, 4, 3]]) {
      const big = ns.map(BigInt);
      expect(Number(gcdAll(big))).toBe(slowGcd(ns));
      expect(Number(lcmAll(big))).toBe(slowLcm(ns));
    }
    // a × b ÷ 最大公因數對三個數不成立：6 × 10 × 15 ÷ 1 = 900，真正的是 30
    expect(lcmAll([6n, 10n, 15n])).toBe(30n);
  });
  it('0、負數、只有一個', () => {
    expect(gcd(0n, 12n)).toBe(12n);
    expect(gcd(0n, 0n)).toBe(0n);
    expect(lcm(0n, 5n)).toBe(0n);
    expect(lcm(0n, 0n)).toBe(0n);
    expect(gcd(-12n, 18n)).toBe(6n);
    expect(lcm(-4n, 6n)).toBe(12n);
    expect(gcdAll([-8n])).toBe(8n);
    expect(lcmAll([-8n])).toBe(8n);
  });
  it('大數不會走樣', () => {
    const g = 10n ** 40n + 7n;
    expect(gcd(g * 1000003n, g * 1000033n)).toBe(g);
    expect(lcm(g * 1000003n, g * 1000033n)).toBe(g * 1000003n * 1000033n);
  });
});

describe('輾轉相除', () => {
  it('1920 和 1080：1080、840、240、120', () => {
    const steps = euclid(1920n, 1080n);
    expect(steps.map((s) => Number(s.small))).toEqual([1080, 840, 240, 120]);
    expect(steps.map((s) => Number(s.times))).toEqual([1, 1, 3, 2]);
    for (const s of steps) expect(s.big).toBe(s.small * s.times + s.rest);
    expect(euclid(1080n, 1920n)).toEqual(steps);
  });
});

describe('短除法', () => {
  const check = (ns: bigint[]) => {
    const { rows, last } = ladder(ns);
    const common = rows.filter((r) => r.common).reduce((p, r) => p * r.by, 1n);
    const all = rows.reduce((p, r) => p * r.by, 1n) * last.reduce((p, n) => p * n, 1n);
    expect(common).toBe(gcdAll(ns));
    expect(all).toBe(lcmAll(ns));
    // 每一列至少除得盡兩個，最後一排兩兩互質
    for (const r of rows) expect(r.nums.filter((n) => n % r.by === 0n).length).toBeGreaterThanOrEqual(2);
    for (let i = 0; i < last.length; i++) for (let j = i + 1; j < last.length; j++) expect(gcd(last[i], last[j])).toBe(1n);
    return { rows, last };
  };
  it('左邊共同的乘起來是最大公因數，全部乘起來是最小公倍數', () => {
    for (let a = 1n; a <= 40n; a++) for (let b = 1n; b <= 40n; b++) check([a, b]);
    for (let a = 1n; a <= 18n; a++) for (let b = a; b <= 18n; b++) for (let c = b; c <= 18n; c++) check([a, b, c]);
    check([12n, 18n, 30n, 42n, 1n]);
  });
  it('12、18、30 寫出來和課本一樣', () => {
    const { rows, last } = check([12n, 18n, 30n]);
    expect(rows.map((r) => [Number(r.by), r.common])).toEqual([[2, true], [3, true]]);
    expect(last).toEqual([2n, 3n, 5n]);
  });
  it('一樣的質數太多次就合併，太大拆不動的就整個拿來除', () => {
    expect(check([2n ** 20n, 2n ** 22n * 3n]).rows).toHaveLength(1);
    const p = 10n ** 30n + 57n;
    check([p * 4n, p * 6n, p * 9n]);
    check([p * p, p, 7n]);
    check([p * p * 5n, p, p * p * p, 35n]);
  });
});

describe('每個質數誰有幾份', () => {
  const check = (ns: bigint[]) => {
    const list = shares(ns.map((n) => factor(n)));
    expect(list.reduce((p, s) => p * s.prime ** BigInt(s.least), 1n)).toBe(gcdAll(ns));
    expect(list.reduce((p, s) => p * s.prime ** BigInt(s.most), 1n)).toBe(lcmAll(ns));
    // 說是誰出的，就真的是它：剛好除得盡那麼多份
    for (const s of list) {
      const whole = s.prime ** BigInt(s.most);
      expect(ns[s.by] % whole === 0n && ns[s.by] % (whole * s.prime) !== 0n).toBe(true);
    }
    return list;
  };
  it('最少的乘起來是最大公因數，最多的乘起來是最小公倍數', () => {
    for (let a = 1n; a <= 9n; a++) for (let b = 1n; b <= 9n; b++) for (let c = b; c <= 9n; c++) check([a, b, c]);
    check(Array.from({ length: 60 }, (_, i) => BigInt(i + 1) * 123456n));
  });
  it('貼 12、24⋯⋯360 三十個：2 出最多的是 192', () => {
    const list = check(Array.from({ length: 30 }, (_, i) => BigInt(i + 1) * 12n));
    expect(list[0]).toEqual({ prime: 2n, least: 2, most: 6, by: 15 });
    expect(list.filter((s) => s.least).map((s) => Number(s.prime))).toEqual([2, 3]);
  });
});

describe('因數', () => {
  it('360 有 24 個，從小到大，兩頭相乘都是 360', () => {
    const f = factor(360n);
    const d = divisors(f);
    expect(countDivisors(f)).toBe(24n);
    expect(d).toHaveLength(24);
    d.forEach((x, i) => expect(x * d[23 - i]).toBe(360n));
  });
  it('1～300 和一個一個試的一樣', () => {
    for (let n = 1; n <= 300; n++) {
      const want: number[] = [];
      for (let d = 1; d <= n; d++) if (n % d === 0) want.push(d);
      expect(divisors(factor(BigInt(n))).map(Number)).toEqual(want);
    }
  });
});
