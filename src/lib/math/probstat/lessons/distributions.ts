/**
 * 五台會掉東西的機器。純邏輯：每一粒東西該掉在哪、堆起來長什麼樣、理論上該多高、猜機器的題目。
 *
 * 關鍵：每一粒出生時就抽好自己的亂數（Drop），之後不再抽。位置是「亂數＋機器現在的參數」算出來的，
 * 所以拉機器的時候，整堆會一起滑到新的位置，而不是重抽一次——看得到形狀是怎麼被拉變的。
 *
 * 座標：x 是 0～20 的刻度（每台機器共用、永遠不縮放）；y 是「每一格刻度有幾個」，所以曲線的高度就是 個數 × f(x)，
 * 每一粒佔的面積永遠是 1。
 */
import type { Rng } from '@/lib/kit/rng';
import { binomialPMF, exponentialCDF, exponentialPDF, normalCDF, normalPDF, poissonPMF, uniformCDF, uniformPDF } from '../mathHelpers';

export type Kind = 'normal' | 'binomial' | 'poisson' | 'exponential' | 'uniform';
export type Dials = Readonly<Record<string, number>>;

/** 一次倒幾個 */
export const FULL = 150;
/** 刻度到 20，再過去就是紙外 */
export const EDGE = 20;

export interface Drop {
  /** 0～1 */
  u: number;
  /** 標準常態 */
  z: number;
  /** 每一排釘子各一個 0～1，最多 16 排 */
  pegs: number[];
  /** 只管長相（轉幾度、哪一片），不影響位置 */
  look: number;
}

export function makeDrop(rng: Rng): Drop {
  return { u: rng.next(), z: rng.gauss(), pegs: Array.from({ length: 16 }, () => rng.next()), look: rng.next() };
}

export interface Machine {
  kind: Kind;
  /** 機器的小名 */
  name: string;
  /** 正式名稱 */
  formal: string;
  /** 只會掉在整數上 */
  whole: boolean;
  start: Dials;
  /** 把參數夾在畫得下的範圍 */
  keep(q: Dials): Dials;
  place(d: Drop, q: Dials): number;
  /** 連續的是密度，整數的是機率 */
  f(x: number, q: Dials): number;
  /** 落在 x 以下（含）的機率 */
  upTo(x: number, q: Dials): number;
  mean(q: Dials): number;
  sd(q: Dials): number;
}

const within = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);
const sumTo = (x: number, f: (k: number) => number) => {
  let s = 0;
  for (let k = 0; k <= Math.floor(x); k++) s += f(k);
  return Math.min(s, 1);
};

export const MACHINES: Record<Kind, Machine> = {
  normal: {
    kind: 'normal',
    name: '撒紙屑',
    formal: '常態分布',
    whole: false,
    start: { mu: 10, sigma: 1.7 },
    keep: ({ mu, sigma }) => ({ mu: within(mu, 3, 17), sigma: within(sigma, 1.2, 3.6) }),
    place: (d, { mu, sigma }) => mu + sigma * d.z,
    f: (x, { mu, sigma }) => normalPDF(x, mu, sigma),
    upTo: (x, { mu, sigma }) => normalCDF(x, mu, sigma),
    mean: ({ mu }) => mu,
    sd: ({ sigma }) => sigma,
  },
  binomial: {
    kind: 'binomial',
    name: '釘板',
    formal: '二項分布',
    whole: true,
    start: { n: 12, p: 0.5 },
    keep: ({ n, p }) => ({ n: Math.round(within(n, 8, 16)), p: within(p, 0.15, 0.85) }),
    place: (d, { n, p }) => {
      let hits = 0;
      for (let i = 0; i < n; i++) if (d.pegs[i] < p) hits++;
      return hits;
    },
    f: (k, { n, p }) => binomialPMF(k, n, p),
    upTo: (x, { n, p }) => sumTo(Math.min(x, n), (k) => binomialPMF(k, n, p)),
    mean: ({ n, p }) => n * p,
    sd: ({ n, p }) => Math.sqrt(n * p * (1 - p)),
  },
  poisson: {
    kind: 'poisson',
    name: '寫錯字',
    formal: 'Poisson 分布',
    whole: true,
    start: { lambda: 2.5 },
    keep: ({ lambda }) => ({ lambda: within(lambda, 1, 11) }),
    place: (d, { lambda }) => {
      // 反函數法：u 固定，λ 變大時每一頁的錯字只會多不會少
      let k = 0;
      let p = Math.exp(-lambda);
      let s = p;
      while (d.u > s && k < 60) {
        k++;
        p *= lambda / k;
        s += p;
      }
      return k;
    },
    f: (k, { lambda }) => poissonPMF(k, lambda),
    upTo: (x, { lambda }) => sumTo(x, (k) => poissonPMF(k, lambda)),
    mean: ({ lambda }) => lambda,
    sd: ({ lambda }) => Math.sqrt(lambda),
  },
  exponential: {
    kind: 'exponential',
    name: '等公車',
    formal: '指數分布',
    whole: false,
    // 用「平均幾分鐘一班」比速率好懂；公式裡的 λ 是它的倒數
    start: { gap: 4 },
    keep: ({ gap }) => ({ gap: within(gap, 3, 10) }),
    place: (d, { gap }) => -Math.log(1 - d.u) * gap,
    f: (x, { gap }) => exponentialPDF(x, 1 / gap),
    upTo: (x, { gap }) => exponentialCDF(x, 1 / gap),
    mean: ({ gap }) => gap,
    sd: ({ gap }) => gap,
  },
  uniform: {
    kind: 'uniform',
    name: '篩豆子',
    formal: '均勻分布',
    whole: false,
    start: { a: 5, b: 15 },
    keep: ({ a, b }) => ({ a: within(a, 0, Math.max(b, 4) - 4), b: within(b, Math.max(a, 0) + 4, EDGE) }),
    place: (d, { a, b }) => a + (b - a) * d.u,
    f: (x, { a, b }) => uniformPDF(x, a, b),
    upTo: (x, { a, b }) => uniformCDF(x, a, b),
    mean: ({ a, b }) => (a + b) / 2,
    sd: ({ a, b }) => (b - a) / Math.sqrt(12),
  },
};

export const KINDS = Object.keys(MACHINES) as Kind[];

/* ------------------------------------------------ 疊起來 */

/** 一粒的落腳處，x、y 都是中心 */
export interface Spot {
  x: number;
  y: number;
}

export interface Packing {
  /** 連續的：一格多寬（刻度）。一格一粒，高就是 1 / cell，面積才會是 1 */
  cell: number;
  /** 整數的：珠子一排幾顆，下一排少一顆、卡在縫裡；0 是像紙一樣一張一張疊 */
  across: number;
}

/** 讓一粒看起來是正方形、珠子剛好挨著，和螢幕大小無關 */
export function packing(ux: number, uy: number): Packing {
  const cell = Math.sqrt(uy / ux);
  let across = 2;
  let best = Infinity;
  for (let m = 2; m <= 6; m++) {
    const wide = (ux * 0.97) / m;
    const rise = ((2 * m - 1) / 2) * uy;
    // 珠子卡在縫裡，兩排的距離是直徑的 0.87
    const off = Math.abs(Math.log(rise / (wide * 0.87)));
    if (off < best) [best, across] = [off, m];
  }
  return { cell, across };
}

/** 照順序一粒一粒往上疊。跑出紙外的給 null */
export function stack(places: readonly number[], whole: boolean, { cell, across }: Packing): (Spot | null)[] {
  const high = new Map<number, number>();
  return places.map((x) => {
    const column = whole ? x : Math.floor(x / cell);
    const at = whole ? x : (column + 0.5) * cell;
    if (at < -0.5 || at > EDGE + 0.6) return null;
    const c = high.get(column) ?? 0;
    high.set(column, c + 1);
    if (!whole) return { x: at, y: (c + 0.5) / cell };
    if (!across) return { x: at, y: c + 0.5 };
    const pair = 2 * across - 1;
    const i = c % pair;
    const upper = i >= across;
    const row = 2 * Math.floor(c / pair) + (upper ? 1 : 0);
    const slot = upper ? i - across - (across - 2) / 2 : i - (across - 1) / 2;
    return { x: at + (slot * 0.97) / across, y: ((row + 0.5) * pair) / 2 };
  });
}

/* ------------------------------------------------ 猜機器 */

export interface Puzzle {
  kind: Kind;
  q: Dials;
}

/**
 * 參數都挑在有個性的地方：n 很大的二項、λ 很大的 Poisson 都長得像常態，猜錯是冤枉的。
 * 往左歪的釘板跟寫錯字也分不出來，所以題目的釘板一律往右歪，頁面上有先說。
 */
export function makePuzzle(rng: Rng, avoid?: Kind): Puzzle {
  const kind = rng.pick(KINDS.filter((k) => k !== avoid));
  const q: Record<Kind, () => Dials> = {
    normal: () => ({ mu: rng.range(6, 14), sigma: rng.range(1.4, 2.2) }),
    binomial: () => ({ n: rng.int(9, 12), p: rng.range(0.78, 0.85) }),
    poisson: () => ({ lambda: rng.range(1, 1.8) }),
    exponential: () => ({ gap: rng.range(3, 5) }),
    uniform: () => {
      const a = rng.range(0, 8);
      return { a, b: a + rng.range(9, 12) };
    },
  };
  return { kind, q: q[kind]() };
}

const THE_OTHER = (truth: Kind) => `是${MACHINES[truth].name}。`;

/** 猜錯的時候：如果真的是你猜的那台，地上應該看得到什麼 */
export function whyNot(truth: Kind, guess: Kind): string {
  const t = MACHINES[truth];
  const g = MACHINES[guess];
  if (t.whole && !g.whole) return `${THE_OTHER(truth)}你看，一疊一疊只站在整數上，中間有縫。${g.name}哪裡都會掉。`;
  if (!t.whole && g.whole) return `${THE_OTHER(truth)}它哪裡都掉，沒有縫。${g.name}只會掉在整數上。`;
  const why: Partial<Record<`${Kind}<${Kind}`, string>> = {
    'normal<exponential': '等公車最高的一定是最左邊，這堆最高的在中間。',
    'normal<uniform': '篩豆子是平的、兩邊像刀切，這堆中間高、兩邊慢慢沒有。',
    'exponential<normal': '撒紙屑兩邊會對稱，這堆只往右邊拖。',
    'exponential<uniform': '篩豆子是平的，這堆越往右越少。',
    'uniform<normal': '撒紙屑中間會特別高，這堆是平的，兩邊像刀切。',
    'uniform<exponential': '等公車會從左邊一路矮下去，這堆從頭到尾一樣高。',
    'binomial<poisson': '寫錯字的尾巴往右拖。這堆往左拖，而且右邊有一道牆：排數用完就不能再往右了。',
    'poisson<binomial': '今天的釘板往右歪，會擠在右邊。這堆擠在 0 旁邊，尾巴往右拖。',
  };
  return THE_OTHER(truth) + (why[`${truth}<${guess}`] ?? '');
}

/* ------------------------------------------------ 第二幕：站牌 */

/**
 * 公車到站的時刻，平均 gap 分鐘一班；even 是準點。
 * 頭尾各多一班在 0～span 外面：紙邊的空檔才不會被切短，不然平均會少算。
 */
export function buses(rng: Rng, span: number, gap: number, even = false): number[] {
  const next = () => (even ? gap : -Math.log(1 - rng.next()) * gap);
  const out = [-(even ? 0 : next())];
  while (out[out.length - 1] <= span) out.push((out.length === 1 && !even ? 0 : out[out.length - 1]) + next());
  return out;
}

/** 在 at 這一刻走到站牌：還要等多久、踩進的空檔有多長 */
export function arrive(schedule: readonly number[], at: number): { wait: number; gap: number; bus: number } {
  const bus = schedule.findIndex((t) => t >= at);
  return { wait: schedule[bus] - at, gap: schedule[bus] - schedule[bus - 1], bus };
}
