import { describe, expect, it } from 'vitest';
import { worksByArea } from '@/data/works';
import { Plot } from '../paper/plot';
import { FIGURES, autoK } from './mount';
import { convolve, layers, lcg, mul, project, squares } from './maths';

/** 把畫的時候用到的數字全部收進 seen 的假 canvas（jsdom 沒有真的） */
const spy = (seen: number[]) =>
  new Proxy({}, {
    get: (_t, k) => k === 'globalAlpha' ? 1 : (...a: unknown[]) => {
      seen.push(...a.filter((v): v is number => typeof v === 'number'));
      return k === 'createRadialGradient' ? { addColorStop() {} } : { data: [] };
    },
    set: (_t, _k, v) => (typeof v === 'number' && seen.push(v), true),
  }) as CanvasRenderingContext2D;
HTMLCanvasElement.prototype.getContext = (() => spy([])) as never;

describe('22 格小圖', () => {
  const lessons = worksByArea('math').map((w) => w.id).filter((id) => !['linalg', 'calculus', 'probstat'].includes(id));
  it('每一件數學作品都有自己的小圖，沒有多的', () => {
    expect(Object.keys(FIGURES).sort()).toEqual(lessons.sort());
  });
  it.each(Object.entries(FIGURES))('%s：從頭到尾都畫得出來，座標沒有 NaN', (_, figure) => {
    const seen: number[] = [];
    const p = new Plot(spy(seen)).fit(400, 240, figure.view);
    for (const k of [0, 0.21, 0.5, 0.83, 1]) {
      p.begin();
      figure.draw(p, k, figure.rest?.(k) ?? [0, 0]);
    }
    expect(seen.length).toBeGreaterThan(50);
    expect(seen.every(Number.isFinite)).toBe(true);
  });
  it('自動播放永遠在 0～1', () => {
    for (const f of Object.values(FIGURES)) for (let t = 0; t < 60; t += 0.37) expect(autoK(f, t)).toSatisfy((k: number) => k >= 0 && k <= 1);
  });
});

describe('小圖裡的數學', () => {
  it('投影的誤差垂直於那條線', () => {
    const [v, d] = [[1.3, 2.2], [2, 0.7]] as const;
    const s = project(v, d);
    expect((v[0] - s[0]) * d[0] + (v[1] - s[1]) * d[1]).toBeCloseTo(0, 12);
  });
  it('[2 1; 1 2] 在 45° 方向放大 3 倍', () => {
    expect(mul([2, 1, 1, 2], [1, 1])).toEqual([3, 3]);
    expect(mul([2, 1, 1, 2], [1, -1])).toEqual([1, -1]);
  });
  it('一層一層疊回去會變回原來的圖，而且越疊越像', () => {
    const n = 8;
    const r = lcg(3);
    const m = Float64Array.from({ length: n * n }, () => r());
    const sum = new Float64Array(n * n);
    let before = Infinity;
    for (const layer of layers(m, n, n)) {
      layer.forEach((v, i) => (sum[i] += v));
      const error = Math.hypot(...m.map((v, i) => v - sum[i]));
      expect(error).toBeLessThan(before + 1e-9);
      before = error;
    }
    expect(before).toBeLessThan(1e-3);
  });
  it('卷積之後機率還是加起來 1，平均相加', () => {
    const d = convolve([0.2, 0.8], [0.5, 0, 0.5]);
    expect(d.reduce((a, b) => a + b)).toBeCloseTo(1, 12);
    expect(d.reduce((a, b, i) => a + b * i, 0)).toBeCloseTo(0.8 + 1, 12);
  });
  it('用正方形鋪滿 20×12，最後一塊的邊長就是最大公因數', () => {
    const s = squares(20, 12);
    expect(s.at(-1)![2]).toBe(4);
    expect(s.reduce((a, [, , e]) => a + e * e, 0)).toBe(240);
  });
});
