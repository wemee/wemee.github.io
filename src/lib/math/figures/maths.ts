/** 小圖用到的一點點數學。課程頁自己的計算不要放這裡 */
import type { Pt } from '../paper/pen';

/** [a, b, c, d] ＝ 一列一列寫的 2×2 矩陣 */
export type Mat2 = readonly [number, number, number, number];
export const mul = ([a, b, c, d]: Mat2, [x, y]: Pt): Pt => [a * x + b * y, c * x + d * y];
export const rot = ([x, y]: Pt, t: number): Pt => [x * Math.cos(t) - y * Math.sin(t), x * Math.sin(t) + y * Math.cos(t)];
export const project = (v: Pt, d: Pt): Pt => {
  const k = (v[0] * d[0] + v[1] * d[1]) / (d[0] ** 2 + d[1] ** 2);
  return [d[0] * k, d[1] * k];
};

/** n×n 矩陣拆成一層一層的 σ·u·vᵀ（冪迭代＋扣掉），每一層已經乘好。小圖夠用，正式的 SVD 在那一課裡 */
export function layers(m: Float64Array, n: number, count = 12): Float64Array[] {
  const rest = m.slice();
  const out: Float64Array[] = [];
  for (let l = 0; l < count; l++) {
    let v = Float64Array.from({ length: n }, (_, i) => 1 + ((i * 7 + l * 3) % 5));
    let u = new Float64Array(n);
    for (let step = 0; step < 120; step++) {
      u = new Float64Array(n);
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) u[r] += rest[r * n + c] * v[c];
      const lu = Math.hypot(...u) || 1;
      u = u.map((x) => x / lu);
      v = new Float64Array(n);
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) v[c] += rest[r * n + c] * u[r];
      const lv = Math.hypot(...v) || 1;
      if (step < 119) v = v.map((x) => x / lv);
    }
    // 最後一次沒有正規化，v 的長度就是 σ
    const layer = new Float64Array(n * n);
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) layer[r * n + c] = u[r] * v[c];
    for (let i = 0; i < n * n; i++) rest[i] -= layer[i];
    out.push(layer);
  }
  return out;
}

/** 兩個離散分布相加後的分布 */
export function convolve(a: readonly number[], b: readonly number[]): number[] {
  const out = new Array<number>(a.length + b.length - 1).fill(0);
  a.forEach((x, i) => b.forEach((y, j) => (out[i + j] += x * y)));
  return out;
}

export const gaussian = (x: number, mu = 0, s = 1) => Math.exp(-(((x - mu) / s) ** 2) / 2) / (s * Math.sqrt(2 * Math.PI));

/** 固定亂數，小圖每次都長一樣 */
export function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

/** 用最大的正方形鋪滿 w×h：[x, y, 邊長]，最後一種正方形的邊長就是最大公因數 */
export function squares(w: number, h: number): [number, number, number][] {
  const out: [number, number, number][] = [];
  let [x, y] = [0, 0];
  while (w > 0 && h > 0) {
    const s = Math.min(w, h);
    out.push([x, y, s]);
    if (w >= h) [x, w] = [x + s, w - s];
    else [y, h] = [y + s, h - s];
  }
  return out;
}
