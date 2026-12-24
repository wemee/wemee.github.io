import { describe, expect, it } from 'vitest';
import type { Pt } from '../paper/pen';
import {
  LEAST, LIMIT, after, apply, blend, cornersOf, det, extent, fromCorners, full, inFrame, morph, odds, pullSide, pullTip, sideOf, sizeOf, stretch, tipOf,
  type Affine, type Plant,
} from './ifs';
import { FERN, KINDS } from './plants';

/** 測試自己的骰子，不跟畫面用同一顆 */
const dice = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const near = (a: readonly number[], b: readonly number[], digits = 9) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], digits));

describe('Barnsley 的蕨', () => {
  it('四個框是書上的原版數字', () => {
    expect(FERN.maps).toEqual([
      [0, 0, 0, 0.16, 0, 0],
      [0.85, 0.04, -0.04, 0.85, 0, 1.6],
      [0.2, -0.26, 0.23, 0.22, 0, 1.6],
      [-0.15, 0.28, 0.26, 0.24, 0, 0.44],
    ]);
  });

  it('範圍是 x −2.182～2.656、y 0～9.998，擲骰子灑出來的也都在裡面', () => {
    const { x, y } = extent(FERN.maps);
    expect(x[0]).toBeCloseTo(-2.182, 1);
    expect(x[1]).toBeCloseTo(2.656, 2);
    expect(y[0]).toBeCloseTo(0, 6);
    expect(y[1]).toBeCloseTo(9.998, 2);
    const roll = dice(7);
    let at: Pt = [0, 0];
    let [left, right, top] = [0, 0, 0];
    for (let i = 0; i < 300_000; i++) {
      const r = roll();
      at = apply(FERN.maps[r < 0.01 ? 0 : r < 0.86 ? 1 : r < 0.93 ? 2 : 3], at);
      [left, right, top] = [Math.min(left, at[0]), Math.max(right, at[0]), Math.max(top, at[1])];
      if (at[0] < x[0] - 0.01 || at[0] > x[1] + 0.01 || at[1] < y[0] - 0.01 || at[1] > y[1] + 0.01) throw new Error(`跑出去了 ${at}`);
    }
    expect(left).toBeLessThan(-2.1);
    expect(right).toBeGreaterThan(2.6);
    expect(top).toBeGreaterThan(9.9);
  });

  it('莖的框壓扁成一條線，還是分得到點', () => {
    expect(det(FERN.maps[0])).toBe(0);
    const p = odds(FERN.maps);
    expect(p.reduce((s, v) => s + v, 0)).toBeCloseTo(1, 9);
    expect(Math.min(...p)).toBeGreaterThan(0.01);
    expect(p.indexOf(Math.max(...p))).toBe(1);
  });
});

describe('框和矩陣來回換算', () => {
  it.each(KINDS.map((k) => [k.name, k] as const))('%s：四個框都換得回原來的矩陣', (_, plant) => {
    for (const m of plant.maps) {
      const [o, right, , up] = cornersOf(m, plant.box);
      near(fromCorners(o, right, up, plant.box), m);
    }
  });
  it('右上角就是另外兩邊加起來，所以是平行四邊形', () => {
    for (const m of FERN.maps) {
      const [a, b, c, d] = cornersOf(m, FERN.box);
      near([a[0] + c[0], a[1] + c[1]], [b[0] + d[0], b[1] + d[1]]);
    }
  });
  it('葉子上的葉子：先 q 再 p，跟乘起來一次做完一樣', () => {
    const [, p, q] = FERN.maps;
    near(apply(after(p, q), [1.3, 4]), apply(p, apply(q, [1.3, 4])));
  });
  it('分得出點在框裡還是框外，鏡射過的框也行', () => {
    for (const m of FERN.maps.slice(1)) {
      const q = cornersOf(m, FERN.box);
      expect(inFrame(q, apply(m, [0, 5]))).toBe(true);
      expect(inFrame(q, apply(m, [0, 10.5]))).toBe(false);
    }
  });
});

describe('拉框', () => {
  it('最大奇異值：最長的方向真的變那麼多倍', () => {
    for (const m of KINDS.flatMap((k) => k.maps)) {
      let most = 0;
      for (let i = 0; i < 720; i++) {
        const t = (i * Math.PI) / 720;
        const [x, y] = [Math.cos(t), Math.sin(t)];
        most = Math.max(most, Math.hypot(m[0] * x + m[1] * y, m[2] * x + m[3] * y));
      }
      expect(stretch(m)).toBeCloseTo(most, 4);
    }
  });
  it('拉角：角跟著手、根不動、形狀不變，只有轉和放大', () => {
    for (const [k, m] of FERN.maps.entries()) {
      const root = apply(m, FERN.root);
      const to: Pt = [root[0] + 1.4, root[1] + 1.1];
      const n = pullTip(m, FERN, to);
      near(apply(n, tipOf(FERN)), to);
      near(apply(n, FERN.root), root);
      // 相似變換：最長最短的比例不變
      expect(det(n) * stretch(m) ** 2, `第 ${k} 個`).toBeCloseTo(det(m) * stretch(n) ** 2, 9);
    }
  });
  it('拉邊：只改第一欄，拉到另一邊就翻面', () => {
    const m = FERN.maps[2];
    const [sx, sy] = apply(m, sideOf(FERN, 2));
    const n = pullSide(m, FERN, 2, [sx + 0.3, sy + 0.2]);
    near(apply(n, sideOf(FERN, 2)), [sx + 0.3, sy + 0.2]);
    near([n[1], n[3]], [m[1], m[3]]);
    near(apply(n, FERN.root), apply(m, FERN.root));
    const mid = apply(m, [0, sideOf(FERN, 2)[1]]);
    expect(Math.sign(det(pullSide(m, FERN, 2, [2 * mid[0] - sx, 2 * mid[1] - sy])))).toBe(-Math.sign(det(m)));
  });
  it('莖拉得開：原來是一條線，拉了就有面積', () => {
    const [sx, sy] = apply(FERN.maps[0], sideOf(FERN, 0));
    expect(Math.abs(det(pullSide(FERN.maps[0], FERN, 0, [sx + 1, sy])))).toBeGreaterThan(0.05);
  });

  it('怎麼亂拉都比整株小，也不會小到不見，而且整株一直有大小', () => {
    const roll = dice(99);
    const any = (): Pt => [(roll() - 0.5) * 60, (roll() - 0.5) * 60];
    for (const kind of KINDS) {
      let plant: Plant = kind;
      for (let i = 0; i < 120; i++) {
        const k = Math.floor(roll() * 4);
        const m = plant.maps[k];
        const n = roll() < 0.5 ? pullTip(m, plant, any()) : pullSide(m, plant, k, any());
        expect(n.every(Number.isFinite)).toBe(true);
        expect(stretch(n)).toBeLessThanOrEqual(LIMIT + 1e-6);
        plant = { ...plant, maps: plant.maps.map((f, j) => (j === k ? n : f)) };
      }
      const size = sizeOf(extent(plant.maps));
      expect(Number.isFinite(size) && size > 0).toBe(true);
    }
  });
  it('拉太遠：停在上限，方向照樣跟著手', () => {
    const n = pullTip(FERN.maps[1], FERN, [100, 1.6]);
    expect(full(n)).toBe(true);
    expect(stretch(n)).toBeCloseTo(LIMIT, 6);
    expect(apply(n, tipOf(FERN))[1]).toBeCloseTo(1.6, 6);
  });
  it('縮太小：停在下限', () => {
    const m = FERN.maps[3];
    const [x, y] = apply(m, FERN.root);
    expect(stretch(pullTip(m, FERN, [x + 0.001, y]))).toBeCloseTo(LEAST, 6);
  });
});

describe('變成另一株', () => {
  it('頭尾就是那兩株', () => {
    for (const to of KINDS) {
      FERN.maps.forEach((m, i) => {
        near(blend(m, to.maps[i], 0, FERN.root, to.root), m);
        near(blend(m, to.maps[i], 1, FERN.root, to.root), to.maps[i]);
      });
      expect(morph(FERN, to, 1)).toBe(to);
    }
  });
  it('路上每一刻都比整株小', () => {
    const most = (maps: readonly Affine[]) => Math.max(...maps.map(stretch));
    for (const a of KINDS) for (const b of KINDS) for (let k = 0; k <= 1; k += 0.05)
      expect(most(morph(a, b, k).maps)).toBeLessThanOrEqual(Math.max(most(a.maps), most(b.maps)) + 1e-9);
  });
});
