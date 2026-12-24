import { describe, expect, it } from 'vitest';
import { END, isPrime } from '../numbers';
import { EVENS, FIRST, fewest, most, pairs, ways } from './goldbach';

describe('對摺', () => {
  it('100 摺起來是 6 組；沒摺的話上下各看一次，會亮 12 行', () => {
    expect(pairs(100)).toEqual([3, 11, 17, 29, 41, 47]);
    let columns = 0;
    for (let k = 1; k < 100; k++) if (isPrime(k) && isPrime(100 - k)) columns++;
    expect(columns).toBe(12);
  });
  it('剛好對半的只算一組', () => {
    expect(pairs(10)).toEqual([3, 5]);
    expect(pairs(4)).toEqual([2]);
  });
  it('查表和一盞一盞數的一樣', () => {
    for (let n = FIRST; n <= 2000; n++) expect(ways(n)).toBe(pairs(n).length);
    for (const n of [9998, 30030, 65536, END]) expect(ways(n)).toBe(pairs(n).length);
  });
  it('整條路 32,819 個偶數，沒有一個是 0 組', () => {
    expect(EVENS).toBe(32819);
    expect(fewest(FIRST, END)).toEqual({ n: 4, ways: 1 });
  });
  it('只剩 1 組的偶數只有 4、6、8、12', () => {
    const one: number[] = [];
    for (let n = FIRST; n <= END; n += 2) if (ways(n) === 1) one.push(n);
    expect(one).toEqual([4, 6, 8, 12]);
  });
  it('奇數只能靠 2：9＝2＋7，11 沒有', () => {
    expect(pairs(9)).toEqual([2]);
    expect(pairs(11)).toEqual([]);
  });
  it('越往右，最少的那個也越來越多', () => {
    const low = [100, 1000, 10000, 60000].map((n) => fewest(n, END).ways);
    for (let i = 1; i < low.length; i++) expect(low[i]).toBeGreaterThan(low[i - 1]!);
    expect(most(100)).toBe(9); // 90
  });
});
