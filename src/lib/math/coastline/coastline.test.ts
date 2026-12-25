import { describe, expect, it } from 'vitest';
import { COAST } from './coast.data';
import { decode, encode } from './codec';
import { OUTLINE } from './outline.data';
import { loadPlaces } from './place';
import { lastStep, pace, poseAt, soFar, trackOf } from './pose';
import { tm2 } from './project';
import { report } from './report';
import { simplify } from './simplify';
import { dimension, lengthOf, measure, pointAt, ringOf, spotAt, walk, type Pt } from './walk';

const circle = (r: number, n: number) => ringOf(Array.from({ length: n }, (_, i): Pt => [r * Math.cos((2 * Math.PI * i) / n), r * Math.sin((2 * Math.PI * i) / n)]));
const koch = (depth: number): Pt[] => {
  let pts: Pt[] = [[0, 0], [1, 0]];
  for (let d = 0; d < depth; d++) {
    pts = [...pts.slice(0, -1).flatMap(([ax, ay], i): Pt[] => {
      const [dx, dy] = [(pts[i + 1][0] - ax) / 3, (pts[i + 1][1] - ay) / 3];
      const h = Math.sqrt(3) / 2;
      return [[ax, ay], [ax + dx, ay + dy], [ax + dx * 1.5 - dy * h, ay + dy * 1.5 + dx * h], [ax + 2 * dx, ay + 2 * dy]];
    }), pts[pts.length - 1]];
  }
  return pts;
};

describe('兩腳規走路', () => {
  it('圓：每一步都是同樣長的弦，尺越短越接近圓周', () => {
    const ring = circle(1000, 20000);
    for (const n of [6, 12, 60]) {
      const w = walk(ring, 2000 * Math.sin(Math.PI / n) * (1 - 1e-6), 0.3);
      expect(w.steps).toBe(n);
      expect(w.total).toBeCloseTo(n * 2000 * Math.sin(Math.PI / n), 0);
    }
    expect(measure(ring, 5).mean).toBeCloseTo(2 * Math.PI * 1000, 0);
    expect(dimension([200, 100, 50, 25].map((r) => measure(ring, r))).D).toBeCloseTo(1, 2);
  });

  it('直線：來回剛好整數把，剩下的照實量', () => {
    const line = ringOf([[0, 0], [1000, 0]]);
    expect(walk(line, 100, 0)).toMatchObject({ steps: 20, rest: 0, total: 2000 });
    const odd = walk(line, 300, 0);
    // 去程踩在 300、600、900；折返後離 900 剛好 300 的是 600，再來 300、0
    expect(odd.feet.map((p) => Math.round(p[0]))).toEqual([0, 300, 600, 900, 600, 300]);
    expect(odd.total).toBeCloseTo(1800);
  });

  it('科赫曲線：尺剪成三分之一，步數變四倍，D = ln4 / ln3', () => {
    const line = koch(7);
    // 補一條遠路接成封閉的一圈，只數走在曲線上的步
    const ring = ringOf([...line, [1, -50], [0, -50]]);
    const steps = [1, 2, 3, 4].map((k) => {
      const w = walk(ring, 3 ** -k, 0);
      return { ruler: 3 ** -k, mean: w.spots.filter((s) => s > 0 && s <= line.length - 1 + 1e-6).length * 3 ** -k };
    });
    expect(steps.map((s) => Math.round(s.mean / s.ruler))).toEqual([4, 16, 64, 256]);
    expect(dimension(steps).D).toBeCloseTo(Math.log(4) / Math.log(3), 6);
  });

  it('每一步都踩在岸上，而且剛好一把尺', () => {
    const ring = ringOf(decode(COAST.penghu.main));
    const w = walk(ring, 1000, spotAt(ring, 12345));
    for (let i = 1; i < w.feet.length; i++) {
      expect(Math.hypot(w.feet[i][0] - w.feet[i - 1][0], w.feet[i][1] - w.feet[i - 1][1])).toBeCloseTo(1000, 4);
      expect(pointAt(ring, w.spots[i])).toEqual(w.feet[i]);
      expect(w.spots[i]).toBeGreaterThan(w.spots[i - 1]);
    }
    expect(w.rest).toBeLessThan(1000);
  });
});

/** 橢球面上兩點的距離（Vincenty），和投影用的是兩套完全不同的公式 */
function vincenty(lon1: number, lat1: number, lon2: number, lat2: number): number {
  const [a, f, rad] = [6378137, 1 / 298.257222101, Math.PI / 180];
  const b = a * (1 - f);
  const [u1, u2] = [lat1, lat2].map((v) => Math.atan((1 - f) * Math.tan(v * rad)));
  const L = (lon2 - lon1) * rad;
  let lam = L;
  for (let i = 0; ; i++) {
    const [sl, cl] = [Math.sin(lam), Math.cos(lam)];
    const ss = Math.hypot(Math.cos(u2) * sl, Math.cos(u1) * Math.sin(u2) - Math.sin(u1) * Math.cos(u2) * cl);
    const cs = Math.sin(u1) * Math.sin(u2) + Math.cos(u1) * Math.cos(u2) * cl;
    const sig = Math.atan2(ss, cs);
    const sa = (Math.cos(u1) * Math.cos(u2) * sl) / ss;
    const c2 = 1 - sa * sa;
    const cm = cs - (2 * Math.sin(u1) * Math.sin(u2)) / c2;
    const C = (f / 16) * c2 * (4 + f * (4 - 3 * c2));
    const next = L + (1 - C) * f * sa * (sig + C * ss * (cm + C * cs * (2 * cm * cm - 1)));
    if (Math.abs(next - lam) > 1e-12 && i < 99) {
      lam = next;
      continue;
    }
    const uu = (c2 * (a * a - b * b)) / (b * b);
    const A = 1 + (uu / 16384) * (4096 + uu * (-768 + uu * (320 - 175 * uu)));
    const B = (uu / 1024) * (256 + uu * (-128 + uu * (74 - 47 * uu)));
    return b * A * (sig - B * ss * (cm + (B / 4) * (cs * (2 * cm * cm - 1) - (B / 6) * cm * (4 * ss * ss - 3) * (4 * cm * cm - 3))));
  }
}

describe('投影', () => {
  it('台灣和澎湖範圍內，量出來的距離和橢球面上差不到萬分之二', () => {
    for (const [central, lon, lat] of [[121, [120.03, 121, 122.01], [21.9, 23.6, 25.3]], [119, [119.44, 119.6, 119.7], [23.5, 23.6, 23.68]]] as const)
      for (const x of lon) for (const y of lat) for (const [dx, dy] of [[0.02, 0], [0, 0.02], [0.015, -0.01]]) {
        const [p, q] = [tm2(x, y, central), tm2(x + dx, y + dy, central)];
        expect(Math.abs(Math.hypot(p[0] - q[0], p[1] - q[1]) / vincenty(x, y, x + dx, y + dy) - 1)).toBeLessThan(2e-4);
      }
  });
  it('中央經線在 x = 250000，和 pyproj 的 EPSG:3826／3825 同一個答案', () => {
    expect(tm2(121, 23.5, 121)[0]).toBe(250000);
    for (const [at, central, xy] of PYPROJ) tm2(at[0], at[1], central).forEach((v, i) => expect(v).toBeCloseTo(xy[i], 3));
  });
});

/** pyproj 3.8.0 算的，當成標準答案 */
const PYPROJ: [Pt, 119 | 121, Pt][] = [
  [[121.5654, 25.033], 121, [307056.819, 2769551.8369]],
  [[120.0352, 23.05], 121, [151129.3523, 2550145.7381]],
  [[122.007, 25.01], 121, [351641.7325, 2767262.8326]],
  [[120.85, 21.897], 121, [234501.0544, 2422160.6578]],
  [[119.5636, 23.5711], 119, [307530.6388, 2607638.1498]],
  [[119.69, 23.51], 119, [320466.1169, 2600928.0134]],
];

describe('海岸資料', () => {
  const rings = { taiwan: ringOf(decode(COAST.taiwan.main)), penghu: ringOf(decode(COAST.penghu.main)) };

  it.each(['taiwan', 'penghu'] as const)('%s 的環有封閉、逆時針、沒有重複點', (id) => {
    const { points } = rings[id];
    const area = points.reduce((s, [x, y], i) => s + (x * points[(i + 1) % points.length][1] - points[(i + 1) % points.length][0] * y) / 2, 0);
    // 只確認抓對了島、沒有漏接
    expect(area / 1e6).toBeGreaterThan(id === 'taiwan' ? 35000 : 60);
    expect(area / 1e6).toBeLessThan(id === 'taiwan' ? 37000 : 75);
    points.forEach((p, i) => {
      const q = points[(i + 1) % points.length];
      const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
      expect(d).toBeGreaterThan(0);
      // 接錯段的話，會有一條橫跨外海的長線
      expect(d).toBeLessThan(6000);
    });
    // 簡化前後，沿線長差不到千分之一
    expect(Math.abs(lengthOf(rings[id]) / COAST[id].raw.length - 1)).toBeLessThan(1e-3);
  });

  it('壓縮解得回來，簡化不會偏掉超過容許誤差', () => {
    const pts: Pt[] = [[2801234, -5], [2801230, 12], [0, 0], [-31, 32]];
    expect(decode(encode(pts))).toEqual(pts);
    const wavy = Array.from({ length: 400 }, (_, i): Pt => [Math.cos(i / 63.66) * 1000, Math.sin(i / 63.66) * 1000 + (i % 7)]);
    const slim = simplify(wavy, 9);
    expect(slim.length).toBeLessThan(200);
    expect(Math.abs(lengthOf(ringOf(slim)) / (2000 * Math.PI) - 1)).toBeLessThan(0.05);
  });
});

describe('兩腳規的動作', () => {
  const ring = ringOf(decode(COAST.penghu.main).map(([x, y]): Pt => [x / 1000, y / 1000]));
  const w = walk(ring, 1, 100);

  it('走完一圈回到出發的姿勢，數字從一把尺加到總長', () => {
    const track = trackOf(w);
    const [first, last] = [poseAt(track, 0), poseAt(track, lastStep(w))];
    expect(last.stay).toEqual(first.stay);
    expect(last.swing).toEqual(first.swing);
    expect([pace(lastStep(w), 0), pace(lastStep(w), 1)]).toEqual([0, lastStep(w)]);
    let before = 0;
    for (let s = 0; s <= 1; s += 0.01) {
      const total = soFar(w, pace(lastStep(w), s));
      expect(total).toBeGreaterThanOrEqual(before);
      before = total;
    }
    expect(soFar(w, 0)).toBe(1);
    expect(soFar(w, lastStep(w))).toBe(w.total);
  });
});

describe('文章裡的說法', () => {
  const { taiwan, penghu, more, D } = report();
  it('兩座島都是尺越短、總長越長，沒有例外', () => {
    for (const rows of [taiwan, penghu]) rows.slice(1).forEach((r, i) => expect(r.mean).toBeGreaterThan(rows[i].mean));
  });
  it('澎湖本島碎得多，而且點排得比較彎', () => {
    expect(more.penghu).toBeGreaterThan(more.taiwan * 2);
    expect(D.penghu - D.taiwan).toBeGreaterThan(0.1);
    const off = (rows: typeof taiwan) => dimension(rows.filter((r) => r.ruler <= 2)).off;
    expect(off(penghu)).toBeGreaterThan(off(taiwan) * 2);
  });
  it('尺越長，換起點差越多', () => {
    const spread = (r: { min: number; max: number; mean: number }) => (r.max - r.min) / r.mean;
    expect(spread(taiwan[0])).toBeGreaterThan(spread(taiwan[4]));
    expect(spread(taiwan[4])).toBeGreaterThan(spread(taiwan[9]));
  });
});

it('目錄小圖的輪廓：同樣三把尺，寫出來的公里數和這一課一開始量到的一樣', () => {
  const { ring, start } = loadPlaces().taiwan;
  const small = ringOf(decode(OUTLINE).map(([x, y]): Pt => [x / 20, y / 20]));
  for (const ruler of [64, 32, 16]) expect(Math.round(walk(small, ruler).total)).toBe(Math.round(walk(ring, ruler, start).total));
});
