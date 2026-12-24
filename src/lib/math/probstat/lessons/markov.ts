/**
 * 第 5 課的規則：醉漢在看不見的地形上走（Metropolis），還有地形本身、對答案用的圈。
 * 純計算，沒有畫面。長期比例對不對由 markov.test.ts、markov.sim.test.ts 證明。
 */
import type { Pt } from '@/lib/math/paper/pen';

type Rand = () => number;

/** 地形：多高（不必加總成 1，醉漢只比兩個地方的比例） */
export type Terrain = (x: number, y: number) => number;
export interface Box {
  x: readonly [number, number];
  y: readonly [number, number];
}

/** 沒藏東西的地方也不是零，只是很低：不然從空白處出發，往哪走都是 0 比 0 */
export const FLOOR = 1e-4;

/* ------------------------------------------------ 四張藏好的圖 */

const bump = (x: number, y: number, cx: number, cy: number, s: number) => Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (2 * s * s));

export const donut: Terrain = (x, y) => Math.exp(-((Math.hypot(x, y * 1.06) - 2.3) ** 2) / (2 * 0.4 ** 2)) + FLOOR;

/** 大島六成、小島四成。中間隔著一大片幾乎是零的海 */
export const ISLANDS: { at: Pt; s: number; share: number }[] = [
  { at: [-2.4, -1.2], s: 0.66, share: 0.6 },
  { at: [2.4, 1.2], s: 0.539, share: 0.4 },
];
export const islands: Terrain = (x, y) => ISLANDS.reduce((sum, { at, s }) => sum + bump(x, y, at[0], at[1], s), FLOOR);

export const banana: Terrain = (x, y) => {
  const bend = y + 1.9 - 0.42 * x * x;
  return Math.exp(-(x * x) / (2 * 1.35 ** 2) - (bend * bend) / (2 * 0.36 ** 2)) + FLOOR;
};

/** 一串線畫出來的圖：離線越近越高 */
export function strokes(lines: readonly (readonly Pt[])[], wide = 0.17): Terrain {
  const segs = lines.flatMap((line) => line.slice(1).map((b, i) => [line[i], b] as const));
  return (x, y) => {
    let near = Infinity;
    for (const [[ax, ay], [bx, by]] of segs) {
      const [dx, dy] = [bx - ax, by - ay];
      const t = Math.min(Math.max(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0), 1);
      const d = (x - ax - dx * t) ** 2 + (y - ay - dy * t) ** 2;
      if (d < near) near = d;
    }
    return Math.exp(-near / (2 * wide * wide)) + FLOOR;
  };
}

const arc = (cx: number, cy: number, rx: number, ry: number, from: number, to: number, n = 16): Pt[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = ((from + ((to - from) * i) / n) * Math.PI) / 180;
    return [cx + rx * Math.cos(t), cy + ry * Math.sin(t)];
  });

/** 第四張。站名都叫這個了 */
export const POOP: Pt[][] = [
  // 尖尖的頂，往右邊勾回來
  [...arc(0.05, 1.3, 1.0, 0.75, 215, 118), [0.0, 2.35], [0.35, 2.75], [0.3, 3.2], [0.85, 2.85], [1.0, 2.35], ...arc(0.15, 1.3, 1.0, 0.75, 45, -40)],
  // 中間那圈
  [...arc(-0.3, 0.05, 1.7, 0.9, 118, 236), ...arc(0.4, 0.05, 1.7, 0.9, -56, 64)],
  // 坐在地上的那圈
  [...arc(-0.5, -1.7, 2.3, 1.0, 122, 270), ...arc(0.55, -1.7, 2.3, 1.0, -90, 60)],
  [[-0.75, 0.1], [-0.75, -0.2]],
  [[0.75, 0.1], [0.75, -0.2]],
  arc(0, -1.15, 0.95, 0.75, 205, 335, 12),
];
export const poop: Terrain = strokes(POOP);

/** 算過一次就存成格子，走路時查表（內插），使用者畫的圖和線很多的圖才不會慢 */
export function bake(t: Terrain, box: Box, nx = 160): Terrain {
  const [x0, x1] = box.x;
  const [y0, y1] = box.y;
  const step = (x1 - x0) / nx;
  const ny = Math.ceil((y1 - y0) / step);
  const cells = new Float64Array((nx + 1) * (ny + 1));
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) cells[j * (nx + 1) + i] = t(x0 + i * step, y0 + j * step);
  return (x, y) => {
    const u = Math.min(Math.max((x - x0) / step, 0), nx - 1e-9);
    const v = Math.min(Math.max((y - y0) / step, 0), ny - 1e-9);
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const [a, b] = [u - i, v - j];
    const k = j * (nx + 1) + i;
    return (cells[k] * (1 - a) + cells[k + 1] * a) * (1 - b) + (cells[k + nx + 1] * (1 - a) + cells[k + nx + 2] * a) * b;
  };
}

/* ------------------------------------------------ 走一步 */

export interface Rules {
  /** 比較低的時候賭一把。劃掉就是絕不往低處走 */
  gamble: boolean;
  /** 沒走成，原地再踩一腳。劃掉就是當作沒這回事 */
  stamp: boolean;
}
export const ALL_RULES: Rules = { gamble: true, stamp: true };

export interface Step {
  from: Pt;
  to: Pt;
  /** 那邊是這邊的幾倍高（紙外是 0） */
  ratio: number;
  moved: boolean;
}

/** 二維常態亂數的平均長度是 σ√(π/2)，所以兩隻鞋的距離除以它就是 σ */
export const MEAN_LENGTH = Math.sqrt(Math.PI / 2);

/** 伸腳：往哪個方向都一樣可能，平均長度是 stride。來回的機會相同，min(1, 比例) 才成立 */
export function reach([x, y]: Pt, stride: number, rand: Rand): Pt {
  const r = (stride / MEAN_LENGTH) * Math.sqrt(-2 * Math.log(1 - rand()));
  const a = 2 * Math.PI * rand();
  return [x + r * Math.cos(a), y + r * Math.sin(a)];
}

export const within = ([x, y]: Pt, box: Box): boolean => x >= box.x[0] && x <= box.x[1] && y >= box.y[0] && y <= box.y[1];

/** 紙外當成高度 0，也就是一定退回來。把他推回紙內會破壞來回的對稱，比例就錯了 */
export function step(at: Pt, stride: number, land: Terrain, box: Box, rand: Rand, rules: Rules = ALL_RULES): Step {
  const to = reach(at, stride, rand);
  const ratio = within(to, box) ? land(...to) / land(...at) : 0;
  const moved = ratio >= 1 || (rules.gamble && rand() < ratio);
  return { from: at, to, ratio, moved };
}

/* ------------------------------------------------ 對答案 */

/** 把格子從高到低一直收，收到總量的 share 為止，那時的高度。高於它的地方，應該剛好有 share 的腳印 */
export function levelFor(land: Terrain, box: Box, share: number, n = 200): number {
  const heights: number[] = [];
  let total = 0;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const h = land(box.x[0] + ((i + 0.5) / n) * (box.x[1] - box.x[0]), box.y[0] + ((j + 0.5) / n) * (box.y[1] - box.y[0]));
      heights.push(h);
      total += h;
    }
  heights.sort((a, b) => b - a);
  let sum = 0;
  for (const h of heights) if ((sum += h) >= share * total) return h;
  return 0;
}

/** 高於 level 的地方，有幾成的腳印 */
export const shareAbove = (land: Terrain, level: number, prints: readonly Pt[]): number =>
  prints.reduce((n, p) => n + (land(...p) >= level ? 1 : 0), 0) / Math.max(prints.length, 1);

/** 等高的一圈一圈線（marching squares，接成長線），紅筆照著描 */
export function contour(land: Terrain, box: Box, level: number, nx = 110): Pt[][] {
  const d = (box.x[1] - box.x[0]) / nx;
  const ny = Math.ceil((box.y[1] - box.y[0]) / d);
  // 外面多包一圈低的，圖貼到紙邊時線才會收口
  const h = (i: number, j: number) => (i <= 0 || j <= 0 || i >= nx || j >= ny ? 0 : land(box.x[0] + i * d, box.y[0] + j * d)) - level;
  const cut = (i: number, j: number, k: number, l: number): Pt => {
    const [a, b] = [h(i, j), h(k, l)];
    const t = a / (a - b);
    return [box.x[0] + (i + (k - i) * t) * d, box.y[0] + (j + (l - j) * t) * d];
  };
  // 每條格線的交點只有一個，用它的編號把小段接起來
  const joints = new Map<string, { at: Pt; next: string[] }>();
  const link = (a: string, pa: Pt, b: string, pb: Pt) => {
    for (const [k, p, o] of [[a, pa, b], [b, pb, a]] as const) {
      const j = joints.get(k) ?? { at: p, next: [] };
      j.next.push(o);
      joints.set(k, j);
    }
  };
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const c = [h(i, j) > 0, h(i + 1, j) > 0, h(i + 1, j + 1) > 0, h(i, j + 1) > 0];
      const sides: [string, () => Pt][] = [];
      if (c[0] !== c[1]) sides.push([`h${i},${j}`, () => cut(i, j, i + 1, j)]);
      if (c[1] !== c[2]) sides.push([`v${i + 1},${j}`, () => cut(i + 1, j, i + 1, j + 1)]);
      if (c[2] !== c[3]) sides.push([`h${i},${j + 1}`, () => cut(i, j + 1, i + 1, j + 1)]);
      if (c[3] !== c[0]) sides.push([`v${i},${j}`, () => cut(i, j, i, j + 1)]);
      for (let k = 0; k + 1 < sides.length; k += 2) link(sides[k][0], sides[k][1](), sides[k + 1][0], sides[k + 1][1]());
    }
  const out: Pt[][] = [];
  const used = new Set<string>();
  for (const start of joints.keys()) {
    if (used.has(start)) continue;
    const line: Pt[] = [];
    let key: string | undefined = start;
    while (key && !used.has(key)) {
      used.add(key);
      const j: { at: Pt; next: string[] } = joints.get(key)!;
      line.push(j.at);
      key = j.next.find((k) => !used.has(k));
    }
    if (line.length > 6) out.push([...line, line[0]]);
  }
  return out;
}

/* ------------------------------------------------ 有沒有漏掉哪一塊 */

export interface Patch {
  /** 真的佔多少 */
  real: number;
  /** 腳印佔多少 */
  walked: number;
  /** 大概在哪 */
  at: Pt;
}

/**
 * 把圖切成一塊一塊不相連的，看每一塊該有多少、走出來多少。
 * 整張紙都分給最近的那一塊，山坡外圍也算：該有的和走出來的用同一種分法，兩邊才都加得到 100%，也才能比。
 */
export function patches(land: Terrain, box: Box, prints: readonly Pt[], n = 70): Patch[] {
  const [w, h] = [(box.x[1] - box.x[0]) / n, (box.y[1] - box.y[0]) / n];
  const at = (k: number): Pt => [box.x[0] + ((k % n) + 0.5) * w, box.y[0] + (Math.floor(k / n) + 0.5) * h];
  const around = (k: number) => {
    const [i, j] = [k % n, Math.floor(k / n)];
    return [i + 1 < n ? k + 1 : -1, i > 0 ? k - 1 : -1, j + 1 < n ? k + n : -1, j > 0 ? k - n : -1].filter((m) => m >= 0);
  };
  const height = Array.from({ length: n * n }, (_, k) => land(...at(k)));
  const shore = Math.max(...height) * 0.12;
  const label = new Int32Array(n * n).fill(-1);
  const found: { mass: number; x: number; y: number }[] = [];
  const queue: number[] = [];
  for (let s = 0; s < n * n; s++) {
    if (label[s] >= 0 || height[s] < shore) continue;
    const id = found.length;
    const it = { mass: 0, x: 0, y: 0 };
    label[s] = id;
    let next = queue.push(s) - 1;
    for (; next < queue.length; next++) {
      const k = queue[next];
      const [x, y] = at(k);
      it.mass += height[k];
      it.x += x * height[k];
      it.y += y * height[k];
      for (const m of around(k)) {
        if (label[m] >= 0 || height[m] < shore) continue;
        label[m] = id;
        queue.push(m);
      }
    }
    found.push(it);
  }

  // 從每一塊往外淹，每一格記住離它最近的是哪一格，淹到比原本近才改
  const from = Int32Array.from(label, (id, k) => (id < 0 ? -1 : k));
  const apart = (k: number, m: number) => ((k % n) - (m % n)) ** 2 * w * w + (Math.floor(k / n) - Math.floor(m / n)) ** 2 * h * h;
  for (let next = 0; next < queue.length; next++) {
    const k = queue[next];
    for (const m of around(k)) {
      if (from[m] >= 0 && apart(m, from[m]) <= apart(m, from[k])) continue;
      from[m] = from[k];
      queue.push(m);
    }
  }

  const real = found.map(() => 0);
  const count = found.map(() => 0);
  height.forEach((v, k) => (real[label[from[k]]] += v));
  for (const [x, y] of prints) {
    const i = Math.min(Math.max(Math.floor((x - box.x[0]) / w), 0), n - 1);
    const j = Math.min(Math.max(Math.floor((y - box.y[0]) / h), 0), n - 1);
    count[label[from[j * n + i]]]++;
  }
  const total = height.reduce((a, b) => a + b, 0) || 1;
  return found
    .map((f, i) => ({ real: real[i] / total, walked: count[i] / Math.max(prints.length, 1), at: [f.x / f.mass, f.y / f.mass] as Pt }))
    .sort((a, b) => b.real - a.real);
}
