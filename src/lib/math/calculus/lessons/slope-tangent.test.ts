import { describe, expect, it } from 'vitest';
import { CAT, EARS, FLATS, ZOOM_MAX, furRise, settled, sides, view } from './slope-tangent';
import { SPECIMENS, Trace } from './slope-pen';

const XS = Array.from({ length: 84 }, (_, i) => -4.3 + i * 0.1);

describe('貓的輪廓', () => {
  it('寫死的導數和差商一致', () => {
    for (const x of XS) {
      if (Math.abs(x - EARS.sharp) < 0.01 || Math.abs(x - EARS.round) < 0.05) continue;
      expect(CAT.slope(x)).toBeCloseTo((CAT.f(x + 1e-5) - CAT.f(x - 1e-5)) / 2e-5, 5);
    }
  });
  it('rise 就是 f(x+v)−f(x)：v 不小的時候兩種算法一樣', () => {
    for (const x of XS) for (const v of [0.7, 0.03, -0.4]) expect(CAT.rise(x, v)).toBeCloseTo(CAT.f(x + v) - CAT.f(x), 12);
  });
  it('放大一千萬倍沒有假的鋸齒：鏡片裡每一段的斜率都是同一個', () => {
    let naive = 0;
    for (const x of [-2.42, 0.95, 2, 3.6]) {
      const m = CAT.slope(x);
      for (let u = -1.4; u < 1.4; u += 0.01) {
        const step = (view({ x, zoom: ZOOM_MAX, fur: 0 }, u + 0.01) - view({ x, zoom: ZOOM_MAX, fur: 0 }, u)) / 0.01;
        expect(step).toBeCloseTo(m, 4);
        naive = Math.max(naive, Math.abs(((CAT.f(x + (u + 0.01) / 1e12) - CAT.f(x + u / 1e12)) * 1e12) / 0.01 - m));
      }
    }
    // 直接相減的話，倍率再高一點就整片都是假的
    expect(naive).toBeGreaterThan(0.005);
  });
});

describe('放大會不會變直', () => {
  const h = (zoom: number) => 1 / zoom;
  it('平滑的地方：每放大 10 倍，左右兩邊的差就剩十分之一，空格一定填得滿', () => {
    for (const x of [...FLATS, -2.42, 0.95, -0.75]) {
      const gap = (zoom: number) => {
        const { left, right } = sides({ x, zoom, fur: 0 }, h(zoom));
        return Math.abs(left - right);
      };
      expect(gap(1e5)).toBeLessThan(gap(1e4) * 0.11 + 1e-9);
      expect(settled({ x, zoom: 1e6, fur: 0 }, h(1e6))).toBe(4);
    }
  });
  it('填進去的位數只會變多，不會改口', () => {
    for (const x of [-2.42, 0.95, 3.6]) {
      let last = -1;
      for (let z = 0; z <= 7; z += 0.1) {
        const n = settled({ x, zoom: 10 ** z, fur: 0 }, h(10 ** z));
        if (z > 1) expect(n).toBeGreaterThanOrEqual(last);
        last = n;
      }
    }
  });
  it('圓的耳朵：100 倍還看得出彎，一百萬倍就直了', () => {
    const at = (zoom: number) => sides({ x: EARS.round, zoom, fur: 0 }, h(zoom));
    expect(at(100).left - at(100).right).toBeGreaterThan(0.5);
    expect(Math.abs(at(1e6).left - at(1e6).right)).toBeLessThan(0.001);
    expect(settled({ x: EARS.round, zoom: ZOOM_MAX, fur: 0 }, h(ZOOM_MAX))).toBe(4);
  });
  it('尖的耳朵：放一千萬倍，左右還是差 4，永遠沒有斜率', () => {
    expect(CAT.slope(EARS.sharp)).toBeNaN();
    for (const zoom of [100, 1e4, ZOOM_MAX]) {
      const { left, right } = sides({ x: EARS.sharp, zoom, fur: 0 }, h(zoom));
      expect(left - right).toBeGreaterThan(3.9);
      expect(settled({ x: EARS.sharp, zoom, fur: 0 }, h(zoom))).toBe(-1);
    }
  });
  it('兩隻耳朵在 ×1 看起來一樣：耳尖附近左右平均差不到 0.03，紙上不到 3px', () => {
    const shape = (c: number, v: number) => CAT.rise(c, v);
    // 只比耳尖附近；離遠了，兩邊的頭本來就不對稱
    for (const v of [0.02, 0.05]) expect(Math.abs(shape(EARS.round, v) + shape(EARS.round, -v) - shape(EARS.sharp, v) - shape(EARS.sharp, -v))).toBeLessThan(0.055);
  });
  it('斜率 0 的地方真的是 0', () => {
    expect(FLATS.length).toBeGreaterThanOrEqual(5);
    for (const x of FLATS) expect(Math.abs(CAT.slope(x))).toBeLessThan(1e-12);
  });
});

describe('炸毛', () => {
  it('放幾倍都一樣毛：鏡片裡永遠偏離直線一大截', () => {
    for (const x of [0.4, -1.6, 2.1]) for (const z of [1, 2, 3, 4, 5, 6, 7]) {
      const s = { x, zoom: 10 ** z, fur: 1 };
      const n = 200;
      const ys = Array.from({ length: n + 1 }, (_, i) => view(s, -1.2 + (2.4 * i) / n));
      // 和頭尾連成的直線比，最多偏多少（單位是紙上的 1，大約 100px）
      const off = Math.max(...ys.map((y, i) => Math.abs(y - (ys[0] + ((ys[n] - ys[0]) * i) / n))));
      expect(off).toBeGreaterThan(0.08);
      expect(settled(s, 1 / s.zoom)).toBe(-1);
    }
  });
  it('多加幾層毛不會讓畫面跳一下', () => {
    for (let z = 1; z < 7; z += 0.01) {
      const at = (zoom: number) => furRise(0.4, 0.5 / zoom, zoom) * zoom;
      expect(Math.abs(at(10 ** z) - at(10 ** (z + 0.0005)))).toBeLessThan(0.06);
    }
  });
});

describe('導數表', () => {
  it.each(SPECIMENS.map((s) => [s.id, s] as const))('%s 的斜率和差商一致', (_, s) => {
    for (let i = 0; i <= 50; i++) {
      const x = s.from + ((s.to - s.from) * (i + 0.013)) / 50.1;
      expect(s.slope(x)).toBeCloseTo((s.at(x + 1e-6) - s.at(x - 1e-6)) / 2e-6, 4);
    }
  });
  it('eˣ 的斜率就是自己；|x| 在 0 沒有斜率', () => {
    const [e, abs] = ['exp', 'abs'].map((id) => SPECIMENS.find((s) => s.id === id)!);
    for (const x of [-2, 0, 1]) expect(e.slope(x)).toBe(e.at(x));
    expect(abs.slope(0)).toBeNaN();
  });
  it('手拖得再快，中間也算描過', () => {
    const t = new Trace(SPECIMENS[0]);
    t.mark(-1.7, 0);
    expect(t.done).toBeCloseTo(0.5, 1);
    t.mark(0.5, 1.7);
    expect(t.runs()).toHaveLength(2);
    t.mark(1.7, -1.7);
    expect(t.done).toBe(1);
    expect(t.runs()).toHaveLength(1);
  });
});
