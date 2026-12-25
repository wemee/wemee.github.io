import { describe, expect, it } from 'vitest';
import { FRUITS, HEADS, KINDS, LEAVES, LONGEST, ROWS, Snake, split } from './species';
import { factors } from '../numbers';

/** 不用頁面那支檢驗，自己除一遍 */
const plain = (n: number) => { for (let d = 2; d * d <= n; d++) if (n % d === 0) return false; return n > 1; };

describe('從尾巴砍掉每一截都還是質數的數', () => {
  it('一共 83 個，各長度 4、9、14、16、15、12、8、5', () => {
    expect(KINDS.size).toBe(83);
    expect(ROWS).toEqual([4, 9, 14, 16, 15, 12, 8, 5]);
    expect(LEAVES).toBe(27);
    for (const n of KINDS.keys()) for (let m = n; m; m = Math.floor(m / 10)) expect(plain(m)).toBe(true);
  });
  it('8 節的五條，後面接 0 到 9 全部死', () => {
    const last = [...KINDS.values()].filter((k) => k.len === LONGEST).map((k) => k.n).sort((a, b) => a - b);
    expect(last).toEqual([23399339, 29399999, 37337999, 59393339, 73939133]);
    for (const n of last) for (let d = 0; d < 10; d++) expect(plain(n * 10 + d)).toBe(false);
  });
  it('沒有漏掉能吃的', () => {
    for (const { n, kids } of KINDS.values()) expect(kids).toEqual(FRUITS.map((d) => n * 10 + d).filter(plain));
  });
  it('四顆頭都走得到第 8 節', () => {
    for (const h of HEADS) expect([...KINDS.values()].some((k) => k.len === LONGEST && String(k.n)[0] === String(h))).toBe(true);
  });
  it('拆出最小的因數', () => {
    expect(split(7397)).toEqual([13, 569]);
    expect(split(7391)[0]).toBe(factors(7391)[0]);
  });
});

const grown = (s: string) => { const k = new Snake(); for (const d of s) expect(k.bite(Number(d)).ok).toBe(true); return k; };

describe('餵蛇', () => {
  it('吃對長一節，吃錯連原本的尾巴也掉一節，只剩一節就不掉', () => {
    const s = grown('739');
    expect(s.bite(7)).toMatchObject({ n: 7397, ok: false, by: [13, 569], drop: true });
    expect(s.n).toBe(73);
    expect(s.taste(9)).toBe('good');
    const one = grown('7');
    expect(one.bite(7)).toMatchObject({ ok: false, drop: false });
    expect(one.n).toBe(7);
  });
  it('學到偶數和 5 之後，那幾顆就不再長出來', () => {
    const s = grown('739');
    expect(s.bite(4).rule).toBe('even');
    expect([2, 4, 6, 8].map((d) => s.taste(d))).toEqual(['gone', 'gone', 'gone', 'gone']);
    expect(s.bite(5).rule).toBe('five');
    s.again();
    expect(HEADS.every((d) => s.can(d))).toBe(true);
  });
  it('死路咬一口就知道，退回最近還有路的地方', () => {
    const s = grown('739397');
    expect(s.bite(1)).toMatchObject({ ok: false, drop: false, end: 'stuck' });
    expect(FRUITS.some((d) => s.can(d))).toBe(false);
    expect(s.retreat()).toEqual([7]);
    expect(s.n).toBe(73939);
    expect(s.taste(7)).toBe('done');
  });
  it('第 8 節要自己咬兩口才說是盡頭', () => {
    const s = grown('73939133');
    expect(s.bite(1).end).toBeUndefined();
    expect(s.n).toBe(73939133);
    expect(s.finished).toBe(false);
    expect(s.bite(9).end).toBe('top');
    expect(FRUITS.some((d) => s.can(d))).toBe(false);
    s.again();
    expect(s.n).toBe(0);
    expect(s.can(7)).toBe(true);
  });
  it('聞一聞只會指出不能吃的，聞到死路就直接知道', () => {
    const s = grown('739');
    for (let i = 0; i < 3; i++) expect([1, 7, 9]).toContain(s.sniff().d);
    expect(s.noses).toBe(0);
    expect(s.taste(3)).toBe('fresh');
    expect(grown('7331').sniff()).toEqual({ d: 0, end: 'stuck' });
    expect(grown('73939133').sniff().end).toBe('top');
  });
  it('會聞的人比亂點的人快很多，而且都走得到', () => {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const run = (nose: boolean) => {
      const s = grown('739');
      let bites = 0;
      while (s.len < LONGEST) {
        const list = [1, 3, 7, 9, 2, 5].filter((d) => s.can(d) && (!s.n || (d !== 2 && d !== 5)));
        if (nose && s.n && s.noses && list.every((d) => s.taste(d) === 'fresh')) {
          const { d, end } = s.sniff(random);
          if (end) s.retreat();
          if (d || end) continue;
        }
        bites++;
        if (s.bite(list[Math.floor(random() * list.length)]!).end) s.retreat();
        if (bites > 500) throw new Error('走不到');
      }
      return bites;
    };
    const mid = (nose: boolean) => Array.from({ length: 200 }, () => run(nose)).sort((a, b) => a - b)[100]!;
    const smart = mid(true), wild = mid(false);
    expect(smart).toBeLessThan(26);
    expect(wild).toBeGreaterThan(smart * 1.6);
  });
});
