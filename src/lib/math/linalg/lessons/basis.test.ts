import { describe, expect, it } from 'vitest';
import type { Pt } from '../../paper/pen';
import { ASK, comb, isFlat, isSquare, LINE, lined, MINE, ROW, sameSpot, settle, SLIPS, snap, START, TELL, toHers, toMine, type Basis } from './basis';

describe('兩張格子互相翻譯', () => {
  it('翻過去再翻回來還是同一個點', () => {
    for (const b of [...SLIPS, ASK, TELL, START])
      for (let x = -3; x <= 3; x += 0.7) for (let y = -3; y <= 3; y += 0.9) expect(sameSpot(toMine(b, toHers(b, [x, y])!), [x, y], 1e-9)).toBe(true);
  });

  it('正交又是單位長時，她的座標就是兩個影子；斜的就不是', () => {
    const t = 0.7;
    const b: Basis = { b1: [Math.cos(t), Math.sin(t)], b2: [-Math.sin(t), Math.cos(t)] };
    const v: Pt = [2.3, -1.1];
    const dot = (a: Pt) => v[0] * a[0] + v[1] * a[1];
    const [x, y] = toHers(b, v)!;
    expect(isSquare(b)).toBe(true);
    expect([x, y]).toEqual([expect.closeTo(dot(b.b1), 10), expect.closeTo(dot(b.b2), 10)]);
    const skew: Basis = { b1: b.b1, b2: [0, 1] };
    expect(isSquare(skew)).toBe(false);
    expect(Math.abs(toHers(skew, v)![0] - dot(skew.b1))).toBeGreaterThan(0.3);
  });

  it('兩枝箭頭疊在同一條線上，她就說不出來', () => {
    expect(isFlat({ b1: [2, 1], b2: [-4, -2] })).toBe(true);
    expect(toHers({ b1: [2, 1], b2: [1, 0.5] }, [1, 1])).toBeNull();
    expect(isFlat(START)).toBe(false);
  });
});

describe('紙條與題目', () => {
  /** 手機看得到的範圍，桌機比它寬 */
  const onPaper = ([x, y]: Pt) => x >= -2.6 && x <= 4.2 && y >= -1.1 && y <= 5.2;

  it('照自己的格子數一定撲空；糖、轉彎的地方、撲空的地方都在紙上', () => {
    for (const s of [...SLIPS, ASK]) {
      const candy = toMine(s, s.says);
      expect(sameSpot(candy, s.says)).toBe(false);
      for (const p of [candy, s.says, toMine(s, [s.says[0], 0]), s.b1, s.b2]) expect(onPaper(p)).toBe(true);
    }
  });

  it('第二題：寫成自己的數字，她會走到紙上另一個地方', () => {
    const candy = toMine(TELL, TELL.says);
    const lost = toMine(TELL, candy);
    expect(sameSpot(lost, candy)).toBe(false);
    for (const p of [candy, lost, toMine(TELL, [candy[0], 0]), toMine(TELL, [TELL.says[0], 0]), TELL.b1, TELL.b2]) expect(onPaper(p)).toBe(true);
    expect(candy.every(Number.isInteger)).toBe(true);
  });

  it('第三題：一開始不成立；箭頭順著糖擺就成立，和另一枝指哪裡無關；擠扁的不算', () => {
    expect(lined(START)).toBe(false);
    expect(lined({ b1: LINE, b2: START.b2 })).toBe(true);
    expect(lined({ b1: [-1, -0.5], b2: [0.4, -1.5] })).toBe(true);
    // 擺反了：變成第一個數字全是 0
    expect(lined({ b1: START.b1, b2: LINE })).toBe(false);
    expect(lined({ b1: LINE, b2: [1, 0.5] })).toBe(false);
    expect(lined({ b1: START.b1, b2: LINE }, 0)).toBe(true);
    expect(comb([1.93, 1.03]).map((k) => +(k / comb([1.93, 1.03])[1]).toFixed(9))).toEqual([2, 1]);
    expect(comb([1, 1])).toEqual([1, 1]);
    expect(ROW.every(onPaper)).toBe(true);
  });
});

describe('手感', () => {
  it('戳在格子點附近會吸過去，兩張格子都算；太遠就不吸', () => {
    expect(snap([1.9, 1.2], [MINE], 0.45)).toEqual([2, 1]);
    const skew: Basis = { b1: [1.5, 0.5], b2: [0, 1] };
    expect(snap([1.42, 0.55], [MINE, skew], 0.45)).toEqual([1.5, 0.5]);
    expect(snap([1.5, 1.5], [MINE], 0.45)).toEqual([1.5, 1.5]);
  });

  it('拉箭頭：靠近整數吸到整數，靠近直角吸到直角', () => {
    expect(settle([1.95, 1.04], [0, 1])).toEqual([2, 1]);
    const at = settle([-0.42, 1.3], [1.3, 0.4]);
    expect(at[0] * 1.3 + at[1] * 0.4).toBeCloseTo(0, 10);
  });
});
