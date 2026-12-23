/**
 * 等高線：在 20 公尺格上走 marching squares，再把線段串成長線（才能標數字、線條接得順）。
 * 座標是公里。結果依間距快取，換視角不必重算。
 */
import { GRID, heights } from './terrain';

export interface Contour {
  level: number;
  /** x0, y0, x1, y1…，公里 */
  points: Float32Array;
  closed: boolean;
}

const cache = new Map<number, Contour[]>();

export function contours(interval: number): Contour[] {
  let lines = cache.get(interval);
  if (!lines) cache.set(interval, (lines = trace(interval)));
  return lines;
}

function trace(interval: number): Contour[] {
  const { nx, ny, step } = GRID;
  // 每條格線邊用一個整數代表：橫邊 k*2，直邊 k*2+1。值是「這條邊連到哪兩條邊」
  const byLevel = new Map<number, Map<number, number[]>>();
  const join = (level: number, a: number, b: number) => {
    let edges = byLevel.get(level);
    if (!edges) byLevel.set(level, (edges = new Map()));
    const ea = edges.get(a);
    if (ea) ea.push(b);
    else edges.set(a, [b]);
    const eb = edges.get(b);
    if (eb) eb.push(a);
    else edges.set(b, [a]);
  };
  for (let j = 0; j < ny - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const k = j * nx + i;
      const a = heights[k];
      const b = heights[k + 1];
      const c = heights[k + nx + 1];
      const d = heights[k + nx];
      const lo = Math.min(a, b, c, d);
      const hi = Math.max(a, b, c, d);
      for (let level = Math.ceil(lo / interval) * interval; level < hi; level += interval) {
        const code = (a > level ? 1 : 0) | (b > level ? 2 : 0) | (c > level ? 4 : 0) | (d > level ? 8 : 0);
        const top = k * 2;
        const left = k * 2 + 1;
        const right = (k + 1) * 2 + 1;
        const low = (k + nx) * 2;
        switch (code) {
          case 1: case 14: join(level, left, top); break;
          case 2: case 13: join(level, top, right); break;
          case 3: case 12: join(level, left, right); break;
          case 4: case 11: join(level, right, low); break;
          case 6: case 9: join(level, top, low); break;
          case 7: case 8: join(level, left, low); break;
          case 5: join(level, left, top); join(level, right, low); break;
          case 10: join(level, top, right); join(level, left, low); break;
        }
      }
    }
  }
  const out: Contour[] = [];
  for (const [level, edges] of byLevel) {
    const place = (e: number, to: number[]) => {
      const k = e >> 1;
      const i = k % nx;
      const j = (k / nx) | 0;
      const other = e & 1 ? k + nx : k + 1;
      const t = (level - heights[k]) / (heights[other] - heights[k]);
      to.push((i + (e & 1 ? 0 : t)) * step, (j + (e & 1 ? t : 0)) * step);
    };
    const walk = (from: number) => {
      const points: number[] = [];
      let at = from;
      for (;;) {
        place(at, points);
        const next = edges.get(at)!;
        const to = next.pop();
        if (to === undefined) break;
        const back = edges.get(to)!;
        back.splice(back.indexOf(at), 1);
        at = to;
      }
      return points;
    };
    // 先走碰到圖邊的開口線，剩下的都是封閉圈
    for (const [e, next] of edges) if (next.length === 1) out.push({ level, points: Float32Array.from(walk(e)), closed: false });
    for (const [e, next] of edges) if (next.length) out.push({ level, points: Float32Array.from(walk(e)), closed: true });
  }
  return out;
}
