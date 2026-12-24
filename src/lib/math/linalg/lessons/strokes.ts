import type { Pt } from '../../paper/pen';

/** 通過每一個點的平滑線（Catmull–Rom），手畫的東西給幾個點就夠 */
export function smooth(points: readonly Pt[], n = 6): Pt[] {
  const out: Pt[] = [points[0]];
  for (let k = 0; k < points.length - 1; k++) {
    const [a, b, c, d] = [points[Math.max(k - 1, 0)], points[k], points[k + 1], points[Math.min(k + 2, points.length - 1)]];
    for (let s = 1; s <= n; s++) {
      const t = s / n;
      const f = (l: 0 | 1) => 0.5 * (2 * b[l] + (c[l] - a[l]) * t + (2 * a[l] - 5 * b[l] + 4 * c[l] - d[l]) * t * t + (3 * b[l] - a[l] - 3 * c[l] + d[l]) * t ** 3);
      out.push([f(0), f(1)]);
    }
  }
  return out;
}
