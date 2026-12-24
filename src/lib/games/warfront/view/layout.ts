/**
 * 路怎麼擺在紙上。桌機是手卷：路由左到右。手機是立軸：路從左下角一折一折往上走。
 * 規則只認得「走到第幾里」（0～1000），換成紙上座標都經過 at()。
 */
import { BEACONS, KEEP_AT, ROAD, type Body } from '../core';
import { curve, type Pt } from './ink';

export interface Place {
  x: number;
  y: number;
  /** 行進方向（side 0 往前走）在畫面上是往右（1）還是往左（-1） */
  dir: 1 | -1;
  /** 遠近：立軸越上面越小 */
  size: number;
}

export interface Beacon extends Place {
  /** 台頂，火和煙從這裡出來 */
  top: number;
  /** 煙往哪邊飄。煙不會長到 sky 以上，那裡是導覽列和難度的字 */
  lean: 1 | -1;
  at: number;
}

export interface Layout {
  width: number;
  height: number;
  tall: boolean;
  /** 一個兵大約幾 px 高 */
  man: number;
  /** 畫作本身的下緣，再下面是蓋印的地方 */
  floor: number;
  /** 天空從這裡開始：上面是導覽列（立軸再加一排難度），煙和月亮都不准進去 */
  sky: number;
  road: Pt[];
  at(s: number): Place;
  keeps: [Place, Place];
  beacons: Beacon[];
  /** 畫面座標離路上哪一點最近 */
  nearest(x: number, y: number): { s: number; gap: number };
}

export function makeLayout(width: number, height: number, desk: number): Layout {
  const tall = width / height < 0.8;
  const floor = height - desk;
  const man = tall ? Math.min(62, width * 0.088, floor * 0.068) : Math.min(62, Math.max(28, height * 0.062));
  const sky = tall ? 98 : 52;
  // 對面的城和最高的煙都要留在 sky 下面
  const top = tall ? Math.max(66, 270 - floor * 0.35) : 0;
  let points: Pt[];
  if (tall) {
    const h = floor - top;
    const p = (x: number, y: number): Pt => [x * width, top + y * h];
    points = [p(-0.06, 0.955), p(0.16, 0.95), p(0.45, 0.925), p(0.74, 0.865), p(0.885, 0.775), p(0.8, 0.69), p(0.56, 0.645), p(0.31, 0.6), p(0.13, 0.52), p(0.15, 0.42), p(0.36, 0.36), p(0.6, 0.315), p(0.84, 0.25), p(1.06, 0.215)];
  } else {
    const y = floor * 0.865;
    const a = Math.min(26, height * 0.03);
    const p = (x: number, dy: number): Pt => [x * width, y + dy * a];
    points = [p(0.02, 0.1), p(0.12, -0.5), p(0.24, 0.35), p(0.37, 0.8), p(0.5, 0.05), p(0.63, 0.65), p(0.76, 0.1), p(0.88, -0.75), p(0.98, -0.5)];
  }
  const road = curve(points, 3);
  const lengths = [0];
  for (let i = 1; i < road.length; i++) lengths.push(lengths[i - 1] + Math.hypot(road[i][0] - road[i - 1][0], road[i][1] - road[i - 1][1]));
  const total = lengths[lengths.length - 1];

  const at = (s: number): Place => {
    const want = (Math.min(Math.max(s, 0), ROAD) / ROAD) * total;
    let lo = 0;
    let hi = lengths.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (lengths[mid] <= want) lo = mid;
      else hi = mid;
    }
    const t = (want - lengths[lo]) / (lengths[hi] - lengths[lo] || 1);
    const [ax, ay] = road[lo];
    const [bx, by] = road[hi];
    const y = ay + (by - ay) * t;
    return { x: ax + (bx - ax) * t, y, dir: bx >= ax ? 1 : -1, size: tall ? 0.74 + 0.3 * ((y - top) / (floor - top)) : 1 };
  };

  // 烽火台站在路後面的山頭上，高低錯開，煙才不會疊在一起
  const rise = tall ? [2.1, 1.7, 2.3, 1.7, 2.2] : [2.7, 4.1, 3.1, 4.5, 2.9];
  // 橫拿手機時天空很矮，山頭跟著壓低
  const squat = tall ? 1 : Math.min(1, Math.max(0.55, (floor * 0.865 - 130) / (5.5 * man)));
  const beacons = BEACONS.map((s, i): Beacon => {
    const p = at(s);
    const y = p.y - man * rise[i] * squat * p.size;
    // 立軸窄，相鄰兩座的煙要往不同方向飄，字才不會疊在一起
    const lean = tall ? (i ? 1 : -1) : -1;
    return { ...p, y, lean, top: y - man * 1.05 * p.size, at: s };
  });

  return {
    width, height, tall, man, floor, sky, road, at, beacons,
    keeps: [at(KEEP_AT), at(ROAD - KEEP_AT)],
    nearest(x, y) {
      let best = 0;
      let gap = Infinity;
      for (let i = 0; i < road.length; i += 2) {
        const d = Math.hypot(road[i][0] - x, road[i][1] - y);
        if (d < gap) {
          gap = d;
          best = i;
        }
      }
      return { s: (lengths[best] / total) * ROAD, gap };
    },
  };
}

/** 煙頭（寫著字的那一團）會停在哪裡、多大。r 是字的範圍，暈開的邊再大四成 */
export function smokeHead(l: Layout, i: number, kind: Body, count = 1): { x: number; y: number; r: number } {
  const p = l.beacons[i];
  const u = l.man * p.size;
  const r = u * (l.tall ? 0.72 : 0.78) * (1 + 0.07 * (Math.min(count, 5) - 1));
  const lean = (kind === 'horse' ? 1.5 : 0) + (l.tall ? 0.35 : 0);
  const high = u * (l.tall ? 2 : 2.9) * (kind === 'bow' ? 1.12 : 1);
  const y = p.top - u * 0.25;
  return {
    x: Math.min(l.width - r * 1.45, Math.max(r * 1.45, p.x + p.lean * lean * u)),
    y: y - Math.max(u * 1.1, Math.min(high, y - l.sky - r * 1.3)),
    r,
  };
}
