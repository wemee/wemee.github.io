import { describe, expect, it } from 'vitest';
import { isPrime } from '../numbers';
import { LAMPS, NEXT_SIEVER, SIEVERS, closedBy, closes, litAfter, litAfterSieve, pace, touched, touchedMore, visitors, whereabouts } from './rules';

const primes = Array.from({ length: LAMPS }, (_, i) => i + 1).filter(isPrime);
const squares = [1, 4, 9, 16, 25, 36, 49, 64, 81, 100];

describe('一百個人輪流碰開關', () => {
  it('照順序真的一盞一盞切，結果和公式一樣', () => {
    const on = new Array<boolean>(LAMPS + 1).fill(false);
    const times = new Array<number>(LAMPS + 1).fill(0);
    for (let k = 1; k <= LAMPS; k++) {
      for (let n = k; n <= LAMPS; n += k) { on[n] = !on[n]; times[n]!++; }
      expect(litAfter(k)).toEqual(on.flatMap((v, n) => (v ? [n] : [])));
    }
    for (let n = 1; n <= LAMPS; n++) expect(visitors(n)).toHaveLength(times[n]!);
  });

  it('最後亮著的是平方數，沒有一盞是質數', () => {
    expect(litAfter(LAMPS)).toEqual(squares);
    expect(squares.some(isPrime)).toBe(false);
  });

  it('剛好碰兩次的 25 盞就是質數，只碰一次的只有第 1 盞', () => {
    expect(touched(2)).toEqual(primes);
    expect(primes).toHaveLength(25);
    for (const p of primes) expect(visitors(p)).toEqual([1, p]);
    expect(touched(1)).toEqual([1]);
  });

  it('畫面上說的其他幾句', () => {
    expect(touched(3)).toEqual([4, 9, 25, 49]); // 質數自己乘自己
    expect(touchedMore(4)).toHaveLength(70);
    expect(touchedMore(12)).toEqual([60, 72, 84, 90, 96]);
    expect(touchedMore(13)).toEqual([]);
    expect(litAfter(1)).toHaveLength(100);
  });
});

describe('換個派法：只關不開', () => {
  it('2、3、5、7 走完就剩下全部的質數，少派一個都不行', () => {
    expect(litAfterSieve(SIEVERS)).toEqual(primes);
    for (const k of SIEVERS) expect(litAfterSieve(SIEVERS.filter((x) => x !== k)).length).toBeGreaterThan(25);
  });

  it('四個人各關掉 49、16、6、3 盞，11 號一盞都關不到', () => {
    const left = [...SIEVERS, NEXT_SIEVER].map((_, i, all) => litAfterSieve(all.slice(0, i)).length - litAfterSieve(all.slice(0, i + 1)).length);
    expect(left).toEqual([49, 16, 6, 3, 0]);
    expect([49, 77, 91].map((n) => closedBy(n, SIEVERS))).toEqual([7, 7, 7]);
    expect(NEXT_SIEVER ** 2).toBeGreaterThan(LAMPS);
  });

  it('不關自己那盞', () => {
    for (const k of SIEVERS) { expect(closes(k, k)).toBe(false); expect(closes(k, 2 * k)).toBe(true); }
  });
});

describe('走路的節奏', () => {
  it('每一站都碰到，前三步看得清楚，3 秒內走完', () => {
    for (let k = 1; k <= LAMPS; k++) {
      const stops = pace(k);
      expect(stops).toHaveLength(Math.floor(LAMPS / k));
      if (stops.length > 2) expect(stops[2]! - stops[1]!).toBeGreaterThan(0.2);
      expect(stops.at(-1)!).toBeLessThan(3.2);
    }
  });

  it('到站的那一刻正好踩在燈底下，而且只往前走', () => {
    for (const k of [1, 7, 60]) {
      const stops = pace(k);
      stops.forEach((t, i) => expect(whereabouts(k, stops, t).pos).toBeCloseTo((i + 1) * k));
      let last = 0;
      for (let t = 0; t < 4; t += 0.05) { const { pos } = whereabouts(k, stops, t); expect(pos).toBeGreaterThanOrEqual(last); last = pos; }
    }
  });
});
