import { describe, expect, it } from 'vitest';
import { createRng } from '@/lib/kit/rng';
import { FRAME, heldPose, legible, odds, poseAt, resultOf, rotate, simulate, streakOdds, throwBlocks, throwsUntilStreak, upness, type Area, type Result } from './blocks';

const AREAS: Record<string, Area> = {
  桌機: { x0: -1.7, x1: 1.7, z0: 0.7, z1: 1.9 },
  手機: { x0: -1.2, x1: 1.2, z0: 0.8, z1: 2.4 },
};
const from = heldPose([0, 0.6, 1.7]);

/** 二項分布的 4 個標準差：種子固定，不會時好時壞 */
const near = (count: number, n: number, p: number) =>
  expect(Math.abs(count / n - p)).toBeLessThan(4 * Math.sqrt((p * (1 - p)) / n));

describe('機率', () => {
  it('一平一凸是聖筊、兩平是笑筊、兩凸是陰筊', () => {
    expect(resultOf(true, false)).toBe('sheng');
    expect(resultOf(false, true)).toBe('sheng');
    expect(resultOf(true, true)).toBe('xiao');
    expect(resultOf(false, false)).toBe('yin');
  });

  it('公正的筊：聖 1/2、笑 1/4、陰 1/4', () => {
    expect(odds(0.5)).toEqual({ sheng: 0.5, xiao: 0.25, yin: 0.25 });
  });

  it('不管筊多歪，三種加起來都是 1，聖筊最多一半', () => {
    for (let p = 0; p <= 1.0001; p += 0.01) {
      const o = odds(p);
      expect(o.sheng + o.xiao + o.yin).toBeCloseTo(1, 10);
      expect(o.sheng).toBeLessThanOrEqual(0.5 + 1e-12);
    }
    // 台中縣第 47 屆科展：1000 次裡凸面朝上 529 次
    expect(odds(1 - 0.529).sheng).toBeCloseTo(0.4983, 4);
    expect(odds(0.4).sheng).toBeCloseTo(0.48, 10);
  });

  it('凹到第一個聖筊平均 2 次，連三個平均 14 次（公式和實際擲一致）', () => {
    expect(throwsUntilStreak(0.5, 1)).toBe(2);
    expect(throwsUntilStreak(0.5, 3)).toBe(14);
    const rng = createRng(47);
    let total = 0;
    const games = 20000;
    for (let i = 0; i < games; i++) {
      let streak = 0;
      while (streak < 3) {
        total++;
        streak = resultOf(rng.chance(0.5), rng.chance(0.5)) === 'sheng' ? streak + 1 : 0;
      }
    }
    expect(total / games).toBeGreaterThan(13.6);
    expect(total / games).toBeLessThan(14.4);
  });
});

describe('擲筊', () => {
  for (const [name, area] of Object.entries(AREAS)) {
    it(`${name}：地上看到的就是抽到的，而且比例正確`, () => {
      const rng = createRng(20261224);
      const count: Record<Result, number> = { sheng: 0, xiao: 0, yin: 0 };
      const n = 120;
      let outside = 0;
      for (let i = 0; i < n; i++) {
        const t = throwBlocks({ rng, from, area, flick: { x: rng.range(-1, 1), up: rng.range(0, 1), z: rng.range(-1, 1) } });
        count[t.result]++;
        const ends = t.flights.map((f) => f.frames[f.frames.length - 1]);
        // 畫面：從最後的姿勢直接看哪一面朝上，不看程式自己記的
        expect(resultOf(upness(ends[0].q) > 0, upness(ends[1].q) > 0)).toBe(t.result);
        for (const e of ends) {
          expect(Math.abs(upness(e.q))).toBeGreaterThan(0.8); // 躺平，不是立著
          expect(e.p[1]).toBeLessThan(0.16);
          expect(legible(e)).toBe(true); // 平面朝上的，從前面看得到平面
          if (e.p[0] < area.x0 || e.p[0] > area.x1 || e.p[2] < area.z0 || e.p[2] > area.z1) outside++;
        }
        expect(t.seconds).toBeLessThan(4.6);
      }
      expect(outside).toBe(0);
      near(count.sheng, n, 0.5);
      near(count.xiao, n, 0.25);
      near(count.yin, n, 0.25);
    }, 60_000);
  }

  it('抽籤本身是公平的（四萬次）', () => {
    const rng = createRng(3);
    const n = 40_000;
    let sheng = 0, xiao = 0;
    for (let i = 0; i < n; i++) {
      const r = resultOf(rng.chance(0.5), rng.chance(0.5));
      if (r === 'sheng') sheng++;
      if (r === 'xiao') xiao++;
    }
    near(sheng, n, 0.5);
    near(xiao, n, 0.25);
  });

  it('只靠物理的話不會剛好各半，所以才要先抽好', () => {
    const rng = createRng(11);
    let flat = 0, settled = 0;
    for (let i = 0; i < 800; i++) {
      const f = simulate(from[i % 2], [rng.range(-1, 1), rng.range(4.6, 6.8), rng.range(-0.5, 0.5)], [rng.gauss(0, 9), rng.gauss(0, 4.5), rng.gauss(0, 9)]);
      if (!f.settled) continue;
      settled++;
      if (f.flatUp) flat++;
    }
    expect(settled).toBeGreaterThan(780);
    expect(flat / settled).toBeGreaterThan(0.52);
    expect(flat / settled).toBeLessThan(0.7);
  }, 60_000);

  it('模擬不會穿過地面，也不會憑空變快', () => {
    const rng = createRng(8);
    let lowest = 1;
    let fastest = 0;
    for (let i = 0; i < 30; i++) {
      const t = throwBlocks({ rng, from, area: AREAS.桌機 });
      for (const f of t.flights) {
        for (let k = 1; k < f.frames.length; k++) {
          const [a, b] = [f.frames[k - 1].p, f.frames[k].p];
          lowest = Math.min(lowest, b[1]);
          fastest = Math.max(fastest, Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / FRAME);
        }
        expect(f.hits.length).toBeGreaterThan(0);
        const mid = poseAt(f, 0.4).q;
        expect(Math.hypot(...mid)).toBeCloseTo(1, 6);
        expect(rotate(mid, [0, 1, 0]).every(Number.isFinite)).toBe(true);
      }
    }
    expect(lowest).toBeGreaterThan(0.03);
    expect(fastest).toBeLessThan(12);
  }, 60_000);
});

describe('湊到連三個聖筊要幾次', () => {
  const odds3 = streakOdds(0.5, 3, 600);
  it('前幾次可以用手算：第 3 次 1/8，第 4 到 6 次各 1/16', () => {
    expect(odds3.slice(0, 6)).toEqual([0, 0, 1 / 8, 1 / 16, 1 / 16, 1 / 16]);
  });
  it('全部加起來是 1，平均和公式一樣是 14', () => {
    expect(odds3.reduce((a, b) => a + b)).toBeCloseTo(1, 10);
    expect(odds3.reduce((a, b, i) => a + b * (i + 1), 0)).toBeCloseTo(throwsUntilStreak(0.5, 3), 8);
  });
});
