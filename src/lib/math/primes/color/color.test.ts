import { describe, expect, it } from 'vitest';
import { createRng } from '@/lib/kit';
import { END, isPrime } from '../numbers';
import { BACK, SECONDS, UPSET, WIDEST, posAt, score, teamOf } from './race';
import { LENGTH, deal, partsOf, shuffle, twins } from './rows';

describe('賽跑', () => {
  it('spec 的數字重算一次', () => {
    let leads = 0, ties = 0, widest = 0, at = 0;
    for (let n = 3; n <= END; n++) {
      if (!teamOf(n)) continue;
      const { diff } = score(n);
      if (diff > 0) { leads++; expect(n).toBe(UPSET); }
      if (diff === 0) ties++;
      if (Math.abs(diff) > widest) { widest = Math.abs(diff); at = n; }
    }
    expect([leads, ties, widest, at]).toEqual([1, 10, WIDEST, 50723]);
    expect(score(END)).toMatchObject({ one: 3264, three: 3291 });
    expect(score(UPSET).diff).toBe(1);
    expect(score(BACK).diff).toBe(0);
    expect(isPrime(BACK)).toBe(true);
  });
  it('跑法只往前，停在那一盞上夠久，最後到盡頭', () => {
    let before = 0, held = 0;
    for (let t = 0; t <= SECONDS + 0.1; t += 1 / 60) {
      const n = posAt(t);
      expect(n).toBeGreaterThanOrEqual(before);
      before = n;
      if (Math.floor(n) === UPSET) held += 1 / 60;
    }
    expect(before).toBe(END);
    expect(held).toBeGreaterThan(1.5);
    expect(SECONDS).toBeGreaterThanOrEqual(12);
    expect(SECONDS).toBeLessThanOrEqual(13);
  });
});

describe('哪一排是真的', () => {
  it('前一千盞同色相鄰 11.8%，前六千盞 13.2%', () => {
    const tails: number[] = [];
    for (let n = 2; tails.length < 6000; n++) {
      let prime = true;
      for (let d = 2; d * d <= n; d++) if (n % d === 0) { prime = false; break; }
      if (prime) tails.push(n % 10);
    }
    const rate = (k: number) => ((twins(tails.slice(0, k)).length / (k - 1)) * 100).toFixed(1);
    expect([rate(1000), rate(6000)]).toEqual(['11.8', '13.2']);
  });
  it('十萬以內相鄰兩數同色 50,033 次、異色 49,965 次', () => {
    const parts = new Uint8Array(100001);
    const least = new Uint32Array(100001);
    for (let i = 2; i <= 100000; i++) {
      if (!least[i]) for (let j = i; j <= 100000; j += i) least[j] ||= i;
      parts[i] = parts[i / least[i]!]! ^ 1;
    }
    let same = 0, other = 0;
    for (let n = 2; n < 100000; n++) if (parts[n] === parts[n + 1]) same++; else other++;
    expect([same, other]).toEqual([50033, 49965]);
    expect([12, 30, 49].map(partsOf)).toEqual([1, 1, 0]);
  });
  it('打亂的那排就是同一批燈，沒有偷挑', () => {
    const rng = createRng(7);
    const random = () => rng.next();
    let real = 0, fake = 0;
    for (let i = 0; i < 200; i++) {
      const r = deal('tail', random);
      const [a, b] = [r.rows[r.real], r.rows[1 - r.real]!];
      expect(a).toHaveLength(LENGTH);
      expect([...a].sort()).toEqual([...b].sort());
      real += twins(a).length;
      fake += twins(b).length;
    }
    expect(real / 200).toBeLessThan(10);
    expect(fake / 200).toBeGreaterThan(12);
    expect(shuffle([1, 2, 3], random).sort()).toEqual([1, 2, 3]);
  });
});
