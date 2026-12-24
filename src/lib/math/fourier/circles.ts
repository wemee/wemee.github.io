/**
 * 一條繞回原點的路 ＝ 中心點 ＋ 一串各自等速轉的圓。
 *
 *   z(t) = c₀ + Σ cₖ·e^(2πikt)，t 從 0 走到 1 是一圈；cₖ = 平均( zₙ·e^(−2πikn/N) )
 *
 * k 一定要用正負對稱的編號（N/2 以上當成負的）。寫成 0～N−1 的話，取樣點上完全一樣，
 * 點和點之間卻會亂甩，舊版 0.1 倍速會畫歪就是這樣來的。
 */
import type { Pt } from '../paper/pen';
import { runs, type Loop } from './path';

export interface Circle {
  /** 一圈的時間裡轉幾次，負的是順時針 */
  f: number;
  re: number;
  im: number;
  /** 半徑（格） */
  r: number;
}

export interface Chain {
  /** c₀：整張圖的重心，手臂從這裡長出來 */
  center: Pt;
  /** 由大到小 */
  circles: Circle[];
  loop: Loop;
  /** wrong[k]：用前 k 個圓時，筆跡平均歪掉多少（格，均方根） */
  wrong: number[];
  /** worst[k]：歪得最兇的那一點差多少（格）。通常在尖角 */
  worst: number[];
  /** 圖有多大：筆跡離中心的均方根（格） */
  size: number;
}

/** 圓再多也看不出差別，手機也算不動 */
export const MOST = 360;
/** 平均歪掉不到圖大小的 6%，就叫「夠像」：手畫的圓剛好 1 個就夠，胖一點的橢圓剛好 2 個 */
export const CLOSE = 0.06;
/** 連歪得最兇的尖角都差不到 0.09 格（大約 3px，比筆還細），才叫一模一樣 */
export const SAME = 0.09;

const TAU = 2 * Math.PI;

/** 一圈切成 n 份的 cos、sin。角度一定是整數份，查表就好 */
const tables = new Map<number, { cos: Float64Array; sin: Float64Array }>();
function table(n: number) {
  let t = tables.get(n);
  if (!t) {
    t = {
      cos: Float64Array.from({ length: n }, (_, i) => Math.cos((TAU * i) / n)),
      sin: Float64Array.from({ length: n }, (_, i) => Math.sin((TAU * i) / n)),
    };
    tables.set(n, t);
  }
  return t;
}
/** 頻率 f 每走一個取樣點要轉幾份，負的換成同樣角度的正數 */
const stride = (f: number, n: number) => ((f % n) + n) % n;

export function dft(points: readonly Pt[]): { center: Pt; circles: Circle[] } {
  const n = points.length;
  const { cos, sin } = table(n);
  const xs = Float64Array.from(points, (p) => p[0]);
  const ys = Float64Array.from(points, (p) => p[1]);
  let center: Pt = [0, 0];
  const circles: Circle[] = [];
  for (let k = -Math.floor((n - 1) / 2); k <= Math.floor(n / 2); k++) {
    let re = 0;
    let im = 0;
    const step = stride(k, n);
    for (let i = 0, a = 0; i < n; i++) {
      re += xs[i] * cos[a] + ys[i] * sin[a];
      im += ys[i] * cos[a] - xs[i] * sin[a];
      a += step;
      if (a >= n) a -= n;
    }
    re /= n;
    im /= n;
    if (k) circles.push({ f: k, re, im, r: Math.hypot(re, im) });
    else center = [re, im];
  }
  circles.sort((a, b) => b.r - a.r);
  return { center, circles };
}

export function chainOf(loop: Loop): Chain {
  const { center, circles } = dft(loop.points);
  const most = circles.slice(0, MOST);
  return { center, circles: most, loop, ...judge(loop, center, most) };
}

/** 從中心開始，一次加一個圓，看筆跡歪掉多少 */
function judge(loop: Loop, center: Pt, circles: readonly Circle[]): Pick<Chain, 'wrong' | 'worst' | 'size'> {
  const n = loop.points.length;
  const { cos, sin } = table(n);
  const xs = Float64Array.from(loop.points, (p) => p[0] - center[0]);
  const ys = Float64Array.from(loop.points, (p) => p[1] - center[1]);
  const inked = loop.down.filter(Boolean).length || 1;
  const wrong: number[] = [];
  const worst: number[] = [];
  for (let k = 0; k <= circles.length; k++) {
    const { f, re, im } = k ? circles[k - 1] : { f: 0, re: 0, im: 0 };
    const step = stride(f, n);
    let sum = 0;
    let max = 0;
    for (let i = 0, a = 0; i < n; i++) {
      xs[i] -= re * cos[a] - im * sin[a];
      ys[i] -= re * sin[a] + im * cos[a];
      if (loop.down[i]) {
        const d = xs[i] * xs[i] + ys[i] * ys[i];
        sum += d;
        if (d > max) max = d;
      }
      a += step;
      if (a >= n) a -= n;
    }
    wrong.push(Math.sqrt(sum / inked));
    worst.push(Math.sqrt(max));
  }
  return { wrong, worst, size: wrong[0] };
}

const least = (list: readonly number[], limit: number): number => {
  const k = list.findIndex((v) => v <= limit);
  return k < 0 ? list.length - 1 : k;
};
/** 幾個圓就夠像 */
export const needed = (c: Chain): number => least(c.wrong, c.size * CLOSE);
/** 幾個圓就看不出差別 */
export const same = (c: Chain): number => Math.max(least(c.worst, SAME), needed(c));

/** 走到 t 的時候，前 k 個圓把筆帶到哪裡。k 可以是小數：最後那個圓還沒長好 */
export function tipOf(c: Chain, k: number, t: number, each?: (from: Pt, r: number, to: Pt, i: number) => void): Pt {
  let [x, y] = c.center;
  const n = Math.min(Math.ceil(k), c.circles.length);
  for (let i = 0; i < n; i++) {
    const { f, re, im, r } = c.circles[i];
    const w = Math.min(k - i, 1);
    const a = TAU * ((f * t) % 1);
    const [cos, sin] = [Math.cos(a), Math.sin(a)];
    const [nx, ny] = [x + (re * cos - im * sin) * w, y + (re * sin + im * cos) * w];
    each?.([x, y], r * w, [nx, ny], i);
    [x, y] = [nx, ny];
  }
  return [x, y];
}

/**
 * 前 k 個圓畫出來的整條線。k 變的時候只加減差的那幾個圓，拖著黃點每一幀重算也很輕。
 */
export class Trace {
  k = 0;
  readonly points: [number, number][];
  private readonly spans: [number, number][];

  constructor(readonly chain: Chain) {
    const n = chain.loop.points.length;
    this.points = Array.from({ length: n }, () => [...chain.center] as [number, number]);
    this.spans = runs(chain.loop.down);
  }

  to(k: number): this {
    const { circles } = this.chain;
    k = Math.min(Math.max(k, 0), circles.length);
    const [a, b] = [Math.min(k, this.k), Math.max(k, this.k)];
    const sign = k > this.k ? 1 : -1;
    for (let i = Math.floor(a); i < b; i++) this.add(circles[i], sign * (Math.min(b, i + 1) - Math.max(a, i)));
    this.k = k;
    return this;
  }

  private add({ f, re, im }: Circle, w: number): void {
    const { points } = this;
    const n = points.length;
    const { cos, sin } = table(n);
    const step = stride(f, n);
    for (let i = 0, a = 0; i < n; i++) {
      points[i][0] += (re * cos[a] - im * sin[a]) * w;
      points[i][1] += (re * sin[a] + im * cos[a]) * w;
      a += step;
      if (a >= n) a -= n;
    }
  }

  /** 有沾墨的那幾段，走到 t 為止（1 是整張）。是複本，k 之後再變也不會跟著跑 */
  ink(t = 1): Pt[][] {
    const n = this.points.length;
    const last = t * n;
    const whole = this.spans.length === 1 && this.spans[0][1] - this.spans[0][0] === n - 1;
    const out: Pt[][] = [];
    for (const [a, b] of this.spans) {
      if (a > last) break;
      out.push(this.points.slice(a, Math.min(b, Math.floor(last)) + 1).map(([x, y]): Pt => [x, y]));
    }
    // 沒有抬筆的圖，最後要接回起點
    if (whole && t >= 1) out[0].push([...this.points[0]]);
    return out;
  }
}
