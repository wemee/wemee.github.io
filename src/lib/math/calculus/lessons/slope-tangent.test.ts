import { describe, expect, it } from 'vitest';
import { CAT, DEMO, EARS, FLATS, SPOTS, ZOOM_MAX, detent, furRise, settled, sides, undent, view } from './slope-tangent';
import { SPECIMENS, Trace } from './slope-pen';
import { CELLS, FOLLOW, aim, answersOf, comfy, cover, frame, gain, lookAt, remarkAt, sealAt, stepOf, type Box } from './slope-tangent.draw';
import { Plot } from '../../paper/plot';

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

describe('拉柄', () => {
  const START = -2.42;
  const sizes = [[320, 318, 0], [360, 358, 0], [390, 372, 0], [390, 472, 0], [768, 573, 0], [900, 649, 320], [1280, 748, 371], [1920, 1028, 400]] as const;
  /** 從開場的樣子抓住柄尾，一次 2px 往右推；和 mount 做的事一樣 */
  function* drag(w: number, h: number, left: number, path: (i: number) => number) {
    const small = w < 700;
    const paper = (x: number) => new Plot(null as never).fit(w, h, lookAt(x, w, h), { left });
    const glass = (x: number) => ({ x, zoom: 1, fur: 0 });
    let x = START;
    const f0 = frame(paper(x), glass(x), left);
    const f1 = frame(paper(x), glass(x), left, { tilt: comfy(paper(x), f0, left), out: 0 });
    const k = gain(paper(x), f1, x);
    let hand = f1.hand;
    for (let i = 0; ; i++) {
      const p = paper(x);
      const f = frame(p, glass(x), left, aim(frame(p, glass(x), left), hand));
      yield { x, hand, f, p, k };
      const dx = 2;
      hand = [hand[0] + dx, f1.hand[1] + path(i)];
      x += (dx * k) / p.ux / (small ? 1 - FOLLOW : 1);
      if (hand[0] > w - 4) return;
    }
  }
  it.each(sizes)('紙寬 %i：手一路往右，鏡片跟著一樣快往右，離開螢幕前推得到兩隻耳朵', (w, h, left) => {
    let last = -Infinity;
    let c = NaN;
    for (const { x, f, k } of drag(w, h, left, () => 0)) {
      if (h > 400) expect(k).toBe(1);
      expect(x).toBeGreaterThan(last);
      if (c) expect(f.c[0] - c).toBeCloseTo(2 * k, 6);
      [last, c] = [x, f.c[0]];
    }
    expect(last).toBeGreaterThan(EARS.sharp);
  });
  it('推過答案會卡一下，可是進出都不跳；重新抓起來也不跳', () => {
    const sorted = [...SPOTS].sort((a, b) => a - b);
    for (const reach of [0.085, 0.14, 0.21]) {
      for (let i = 1; i < sorted.length; i++) expect(sorted[i] - sorted[i - 1]).toBeGreaterThan(2 * reach);
      for (const m of SPOTS) expect(detent(m + reach * 0.45, reach)).toBe(m);
      let last = detent(-4.35, reach);
      const steps: number[] = [];
      let again = 0;
      for (let x = -4.35; x <= 3.95; x += 0.001) {
        const at = detent(x, reach);
        steps.push(at - last);
        again = Math.max(again, Math.abs(detent(undent(at, reach), reach) - at));
        last = at;
      }
      expect(Math.min(...steps)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...steps)).toBeLessThan(0.0021);
      expect(again).toBeLessThan(1e-9);
    }
  });
  it.each(sizes)('紙寬 %i：柄尾一直在手底下，柄不會突然轉一大段', (w, h, left) => {
    for (const wave of [() => 0, (i: number) => 60 * Math.sin(i / 20)]) {
      let was = NaN;
      for (const { hand, f, p } of drag(w, h, left, wave)) {
        if (f.c[0] > p.px([3.4, 0])[0]) break;
        // 手比最短的柄還近，柄尾就在手的前面一點
        const short = f.rest - Math.hypot(hand[0] - f.c[0], hand[1] - f.c[1]);
        expect(Math.hypot(f.hand[0] - hand[0], f.hand[1] - hand[1])).toBeLessThan(Math.max(short, 0) + 1e-6);
        if (was) expect(Math.abs(f.tilt - was)).toBeLessThan(0.12);
        was = f.tilt;
      }
    }
  });
  it('放手以後柄尾擺在紙上，不壓到按鈕', () => {
    for (const [w, h, left] of sizes) for (let x = -4.35; x <= 3.95; x += 0.05) {
      const p = new Plot(null as never).fit(w, h, lookAt(x, w, h), { left });
      const busy = { left: w - 210, top: h - 62 };
      const f = frame(p, { x, zoom: 1, fur: 0 }, left);
      const { hand } = frame(p, { x, zoom: 1, fur: 0 }, left, { tilt: comfy(p, f, left, busy), out: 0 });
      expect(hand[0]).toBeGreaterThan(left + 20);
      expect(hand[0]).toBeLessThan(w - 20);
      expect(hand[1]).toBeLessThan(h - 20);
      expect(hand[0] > busy.left && hand[1] > busy.top).toBe(false);
    }
  });
  it.each([[320, 318], [375, 310], [360, 358], [390, 372], [390, 472], [430, 430]])('手機 %i×%i：推到兩隻耳朵上，鏡框和紅圈都不會跑到空格底下，貓還踩在地上', (w, h) => {
    for (const x of [EARS.round, FLATS[FLATS.length - 1], EARS.sharp]) {
      const p = new Plot(null as never).fit(w, h, lookAt(x, w, h));
      const f = frame(p, { x, zoom: 1, fur: 0 });
      expect(f.c[1] - f.r - f.ring - 14 - 10).toBeGreaterThan(CELLS - 1);
      expect(p.px([0, -1.3])[1]).toBeLessThan(h - 6);
    }
  });
  it.each(sizes)('紙寬 %i：沒人碰的示範，三個地方都把四個空格填滿', (w, h, left) => {
    for (const x of DEMO.spots) {
      const p = new Plot(null as never).fit(w, h, lookAt(x, w, h), { left });
      const s = { x, zoom: 10 ** DEMO.peak, fur: 0 };
      expect(settled(s, stepOf(p, s, frame(p, s, left)))).toBe(4);
    }
  });
  it.each([...sizes, [375, 310, 0], [430, 522, 0], [844, 335, 0]] as const)('紙 %i×%i：評語不壓到放大鏡、柄、按鈕和空格，放大鏡在哪裡都一樣', (w, h, left) => {
    const small = w <= 860;
    const [size, line] = w <= 340 ? [17, 23] : small ? [19, 26] : [22, 31];
    const printed = small
      ? [{ l: 16, t: 10, r: 292, b: 48 }, { l: w - 48, t: 4, r: w - 4, b: 48 }]
      : [{ l: left + 34, t: 30, r: left + 460, b: 134 }, { l: w - 56, t: 12, r: w - 12, b: 56 }];
    const both = small ? { l: 16, t: 53, r: 132, b: 95 } : { l: left + 34, t: 146, r: left + 340, b: 172 };
    // 最長的一句是「用猜的吧？放大 100 倍以上再圈」
    for (const chars of [9, 15.5]) for (const buttons of [87, 204]) for (let x = -4.35; x <= 3.95; x += 0.33) {
      const p = new Plot(null as never).fit(w, h, lookAt(x, w, h), { left });
      const tools = { l: w - 10 - buttons, t: h - 54, r: w - 10, b: h - 10 };
      const f0 = frame(p, { x, zoom: 1000, fur: 0 }, left);
      const f = frame(p, { x, zoom: 1000, fur: 0 }, left, { tilt: comfy(p, f0, left, { left: tools.l, top: tools.t }), out: 0 });
      const at = remarkAt(p, f, chars * size, line, tools, printed, both, left);
      const box = { l: at.x, t: at.y, r: at.x + at.w, b: at.y + at.lines * line };
      const far = Math.hypot(Math.max(box.l - f.c[0], 0, f.c[0] - box.r), Math.max(box.t - f.c[1], 0, f.c[1] - box.b));
      // 最窄的手機（320）偶爾要碰到鏡框，但不能寫進鏡片裡
      expect(far).toBeGreaterThan(w > 340 ? f.r + f.ring : f.r);
      expect(box.l).toBeGreaterThan(left);
      expect(box.r).toBeLessThan(w);
      expect(box.b).toBeLessThan(h);
      if (h > 360) expect(at.borrow).toBe(false);
      for (const o of [...printed, tools, ...(at.borrow ? [] : [both])]) expect(box.l < o.r && o.l < box.r && box.t < o.b && o.t < box.b).toBe(false);
    }
  });
  it.each([[375, 310, 0], [360, 384, 0], [390, 405, 0], [390, 472, 0], [430, 430, 0], [768, 640, 0], [1280, 748, 371]] as const)('紙 %i×%i：過關的那一下，評語、甲上、按鈕、圈好的答案、放大鏡誰也不壓誰', (w, h, left) => {
    const small = w <= 860;
    const [size, line, stamp] = small ? [19, 26, 120] : [22, 31, 202];
    const printed = small
      ? [{ l: 16, t: 10, r: 292, b: 48 }, { l: w - 48, t: 4, r: w - 4, b: 48 }]
      : [{ l: left + 34, t: 30, r: left + 460, b: 134 }, { l: w - 56, t: 12, r: w - 12, b: 56 }];
    const both = small ? { l: 16, t: 53, r: 132, b: 95 } : { l: left + 34, t: 146, r: left + 340, b: 172 };
    const tools = { l: w - 97, t: h - 54, r: w - 10, b: h - 10 };
    // 先圈哪個都可以；平的地方有好幾個，每一個都試
    for (const flat of FLATS) for (const [x, other, chars] of [[flat, EARS.sharp, 11], [EARS.sharp, flat, 9]]) {
      const p = new Plot(null as never).fit(w, h, lookAt(x, w, h), { left });
      const s = { x, zoom: 1e4, fur: 0 };
      const f = frame(p, s, left, { tilt: comfy(p, frame(p, s, left), left, { left: tools.l, top: tools.t }), out: 0 });
      const answers = answersOf(p, f, [{ x: other, k: 1, tick: 1, alpha: 1, seed: 3, text: other === EARS.sharp ? '真的尖' : '0' }]);
      const at = remarkAt(p, f, chars * size, line, tools, [...printed, ...answers], both, left);
      const said = { l: at.x, t: at.y, r: at.x + at.w, b: at.y + at.lines * line };
      const busy = [...printed, ...answers, tools, both];
      const hits = (b: Box, o: Box) => b.l < o.r && o.l < b.r && b.t < o.b && o.t < b.b;
      const where = `${x.toFixed(2)} ${other.toFixed(2)}`;
      expect(busy.filter((o) => hits(said, o)), `評語 ${where}`).toEqual(at.borrow ? [both] : []);
      const { at: [sx, sy], scale } = sealAt(p, f, stamp, [w / 2, h * 0.7], [...busy, said], left);
      const r = (stamp * scale) / 2;
      for (const o of [...busy, said]) expect(Math.hypot(Math.max(o.l - sx, 0, sx - o.r), Math.max(o.t - sy, 0, sy - o.b)), `章 ${where}`).toBeGreaterThanOrEqual(r);
      expect(Math.hypot(sx - f.c[0], sy - f.c[1]) - r, `章和鏡片 ${where}`).toBeGreaterThan(f.r);
    }
  });
  it('紅圈：停在那一點上才圈在鏡框外面；推到旁邊那隻耳朵，上一個大圈就不見了', () => {
    const p = new Plot(null as never).fit(1280, 748, lookAt(0, 1280, 748), { left: 371 });
    const at = (x: number) => frame(p, { x, zoom: 1, fur: 0 }, 371);
    expect(cover(p, at(EARS.sharp), EARS.sharp)).toBe(1);
    expect(cover(p, at(EARS.sharp), FLATS[FLATS.length - 1])).toBe(0);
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
