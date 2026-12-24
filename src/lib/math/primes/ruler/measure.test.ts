import { describe, expect, it } from 'vitest';
import { END, factors, isPrime } from '../numbers';
import { BEST, COMB_END, FULL, MAX, TEETH, TOTAL, count, hit, lit, tooth, verdict } from './measure';

const lengths = Array.from({ length: MAX }, (_, i) => i + 1);
const even = lengths.filter((l) => l % 2 === 0);

describe('尺', () => {
  it('RESEARCH.md 給的總分重算一次', () => {
    expect([2, 4, 6, 12, 18, 24, 30].map((l) => TOTAL[l])).toEqual([862, 862, 1749, 1713, 1759, 1764, 2359]);
  });
  it('一路推到底和總分一樣，中途也對', () => {
    for (const l of [1, 2, 6, 7, 30]) expect(count(l, END)).toBe(TOTAL[l]);
    expect([3, 4, 5, 11, 17].map((n) => count(2, n))).toEqual([1, 1, 2, 3, 4]);
  });
  it('兩頭都要在路上', () => {
    const last = [...Array(END).keys()].reverse().find((n) => isPrime(n))!;
    expect(hit(last, 2)).toBe(false);
    expect(hit(END - 1, 2)).toBe(false);
  });
  it('單數長最多一分，而且那一分一定是 2', () => {
    for (const l of lengths.filter((n) => n % 2)) {
      expect(TOTAL[l]).toBe(isPrime(2 + l) ? 1 : 0);
      expect(count(l, 2)).toBe(TOTAL[l]);
    }
  });
  it('6 的倍數每一座都比其他的高，30 最高', () => {
    const tall = even.filter((l) => l % 6 === 0).map((l) => TOTAL[l]!), rest = even.filter((l) => l % 6).map((l) => TOTAL[l]!);
    expect(Math.min(...tall)).toBeGreaterThan(1.4 * Math.max(...rest));
    expect(BEST).toBe(TOTAL[30]);
    expect(tall.filter((t) => t === BEST)).toHaveLength(1);
  });
  it('評語裡的比例站得住腳', () => {
    const ratio = (l: number) => TOTAL[l]! / TOTAL[2]!;
    for (const l of even) {
      const say = verdict(l);
      if (say.includes('兩倍')) expect(Math.abs(ratio(l) - 2)).toBeLessThan(0.08);
      if (say.includes('三分之一')) expect(Math.abs(ratio(l) - 4 / 3)).toBeLessThan(0.02);
      if (say.includes('多一點點')) expect(ratio(l)).toBeGreaterThan(1.03);
      else if (say.includes('多一點')) expect(ratio(l)).toBeGreaterThan(1.15);
      if (say.includes('差不多')) expect(Math.abs(ratio(l) - 1)).toBeLessThan(0.14);
    }
  });
});

describe('梳子', () => {
  it('199 起十盞全亮，第十一根齒踩空', () => {
    expect(lit(FULL)).toBe(TEETH);
    expect(tooth(FULL, 9)).toBe(2089);
    expect(factors(tooth(FULL, 10))).toEqual([11, 11, 19]);
  });
  it('整條路只有這裡全亮', () => {
    const full: number[] = [];
    for (let n = 1; n <= COMB_END; n++) if (lit(n) === TEETH) full.push(n);
    expect(full).toEqual([FULL]);
  });
});
