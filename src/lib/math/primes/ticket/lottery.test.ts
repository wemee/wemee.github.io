import { describe, expect, it } from 'vitest';
import { recordOf } from '@/data/unsolved';
import { lucasLehmer } from '../../numbers/checks';
import { bit, cellAt, comma, DECK, digits, FIRST, fullFrom, KNOWN, lit, MOST, name, pack, quick, refuse, rowsOf, split, stepAt, TOP, WINS, wrap, years } from './lottery';

const last = (p: number) => { let s = 0n; for (const x of lucasLehmer(p)) s = x; return s; };

describe('機器裡的牌', () => {
  it('209 張，中的 13 張；加上示範的 127 是 210 張裡 14 張', () => {
    expect([DECK.length, WINS]).toEqual([209, 13]);
    expect(DECK).not.toContain(FIRST);
  });
  it('每一張真的跑過：名單、小因數、棋盤三邊對得起來', () => {
    let board = 0;
    for (const p of DECK) {
      const q = quick(p), wins = last(p) === 0n;
      expect(wins).toBe((KNOWN as readonly number[]).includes(p));
      if (q) { expect(wins).toBe(false); expect((2n ** BigInt(p) - 1n) % BigInt(q)).toBe(0n); }
      else if (!wins) board++;
    }
    // 輸的有一半以上要走完棋盤才知道
    expect(board).toBeGreaterThan(100);
  });
  it('自己填的 4423 真的會中', () => { expect(quick(4423)).toBeNull(); expect(last(4423)).toBe(0n); expect(digits(4423)).toBe(1332); });
});

describe('牌上寫的字', () => {
  it('幾位數：127 是 39 位，世界紀錄對得上', () => {
    const r = recordOf('prime');
    expect([3, 7, 127, 521, 1279].map(digits)).toEqual([1, 3, 39, 157, 386]);
    expect(digits(r.p!)).toBe(r.digits);
    for (const p of DECK) expect(digits(p)).toBe(String(2n ** BigInt(p) - 1n).length);
  });
  it('名單 52 個，由小到大，最後一個就是紀錄', () => {
    expect(KNOWN).toHaveLength(52);
    expect([...KNOWN].sort((a, b) => a - b)).toEqual([...KNOWN]);
    expect(KNOWN.at(-1)).toBe(recordOf('prime').p);
    expect(KNOWN.indexOf(FIRST)).toBe(11);
    expect(MOST).toBeGreaterThan(44497);
    expect(TOP).toBeGreaterThan(1279);
  });
  it('拆法', () => {
    expect(quick(11)).toBe(23);
    expect(split(11, 23)).toBe('2047 ＝ 23 × 89');
    expect(split(29, 233)).toBe('536870911 ＝ 233 × 1103 × 2089');
    expect(split(397, 2383)).toBe('');
    expect(name(127)).toBe('2¹²⁷ − 1');
    expect(comma(136279839)).toBe('136,279,839');
  });
  it('自己填的：不是質數的不收，而且講得出為什麼', () => {
    expect([3, 127, 4423, 44497].map(refuse)).toEqual([null, null, null, null]);
    expect(refuse(9)).toBe('9 不是質數，機器不收：2⁹ − 1 一定可以被 7 分掉。');
    expect(refuse(49729)).toContain('2²²³ − 1 分掉'); // 223²
    for (const p of [NaN, 0, 2, 1.5, MOST + 1]) expect(refuse(p)).toContain('3 到 50,000');
    for (const [p, a] of [[4, 2], [9, 3], [91, 7], [561, 3], [1001, 7]] as const) expect((2n ** BigInt(p) - 1n) % (2n ** BigInt(a) - 1n)).toBe(0n);
  });
});

describe('棋盤', () => {
  it('一格一個 bit', () => {
    const row = pack(0b1011001n, 7);
    expect(Array.from({ length: 7 }, (_, i) => Number(bit(row, i))).join('')).toBe('1011001');
    expect(lit(row)).toBe(4);
    const big = last(131), full = pack(big, 131);
    expect(Array.from({ length: 131 }, (_, i) => Number(bit(full, i))).join('')).toBe(big.toString(2).padStart(131, '0'));
    expect(lit(pack(0n, 4423))).toBe(0);
  });
  it('127 剛好 126 列，走 125 步；畫不下時頭尾都在', () => {
    expect(rowsOf(127, 256)).toBe(126);
    expect(stepAt(125, 126, 127)).toBe(125);
    for (const p of [3, 7, 521, 44497]) {
      const n = rowsOf(p, 256);
      expect([stepAt(0, n, p), stepAt(n - 1, n, p)]).toEqual([0, p - 2]);
      const steps = Array.from({ length: n }, (_, i) => stepAt(i, n, p));
      expect(new Set(steps).size).toBe(n);
    }
    expect(cellAt(255, 256, 1279)).toBeLessThan(1279);
  });
  it('最下面那一排不管幾格都排得完，不超出去', () => {
    for (const [w, h] of [[390, 36], [1280, 44], [320, 36]] as const) for (const p of [3, 7, 127, 131, 521, 1279, 4423, 44497]) {
      const { cols, lines, cw, ch } = wrap(p, w, h);
      expect(cols * lines).toBeGreaterThanOrEqual(p);
      expect(cols * cw).toBeLessThanOrEqual(w + 0.01);
      expect(lines * ch).toBeLessThanOrEqual(h + 0.01);
    }
  });
  it('一步一秒的話，紀錄那張要四年多', () => { expect(years(recordOf('prime').p!, 1000)).toBeCloseTo(4.32, 2); });
  it('走到填滿之前，每一步位數加倍', () => {
    for (const p of [127, 521, 4423]) {
      const seen = [...lucasLehmer(p)].map((s) => s.toString(2).length), k = fullFrom(p);
      expect(seen[k - 2]).toBeLessThan(p);
      expect(seen[k]).toBeGreaterThan(p - 12);
    }
    expect(fullFrom(recordOf('prime').p!)).toBe(28);
  });
});
