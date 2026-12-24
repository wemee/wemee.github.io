import { describe, expect, it } from 'vitest';
import { createRng } from '@/lib/kit';
import { FEET, PULL, TUG, best, fit, height, lineLogLike, logLike, mean, median, miss, peak, rerun, squares, totalCost, tug, versus, widthOf, type Dot, type Roof } from './mle';
import { SAND } from './mleArt';
import { AREA, cover, depth, frame, inside, need, room, tight } from './mleView';

const ROOFS: Roof[] = ['round', 'sharp'];
const rng = createRng(4);
/** 腳印隨便撒，單數個，中位數才只有一個 */
const beds = [FEET, ...Array.from({ length: 12 }, () => Array.from({ length: 7 }, () => rng.range(0.35, 11.1)))];

describe('帳篷', () => {
  it('不管多寬，底下的面積都是 1', () => {
    for (const roof of ROOFS) for (const width of [0.6, 1.8, 3]) {
      let area = 0;
      for (let x = -60; x < 60; x += 0.01) area += height(roof, x, { at: 5, width }) * 0.01;
      expect(area).toBeCloseTo(1, 3);
    }
  });

  it('頂多高和多寬可以互相換算，頂就是最高的地方', () => {
    for (const roof of ROOFS) for (const width of [0.6, 1.8, 3]) {
      expect(widthOf(roof, peak(roof, width))).toBeCloseTo(width, 12);
      expect(height(roof, 5, { at: 5, width })).toBeCloseTo(peak(roof, width), 12);
    }
  });

  it('對數概似就是每根棍子的高度取對數加起來', () => {
    for (const roof of ROOFS) for (const xs of beds) for (const at of [2, 5.5]) for (const width of [0.8, 2.4]) {
      const slow = xs.reduce((s, x) => s + Math.log(height(roof, x, { at, width })), 0);
      expect(logLike(roof, xs, { at, width })).toBeCloseTo(slow, 8);
    }
  });

  it('公式給的最好帳篷，贏過整片天空每一個點', () => {
    for (const roof of ROOFS) for (const xs of beds) {
      const top = logLike(roof, xs, best(roof, xs));
      for (let at = 0; at <= 12; at += 0.25) for (let width = 0.2; width < 6; width += 0.2) expect(logLike(roof, xs, { at, width })).toBeLessThanOrEqual(top + 1e-9);
    }
  });

  it('圓頂是平均、尖頂是中位數；最好的寬度就是平均那一塊正方形的邊長', () => {
    for (const xs of beds) {
      const round = best('round', xs);
      expect(round.at).toBeCloseTo(mean(xs), 12);
      expect(round.width ** 2).toBeCloseTo(totalCost('round', xs, round.at) / xs.length, 12);
      expect(best('sharp', xs).at).toBe(median(xs));
    }
  });

  it('柱子插在平均時紅色最少，偏掉 d 步就多 n·d²', () => {
    for (const xs of beds) for (const d of [-2, 0.3, 1.5]) {
      const at = mean(xs);
      expect(totalCost('round', xs, at + d)).toBeCloseTo(totalCost('round', xs, at) + xs.length * d * d, 8);
    }
  });

  it('跟最好的比，永遠在 0 到 100% 之間', () => {
    for (const roof of ROOFS) for (const xs of beds) {
      expect(versus(roof, xs, best(roof, xs))).toBe(1);
      for (const at of [0.35, 4, 11.1]) for (const width of [0.8, 2, 5]) {
        const v = versus(roof, xs, { at, width });
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
    }
  });

  it('七個腳印量出來的平均面積會偏小，平均起來是真的七分之六', () => {
    const r = createRng(11);
    let sum = 0;
    const runs = 20000;
    for (let i = 0; i < runs; i++) sum += best('round', Array.from({ length: 7 }, () => r.gauss(5, 2))).width ** 2;
    expect(sum / runs / 4).toBeCloseTo(6 / 7, 1);
  });
});

describe('換你：拖一個腳印', () => {
  const drag = (i: number, to: number) => FEET.map((x, j) => (j === i ? to : x));
  const shift = (roof: Roof, i: number, to: number) => best(roof, drag(i, to)).at - best(roof, FEET).at;
  const all = FEET.flatMap((x, i) => [-1, 1].map((side) => ({ i, side, end: x + side * PULL })));

  it('第二題：不管抓哪一個、往哪邊拖，拖到底一定過', () => {
    for (const { i, side, end } of all) {
      expect(tug(i, end)).toBeGreaterThanOrEqual(TUG);
      expect(shift('round', i, end)).toBeCloseTo(side * tug(i, end), 12);
    }
  });

  it('第三題：同一個腳印、拖同樣遠，圓的被拽走幾步都行，尖的一步都不動', () => {
    for (const { i, side } of all) for (let far = TUG * FEET.length; far <= PULL; far += 0.25) {
      const again = rerun(i, FEET[i] + side * far);
      expect(Math.abs(shift('round', again.i, again.to))).toBeCloseTo(Math.abs(shift('round', i, FEET[i] + side * far)), 12);
      expect(Math.abs(shift('round', again.i, again.to))).toBeGreaterThanOrEqual(TUG - 1e-9);
      expect(shift('sharp', again.i, again.to)).toBe(0);
      // 正中間那個以外，叫你再拖一次的就是剛剛那個腳印；本來就往外拖的，地方也一樣
      if (i !== 3) expect(again.i).toBe(i);
      if ((i - 3) * side > 0) expect(again.to).toBeCloseTo(FEET[i] + side * far, 12);
      expect(Math.abs(again.to - FEET[again.i])).toBeLessThanOrEqual(PULL + 1e-9);
    }
  });

  it('只有跨過正中間那個人，尖的才會動', () => {
    expect(shift('sharp', 0, 11.1)).toBeCloseTo(0.7, 12);
    expect(shift('sharp', 6, 1.8)).toBeCloseTo(-0.6, 12);
  });
});

describe('鏡頭', () => {
  /** 紙露出來的地方：桌機、寬螢幕、平板、手機直的、小手機、手機橫的 */
  const papers = [[909, 748], [1520, 1028], [700, 900], [390, 473], [360, 400], [320, 400], [844, 335], [667, 330], [561, 380]];

  it('拖到底，最大的正方形四個邊都在畫面裡，下面還放得下字，右邊放得下鏟子', () => {
    for (const [w, h] of papers) for (const roof of ['round', 'sharp'] as Roof[]) for (let i = 0; i < FEET.length; i++) for (const far of [-PULL, -7, 0, 7, PULL]) {
      const feet = FEET.map((x, j) => (j === i ? x + far : x));
      const scene = { roof, feet, at: best(roof, feet).at, open: true };
      const view = frame(need(scene, tight(w, h)), w, h, true);
      const u = w / (view.x[1] - view.x[0]);
      expect(u).toBeCloseTo(h / (view.y[1] - view.y[0]), 8);
      const [x, y] = [(v: number) => (v - view.x[0]) * u, (v: number) => h - (v - view.y[0]) * u];
      const pads = room(w, h, true);
      expect(x(Math.min(...feet, scene.at))).toBeGreaterThanOrEqual(pads.left - 1e-6);
      expect(x(Math.max(...feet, scene.at))).toBeLessThanOrEqual(w - pads.right + 1e-6);
      expect(y(-SAND - depth(scene))).toBeLessThanOrEqual(h - pads.bottom + 1e-6);
      expect(y(peak(roof, best(roof, feet).width) * AREA)).toBeGreaterThanOrEqual(pads.top - 1e-6);
    }
  });

  it('一路往外拖，鏡頭每一格都框得住，而且只退後不拉近', () => {
    for (const [w, h] of papers) for (const i of [0, 3, 6]) for (const side of [-1, 1]) {
      const at = (far: number) => {
        const feet = FEET.map((x, j) => (j === i ? x + side * far : x));
        return need({ roof: 'round', feet, at: best('round', feet).at, open: true }, tight(w, h));
      };
      let lens = frame(at(0), w, h, true);
      expect(inside(lens, at(0), w, h, true)).toBe(true);
      for (let far = 0; far <= PULL; far += 0.5) {
        const next = cover(lens, at(far), w, h, true);
        expect(inside(next, at(far), w, h, true)).toBe(true);
        expect(next.x[1] - next.x[0]).toBeGreaterThanOrEqual(lens.x[1] - lens.x[0] - 1e-9);
        lens = next;
      }
    }
  });
});

describe('一條線', () => {
  const days: Dot[] = [[1, 1.7], [2.25, 3.1], [3.5, 2.35], [4.75, 4.1], [6, 3.5], [7.25, 5.75], [8.5, 5.05], [9.75, 6.6]];

  it('公式算的線，往哪邊挪紅色都變多', () => {
    const line = fit(days);
    const least = squares(days, line);
    for (const da of [-0.5, -0.01, 0, 0.01, 0.5]) for (const db of [-0.2, -0.01, 0, 0.01, 0.2]) expect(squares(days, { a: line.a + da, b: line.b + db })).toBeGreaterThanOrEqual(least);
  });

  it('一定穿過平均的那一點，上下的誤差剛好抵銷', () => {
    const line = fit(days);
    expect(miss([mean(days.map((d) => d[0])), mean(days.map((d) => d[1]))], line)).toBeCloseTo(0, 12);
    expect(days.reduce((s, d) => s + miss(d, line), 0)).toBeCloseTo(0, 12);
  });

  it('帳篷多寬都一樣：最不意外的線，就是紅色最少的線', () => {
    const line = fit(days);
    for (const width of [0.3, 1, 4]) for (const [da, db] of [[0.2, 0], [0, 0.1], [-0.4, 0.05]]) {
      const other = { a: line.a + da, b: line.b + db };
      expect(lineLogLike(days, other, width)).toBeLessThan(lineLogLike(days, line, width));
    }
  });
});
