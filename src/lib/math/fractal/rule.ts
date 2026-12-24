/**
 * 一筆碎形的規則：一條折線 P0 → … → Pn，頭尾那條直線 A→B 是底線。
 * 把「A→B 換成整條折線」這件事，用在折線自己的每一段上，一代一代做下去。
 *
 * 換的方法只有平移、旋轉、等比縮放（複數乘法），所以第 i 段永遠是整張圖的 rᵢ 倍縮小版，
 * rᵢ ＝ 第 i 段長 ÷ 底線長。每一個 rᵢ 都要小於 1，不然會越換越大。
 * 純計算，單位隨便，畫面用的是「格」。
 */
import type { Pt } from '../paper/pen';

export const dist = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1]);
export const mix = (a: Pt, b: Pt, k: number): Pt => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];

/** 每一段是底線的幾倍 */
export function ratios(rule: readonly Pt[]): number[] {
  const base = dist(rule[0], rule[rule.length - 1]);
  return rule.slice(1).map((p, i) => dist(rule[i], p) / base);
}

/** 每換一次，總長變幾倍（科赫是 4/3）。兩點之間直線最短，所以不會小於 1 */
export const gain = (r: readonly number[]): number => r.reduce((sum, v) => sum + v, 0);

/**
 * 相似維度：Σ rᵢ^D ＝ 1 的那個 D。
 * 各份沒有互相疊到（open set condition）才等於圖形的 Hausdorff 維度；疊到了就只是上限。
 */
export function dimension(r: readonly number[]): number {
  if (r.some((v) => !(v < 1))) return Infinity;
  const live = r.filter((v) => v > 0);
  if (live.length < 2) return NaN;
  const sum = (d: number) => live.reduce((s, v) => s + v ** d, 0);
  let [lo, hi] = [0, 1];
  while (sum(hi) > 1) [lo, hi] = [hi, hi * 2];
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (sum(mid) > 1) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** 一段直線要先分成哪幾截，才能彎成那條折線：照長度分，彎起來每一截才一樣快 */
function flat(rule: readonly Pt[]): number[] {
  const r = ratios(rule);
  const total = gain(r);
  let walked = 0;
  return [0, ...r.map((v) => (walked += v) / total)];
}

export interface GrowOptions {
  /** 換過幾次。0 是底線一條，1 就是那一筆自己 */
  times: number;
  /** 比這個還短的就不再換了，眼睛看不到 */
  tiny?: number;
  /** 最後一次換到哪裡：0 還是直的，1 換好了。u 是這一段在整條線上的位置 0～1，可以做成一路掃過去 */
  bend?: (u: number) => number;
  /** 從哪條底線長出來，預設就是這一筆自己的頭尾 */
  from?: readonly [Pt, Pt];
}

/** 換了幾次之後的整條線，[x0, y0, x1, y1, …] */
export function grow(rule: readonly Pt[], { times, tiny = 0, bend, from }: GrowOptions): Float64Array {
  const n = rule.length - 1;
  const [a, b] = [rule[0], rule[n]];
  const [bx, by] = [b[0] - a[0], b[1] - a[1]];
  const base = bx * bx + by * by;
  // 除以底線（複數除法）：轉折點在「A 是 0、B 是 1」的座標裡在哪裡
  const gx = new Float64Array(n + 1);
  const gy = new Float64Array(n + 1);
  rule.forEach(([x, y], i) => {
    const [px, py] = [x - a[0], y - a[1]];
    gx[i] = (px * bx + py * by) / base;
    gy[i] = (py * bx - px * by) / base;
  });
  // 頭尾要剛好是 0 和 1，接起來才不會有縫
  gx[0] = gy[0] = gy[n] = 0;
  gx[n] = 1;
  const straight = bend ? flat(rule) : [];

  let out = new Float64Array(4096);
  let size = 0;
  const put = (x: number, y: number) => {
    if (size + 2 > out.length) {
      const more = new Float64Array(out.length * 2);
      more.set(out);
      out = more;
    }
    out[size++] = x;
    out[size++] = y;
  };
  const walk = (x: number, y: number, dx: number, dy: number, left: number, u: number, du: number) => {
    if (left === 0 || dx * dx + dy * dy < tiny * tiny) return put(x + dx, y + dy);
    const k = left === 1 && bend ? bend(u + du / 2) : 1;
    let [px, py] = [0, 0];
    for (let i = 1; i <= n; i++) {
      const [qx, qy] = k === 1 ? [gx[i], gy[i]] : [straight[i] + (gx[i] - straight[i]) * k, gy[i] * k];
      const [hx, hy] = [qx - px, qy - py];
      walk(x + dx * px - dy * py, y + dx * py + dy * px, dx * hx - dy * hy, dx * hy + dy * hx, left - 1, u + (du * (i - 1)) / n, du / n);
      px = qx;
      py = qy;
    }
  };
  const [s, e] = from ?? [a, b];
  put(...s);
  walk(s[0], s[1], e[0] - s[0], e[1] - s[1], times, 0, 1);
  return out.slice(0, size);
}

/**
 * 每一代畫得出來的有幾段：[1, n, …]。已經比 tiny 短的不再換。
 * 換到全部都比 tiny 短、或再換一次就超過 cap 為止，所以最後一格就是該停的那一代。
 */
export function generations(rule: readonly Pt[], tiny: number, cap: number): number[] {
  const r = ratios(rule);
  const base = dist(rule[0], rule[rule.length - 1]);
  const out = [1];
  let long = [base];
  let done = 0;
  while (long.length) {
    const next: number[] = [];
    if (done + long.length * r.length > cap) break;
    for (const len of long) for (const v of r) len * v < tiny ? done++ : next.push(len * v);
    out.push(done + next.length);
    long = next;
  }
  return out;
}

export interface Box {
  x: [number, number];
  y: [number, number];
}

export function boxOf(...lines: readonly ArrayLike<number>[]): Box {
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const line of lines) {
    for (let i = 0; i < line.length; i += 2) {
      if (line[i] < x0) x0 = line[i];
      if (line[i] > x1) x1 = line[i];
      if (line[i + 1] < y0) y0 = line[i + 1];
      if (line[i + 1] > y1) y1 = line[i + 1];
    }
  }
  return { x: [x0, x1], y: [y0, y1] };
}
