import { describe, expect, it } from 'vitest';
import { sieve } from '../../numbers/prime';
import { DEAD, FOUR, GOAL, START, digits, ok, puzzle, steps, swap } from './lock';

describe('四個輪子', () => {
  it('1033 到 8179 最短 6 步，例子的每一步都只換一個數字', () => {
    expect(steps(GOAL).get(START)).toBe(6);
    const way = [1033, 1733, 3733, 3739, 3779, 8779, 8179];
    way.forEach((n, i) => {
      expect(ok(n)).toBe(true);
      if (i) expect(digits(n).filter((d, k) => d !== digits(way[i - 1]!)[k])).toHaveLength(1);
    });
  });
  it('1061 個全部連成一片，任兩個最多 8 步', () => {
    expect(FOUR).toHaveLength(1061);
    let far = 0;
    for (const p of FOUR) { const all = steps(p); expect(all.size).toBe(1061); far = Math.max(far, ...all.values()); }
    expect(far).toBe(8);
  });
  it('換一題都走得通', () => {
    for (let i = 0; i < 30; i++) { const { start, goal } = puzzle(); expect(steps(goal).get(start)).toBeGreaterThanOrEqual(4); }
  });
});

describe('轉不動的鎖', () => {
  /** 每一位的九種換法都不是質數。開頭換成 0 也算一種 */
  const dead = (n: number) => { const of = digits(n); return of.every((own, i) => [...Array(10).keys()].every((d) => d === own || !ok(swap(of, i, d)))); };
  it('294001 是質數，五十四種換法一個都不是', () => {
    expect(ok(DEAD)).toBe(true);
    expect(dead(DEAD)).toBe(true);
  });
  it('它是最小的，一百萬以內只有五個', () => {
    const lamp = new Uint8Array(1e6);
    for (const p of sieve(1e6 - 1)) lamp[p] = 1;
    const stuck = (n: number) => {
      for (let unit = 1; unit <= n; unit *= 10) {
        const rest = n - (Math.floor(n / unit) % 10) * unit;
        for (let d = 0; d < 10; d++) if (rest + d * unit !== n && lamp[rest + d * unit]) return false;
      }
      return true;
    };
    expect([...sieve(1e6 - 1)].filter(stuck)).toEqual([294001, 505447, 584141, 604171, 971767]);
  });
});
